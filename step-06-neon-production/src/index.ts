// NOTE: zod must be the first import. The MCP SDK defines a lazy
// schema (JSONValueSchema) at module top level, and zod v4's classic
// schemas only assign their classes (ZodLazy, ...) when that module
// initializes. If the MCP SDK's module evaluates first, the worker
// crashes at startup with "ZodLazy is not a constructor". Importing
// zod first forces its module to initialize before the SDK's.
import { z } from "zod";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuthFromEnv, type AuthEnv } from "./auth";
import { resolveIdentity, type Identity } from "./org";
import { CONSENT_PAGE, SIGN_IN_PAGE } from "./pages";
import { createPgDb, type TenantDb } from "./db";
import { createOrder, getSalesSummary, listOrders } from "./orders";
import {
  QUESTION_KEYS,
  compareDesigns,
  describeSchema,
  getQuestion,
  runQuestion,
  type QuestionKey,
} from "./sales";
import type { Kysely } from "kysely";

// Step 06: Production data tools on Neon: Hyperdrive, writes and
// row-level security. Built on the step 05 server.
//
// The auth layer is unchanged from step 04: nobody reaches /mcp
// without signing in, the token proves who is calling, and the company
// and role come from D1 on every request. What changed is the data:
// the KV notes tools are gone, and the server now answers business
// questions from a Neon Postgres database.
//
// The sales data lives in Neon, not in D1: sign-in data and business
// data belong in different stores. The Worker reaches Neon through
// Hyperdrive (pooled connections, query caching off) as the
// least-privilege connector role, and every tool call runs inside
// forTenant(): one transaction with app.tenant_id set from the
// verified token, so row-level security filters every table to the
// caller's company even if a query forgets its WHERE clause.
//
// The step 05 read tools still run fixed SQL from src/sales.ts, and
// step 06 adds list_orders (cursor pagination), get_sales_summary
// and create_order (validated, one transaction) from src/orders.ts. The model only picks which named
// question to ask; it never writes SQL, and no tool argument can
// change the shape of a query. Every query is scoped with
// org_id = $1, the signed-in user's company, so no company ever sees
// another company's rows.
//
// The factory still builds a fresh McpServer for every request, and
// the only shared things are the Neon database and the D1 database,
// both designed to be shared.

function textResult(text: string, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: structured,
  };
}

// Errors are written for the model, not just for humans: each one says
// what went wrong and what to do next, so the model can recover instead
// of giving up or guessing.
function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text }],
    isError: true,
  };
}

const QUESTION_ENUM = z.enum(QUESTION_KEYS);

