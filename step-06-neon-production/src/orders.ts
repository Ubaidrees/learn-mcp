// Step 06 production data tools: paginated order listing, sales
// summaries, and a transactional create_order.
//
// Every function here takes the transaction-bound SqlAdapter from
// forTenant() (src/db.ts), so the company setting is already in
// place and row-level security filters every table. The explicit
// org_id filters stay as well: two guards, either one alone keeps
// companies apart, and the data matrix proves the database guard
// works even when a query forgets its filter.
//
// Responses are sized for the model's context: list_orders returns
// one page plus a cursor, never the whole table, and
// get_sales_summary returns totals, not rows.

import { dateOnly, num, type SqlAdapter } from "./db";

export interface OrderPage {
  orders: Record<string, unknown>[];
  nextCursor: string | null;
  pageSize: number;
}

export interface ListOrdersInput {
  limit: number;
  cursor?: string;
  customerId?: string;
  productId?: string;
  fromDate?: string;
  toDate?: string;
}

// Cursor pagination on (order_date, order_id): stable even when new
// orders arrive between pages, unlike OFFSET. The cursor is the
// last row of the previous page, encoded as "YYYY-MM-DD|ORDER-ID".
export async function listOrders(
  sql: SqlAdapter,
  orgId: string,
  input: ListOrdersInput
): Promise<OrderPage> {
  const limit = Math.min(Math.max(input.limit, 1), 50);
  const conditions: string[] = ["o.org_id = $1"];
  const params: unknown[] = [orgId];
  const add = (condition: string, value: unknown) => {
    params.push(value);
    conditions.push(condition.replace("?", `$${params.length}`));
  };
  if (input.customerId) add("o.customer_id = ?", input.customerId);
  if (input.fromDate) add("o.order_date >= ?", input.fromDate);
  if (input.toDate) add("o.order_date <= ?", input.toDate);
  if (input.productId) {
    add(
      "EXISTS (SELECT 1 FROM order_items i WHERE i.org_id = o.org_id AND i.order_id = o.order_id AND i.product_id = ?)",
      input.productId
    );
  }
  if (input.cursor) {
    const [cursorDate, cursorId] = input.cursor.split("|");
    if (cursorDate && cursorId) {
      params.push(cursorDate, cursorId);
      conditions.push(
        `(o.order_date, o.order_id) > ($${params.length - 1}::date, $${params.length})`
      );
    }
  }
  params.push(limit + 1);
  const rows = await sql.query(
    `SELECT o.order_id, o.order_date, c.name AS customer, c.city,
            COUNT(i.product_id) AS lines,
            COALESCE(SUM(i.quantity * i.unit_price), 0) AS total_pkr
     FROM orders o
     JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
     LEFT JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
     WHERE ${conditions.join(" AND ")}
     GROUP BY o.order_id, o.order_date, c.name, c.city
     ORDER BY o.order_date ASC, o.order_id ASC
     LIMIT $${params.length}`,
    params
  );
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const orders = page.map((r) => ({
    order_id: String(r.order_id),
    order_date: dateOnly(r.order_date),
    customer: String(r.customer),
    city: String(r.city),
    lines: num(r.lines),
    total_pkr: num(r.total_pkr),
  }));
  const last = orders[orders.length - 1];
  return {
    orders,
    nextCursor: hasMore && last ? `${last.order_date}|${last.order_id}` : null,
    pageSize: orders.length,
  };
}

export type SummaryGroup = "month" | "product" | "customer";

export async function getSalesSummary(
  sql: SqlAdapter,
  orgId: string,
  groupBy: SummaryGroup
): Promise<Record<string, unknown>[]> {
  const queries: Record<SummaryGroup, string> = {
    month: `SELECT to_char(o.order_date, 'YYYY-MM') AS month,
                   COUNT(DISTINCT o.order_id) AS orders,
                   SUM(i.quantity * i.unit_price) AS revenue_pkr
            FROM orders o
            JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
            WHERE o.org_id = $1
            GROUP BY month ORDER BY month ASC`,
    product: `SELECT p.name AS product,
                     SUM(i.quantity) AS units,
                     SUM(i.quantity * i.unit_price) AS revenue_pkr
              FROM order_items i
              JOIN products p ON p.org_id = i.org_id AND p.product_id = i.product_id
              WHERE i.org_id = $1
              GROUP BY p.name ORDER BY revenue_pkr DESC`,
    customer: `SELECT c.name AS customer, c.city,
                      COUNT(DISTINCT o.order_id) AS orders,
                      SUM(i.quantity * i.unit_price) AS revenue_pkr
               FROM orders o
               JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
               JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
               WHERE o.org_id = $1
               GROUP BY c.name, c.city ORDER BY revenue_pkr DESC`,
  };
  const rows = await sql.query(queries[groupBy], [orgId]);
  return rows.map((r) => {
    const out: Record<string, unknown> = { ...r };
    for (const key of ["orders", "units", "revenue_pkr"]) {
      if (key in out) out[key] = num(out[key]);
    }
    return out;
  });
}

export interface CreateOrderInput {
  customerId: string;
  orderDate: string;
  items: { productId: string; quantity: number }[];
}

export interface CreatedOrder {
  orderId: string;
  customer: string;
  orderDate: string;
  lines: { product: string; quantity: number; unitPrice: number; lineTotal: number }[];
  totalPkr: number;
}

// One transaction (the forTenant transaction): validate the customer
// and every product belong to this company, copy each product's
// current price into order_items.unit_price so later catalog changes
// never rewrite this order, and insert order + lines together. Any
// failure rolls the whole thing back, so a half-written order is
// impossible. "Not found" is identical whether the id does not exist
// or belongs to another company, so ids cannot be probed.
export async function createOrder(
  sql: SqlAdapter,
  orgId: string,
  input: CreateOrderInput
): Promise<CreatedOrder> {
  const customers = await sql.query(
    "SELECT name FROM customers WHERE org_id = $1 AND customer_id = $2",
    [orgId, input.customerId]
  );
  if (customers.length === 0) {
    throw new Error(
      `Customer ${input.customerId} was not found in your company. ` +
        "Check the customer id with list_orders or describe_schema, then try again."
    );
  }
  const lines: CreatedOrder["lines"] = [];
  for (const item of input.items) {
    const products = await sql.query(
      "SELECT name, unit_price FROM products WHERE org_id = $1 AND product_id = $2",
      [orgId, item.productId]
    );
    if (products.length === 0) {
      throw new Error(
        `Product ${item.productId} was not found in your company. ` +
          "Check the product id, then try again. Nothing was written."
      );
    }
    const unitPrice = num(products[0].unit_price);
    lines.push({
      product: String(products[0].name),
      quantity: item.quantity,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
    });
  }
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const orderId = `ORD-${stamp}-${Math.floor(Math.random() * 900 + 100)}`;
  await sql.query(
    "INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES ($1, $2, $3, $4)",
    [orgId, orderId, input.customerId, input.orderDate]
  );
  for (let i = 0; i < input.items.length; i++) {
    await sql.query(
      "INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)",
      [orgId, orderId, input.items[i].productId, input.items[i].quantity, lines[i].unitPrice]
    );
  }
  return {
    orderId,
    customer: String(customers[0].name),
    orderDate: input.orderDate,
    lines,
    totalPkr: lines.reduce((sum, l) => sum + l.lineTotal, 0),
  };
}