function buildServer(tenantDb: TenantDb, db: Kysely<any>, identity: Identity): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-06",
    version: "1.0.0",
  });

  server.registerTool(
    "describe_schema",
    {
      title: "Describe the sales schema",
      description:
        "Explain the sales database design: the tables, their columns and keys, what each table is for, and how many rows your company has in each one. " +
        "Use this first when the user asks how the data is organized, what the tables are, or what the database can answer. " +
        "It only ever describes your own company's data.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        company: z.string(),
        tables: z.array(
          z.object({
            name: z.string(),
            purpose: z.string(),
            rows: z.number(),
            columns: z.array(
              z.object({
                name: z.string(),
                type: z.string(),
                key: z.string().optional(),
              })
            ),
          })
        ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      try {
        const schema = await tenantDb.forTenant(identity.orgId, (sql) => describeSchema(sql, identity.orgId));
        const lines = schema.tables.map(
          (t) =>
            `${t.name} (${t.rows} row${t.rows === 1 ? "" : "s"}): ${t.purpose} Columns: ` +
            t.columns.map((c) => `${c.name} (${c.type}${c.key ? `, ${c.key}` : ""})`).join(", ") +
            "."
        );
        return textResult(
          `The sales database for ${identity.orgName} has ${schema.tables.length} tables:\n\n` +
            lines.join("\n\n"),
          { company: identity.orgId, tables: schema.tables }
        );
      } catch (error) {
        return errorResult(
          `Could not read the sales database: ${error instanceof Error ? error.message : String(error)}. ` +
            "Check that the migrations ran (npm run db:migrate) and that DATABASE_URL points at the step-06 branch."
        );
      }
    }
  );

  server.registerTool(
    "answer_business_question",
    {
      title: "Answer a business question",
      description:
        "Answer one named business question about your company's sales, from the normalized tables. " +
        "The ten questions are: monthly_revenue, top_products, best_customers, revenue_by_category, orders_by_city, " +
        "top_customers_by_orders, average_order_value, products_never_ordered, monthly_orders, revenue_by_month_and_category. " +
        "Use this when the user asks about sales, revenue, customers, products or orders. " +
        "Every answer comes from fixed SQL scoped to your company only, and all money is in PKR.",
      inputSchema: z.object({
        question: QUESTION_ENUM.describe("Which of the ten named questions to answer."),
      }),
      outputSchema: z.object({
        question: z.string(),
        title: z.string(),
        rows: z.array(z.record(z.string(), z.unknown())),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async ({ question }) => {
      const key = question as QuestionKey;
      const q = getQuestion(key);
      try {
        const rows = await tenantDb.forTenant(identity.orgId, (sql) => runQuestion(sql, identity.orgId, key));
        const text =
          rows.length === 0
            ? `${q.title}: no rows. Your company has no sales data yet. Run the seed script (npm run db:seed) to copy the demo data into your company.`
            : `${q.title}:\n` +
              rows.map((r) => JSON.stringify(r)).join("\n");
        return textResult(text, { question: key, title: q.title, rows });
      } catch (error) {
        return errorResult(
          `Could not answer "${key}": ${error instanceof Error ? error.message : String(error)}. ` +
            "Check that the migrations ran (npm run db:migrate) and that DATABASE_URL points at the step-06 branch."
        );
      }
    }
  );

  server.registerTool(
    "compare_designs",
    {
      title: "Compare the flat and normalized designs",
      description:
        "Run one of the ten business questions against BOTH the messy flat spreadsheet (staging.flat_sales) and the normalized tables, and report the differences and the anomalies the flat design causes. " +
        "Use this when the user asks why the old spreadsheet gave a wrong answer, why a customer has two cities, or what normalization fixed. " +
        "It reports the update, insert and delete anomalies it finds in the flat data, with live counts.",
      inputSchema: z.object({
        question: QUESTION_ENUM.describe("Which of the ten named questions to run against both designs."),
      }),
      outputSchema: z.object({
        question: z.string(),
        title: z.string(),
        normalizedRows: z.array(z.record(z.string(), z.unknown())),
        flatRows: z.array(z.record(z.string(), z.unknown())).nullable(),
        differences: z.array(z.string()),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async ({ question }) => {
      const key = question as QuestionKey;
      try {
        const result = await tenantDb.forTenant(identity.orgId, (sql) => compareDesigns(sql, identity.orgId, key));
        const text =
          `${result.title}: flat design vs normalized design.\n\n` +
          "Differences:\n" +
          result.differences.map((d) => `- ${d}`).join("\n") +
          `\n\nNormalized rows (${result.normalizedRows.length}):\n` +
          result.normalizedRows.map((r) => JSON.stringify(r)).join("\n") +
          (result.flatRows === null
            ? "\n\nFlat rows: the flat table cannot answer this question."
            : `\n\nFlat rows (${result.flatRows.length}):\n` +
              result.flatRows.map((r) => JSON.stringify(r)).join("\n"));
        return textResult(text, {
          question: key,
          title: result.title,
          normalizedRows: result.normalizedRows,
          flatRows: result.flatRows,
          differences: result.differences,
        });
      } catch (error) {
        return errorResult(
          `Could not compare the designs for "${key}": ${error instanceof Error ? error.message : String(error)}. ` +
            "Check that the migrations ran (npm run db:migrate) and that DATABASE_URL points at the step-06 branch."
        );
      }
    }
  );

  // ---- Step 06 production data tools ----
  server.registerTool(
    "list_orders",
    {
      title: "List orders",
      description:
        "Page through your company's orders, oldest first, with optional filters by customer id, product id and date range. " +
        "Returns one page (default 10, max 50) with each order's customer, city, line count and total in PKR, plus a nextCursor when more pages exist: pass it back as cursor to get the next page. " +
        "Use this when the user asks to see, browse or page through orders.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(10).describe("Page size, 1 to 50."),
        cursor: z.string().optional().describe("The nextCursor from the previous page."),
        customerId: z.string().optional().describe("Only this customer's orders, e.g. CUST-001."),
        productId: z.string().optional().describe("Only orders containing this product."),
        fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Earliest order date, YYYY-MM-DD."),
        toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Latest order date, YYYY-MM-DD."),
      }),
      outputSchema: z.object({
        orders: z.array(z.record(z.string(), z.unknown())),
        nextCursor: z.string().nullable(),
        pageSize: z.number(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (input) => {
      try {
        const page = await tenantDb.forTenant(identity.orgId, (sql) =>
          listOrders(sql, identity.orgId, input)
        );
        const text =
          page.orders.length === 0
            ? "No orders match. Your company may have no sales data yet, or the filters are too narrow."
            : `Orders page (${page.pageSize} shown${page.nextCursor ? ", more available" : ", last page"}):\n` +
              page.orders.map((o) => JSON.stringify(o)).join("\n") +
              (page.nextCursor ? `\nnextCursor: ${page.nextCursor}` : "");
        return textResult(text, { ...page });
      } catch (error) {
        return errorResult(
          `Could not list orders: ${error instanceof Error ? error.message : String(error)}.`
        );
      }
    }
  );

  server.registerTool(
    "get_sales_summary",
    {
      title: "Sales summary",
      description:
        "Totals for your company's sales grouped by month, product or customer: order counts, units and revenue in PKR. " +
        "Use this when the user asks for a summary, totals, or how sales break down.",
      inputSchema: z.object({
        groupBy: z.enum(["month", "product", "customer"]).describe("How to group the totals."),
      }),
      outputSchema: z.object({
        groupBy: z.string(),
        rows: z.array(z.record(z.string(), z.unknown())),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async ({ groupBy }) => {
      try {
        const rows = await tenantDb.forTenant(identity.orgId, (sql) =>
          getSalesSummary(sql, identity.orgId, groupBy)
        );
        const text =
          rows.length === 0
            ? `Sales summary by ${groupBy}: no rows. Your company has no sales data yet.`
            : `Sales summary by ${groupBy}:\n` + rows.map((r) => JSON.stringify(r)).join("\n");
        return textResult(text, { groupBy, rows });
      } catch (error) {
        return errorResult(
          `Could not build the sales summary: ${error instanceof Error ? error.message : String(error)}.`
        );
      }
    }
  );

  server.registerTool(
    "create_order",
    {
      title: "Create an order",
      description:
        "Record a new order for your company: one customer id, an order date, and one or more product lines with quantities. " +
        "Prices are copied from the catalog at order time. The order and its lines are written in one transaction, so a validation failure writes nothing. " +
        "Use this only when the user clearly asks to create or record an order, and confirm the customer, products and quantities with them first.",
      inputSchema: z.object({
        customerId: z.string().min(1).describe("The customer id in your company, e.g. CUST-001."),
        orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Order date, YYYY-MM-DD."),
        items: z
          .array(
            z.object({
              productId: z.string().min(1).describe("The product id in your company."),
              quantity: z.number().int().min(1).max(100000).describe("Units ordered."),
            })
          )
          .min(1)
          .max(50)
          .describe("The order lines."),
      }),
      outputSchema: z.object({
        orderId: z.string(),
        customer: z.string(),
        orderDate: z.string(),
        lines: z.array(
          z.object({
            product: z.string(),
            quantity: z.number(),
            unitPrice: z.number(),
            lineTotal: z.number(),
          })
        ),
        totalPkr: z.number(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) => {
      try {
        const created = await tenantDb.forTenant(identity.orgId, (sql) =>
          createOrder(sql, identity.orgId, input)
        );
        const text =
          `Order ${created.orderId} created for ${created.customer} on ${created.orderDate}: ` +
          created.lines
            .map((l) => `${l.quantity} x ${l.product} @ ${l.unitPrice} PKR = ${l.lineTotal} PKR`)
            .join("; ") +
          `. Total ${created.totalPkr} PKR.`;
        return textResult(text, { ...created });
      } catch (error) {
        return errorResult(
          `Could not create the order: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  );

  // ---- The admin-only tool, unchanged from step 04 ----
  //
  // A member who calls this gets a plain 403-style error, not a silent
  // empty list: pretending there are no members would be a lie, and a
  // lie is worse than a refusal. Only an admin of the caller's own
  // company is ever listed, and only that company's members.
  server.registerTool(
    "list_company_members",
    {
      title: "List company members",
      description:
        "List the members of the signed-in user's own company, with their name, email and role. " +
        "Admin only: a member (not an admin) gets a clear refusal instead. Use it when an admin asks who is in their company.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        company: z.string(),
        count: z.number(),
        members: z.array(
          z.object({
            name: z.string(),
            email: z.string(),
            role: z.string(),
          })
        ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      if (identity.role !== "admin") {
        return errorResult(
          `Only an admin of your company can list its members. You are a member, not an admin, so this request is refused (403). Ask an admin of ${identity.orgName} if you need the list.`
        );
      }
      const rows = await db
        .selectFrom("member as m")
        .innerJoin("user as u", "u.id", "m.userId")
        .select(["u.name as name", "u.email as email", "m.role as role"])
        .where("m.organizationId", "=", identity.orgId)
        .orderBy("m.createdAt", "asc")
        .execute();
      const members = rows.map((r) => ({
        name: String(r.name ?? ""),
        email: String(r.email ?? ""),
        role: String(r.role ?? ""),
      }));
      const text =
        members.length === 0
          ? `${identity.orgName} has no members listed.`
          : `${identity.orgName} has ${members.length} member${members.length === 1 ? "" : "s"}: ` +
            members.map((m) => `${m.name} (${m.email}, ${m.role})`).join("; ") +
            ".";
      return textResult(text, { company: identity.orgName, count: members.length, members });
    }
  );

  return server;
}

// The Worker routes, in order:
// - /sign-in and /consent: the HTML pages the OAuth flow redirects to.
// - /api/auth/* and /.well-known/*: Better Auth's own handler, which
//   serves sign-in, sign-up, the OAuth authorize/token/userinfo
//   endpoints, and the discovery metadata documents.
// - /mcp: the sales server, behind requireMcpAuth. The verified token's
//   subject is the user id; the company and role are looked up in D1 on
//   every request, never trusted from the client. The sales queries run
//   against Neon with the company id from D1, never from a tool argument.
// - anything else: 404.
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/sign-in") {
      return new Response(SIGN_IN_PAGE, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url.pathname === "/consent") {
      return new Response(CONSENT_PAGE, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    // wrangler types only knows bindings and vars; the secrets arrive
    // from .dev.vars locally and `wrangler secret put` in production,
    // so they are not in the generated Env type. The cast is honest
    // about that: the values must exist at runtime or auth creation
    // throws.
    const authEnv = env as unknown as AuthEnv;
    if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/.well-known/")) {
      const { auth } = createAuthFromEnv(authEnv);
      return auth.handler(request);
    }

    if (url.pathname === "/mcp") {
      const { auth, db } = createAuthFromEnv(authEnv);
      const resource = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/mcp`;
      const protectedFetch = requireMcpAuth(
        auth,
        async (req, claims) => {
          const userId = String(claims.sub ?? "");
          if (!userId) {
            return new Response(JSON.stringify({ error: "invalid_token" }), {
              status: 401,
              headers: { "content-type": "application/json" },
            });
          }
          // Hyperdrive carries the connector role's connection
          // string; the Worker itself holds no database secret. This
          // check happens after the token check, so a request with no
          // token still gets its 401 first. DATABASE_URL is only a
          // local-dev fallback from .dev.vars.
          const hyperdrive = (env as unknown as { HYPERDRIVE?: { connectionString: string } })
            .HYPERDRIVE;
          const databaseUrl =
            hyperdrive?.connectionString ??
            (env as unknown as { DATABASE_URL?: string }).DATABASE_URL;
          if (!databaseUrl) {
            return new Response(
              JSON.stringify({
                error: "server_error",
                error_description: "Hyperdrive is not bound on this Worker.",
              }),
              { status: 500, headers: { "content-type": "application/json" } }
            );
          }
          // The token proves who is calling. The name and email come
          // from D1, not from the token, so a stale claim can never
          // invent a person.
          const userRow = await db
            .selectFrom("user")
            .select(["name", "email"])
            .where("id", "=", userId)
            .executeTakeFirst();
          const identity = await resolveIdentity(
            db,
            userId,
            String(userRow?.name ?? ""),
            String(userRow?.email ?? "")
          );
          const tenantDb = createPgDb(databaseUrl);
          const handler = createMcpHandler(() => buildServer(tenantDb, db, identity), {
            route: "/mcp",
            legacy: "reject",
            authContext: { props: { userId, orgId: identity.orgId, role: identity.role } },
          });
          return handler(req, env, ctx);
        },
        { resource }
      );
      return protectedFetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
};

// Exported for the local test harness only (the MCP server over an
// in-memory database). The live Worker never imports this name.
export { buildServer };
