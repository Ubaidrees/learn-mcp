// Data matrix: prove the database itself keeps companies apart.
//
// Run with:
//   npm run db:matrix -- --org-a <your company id> --org-b <demo company id>
//
// It connects as the connector role (stockroom_app, from
// CONNECTOR_DATABASE_URL in .dev.vars), the same role the Worker
// uses through Hyperdrive, and acts as company A against every
// business table. Each check must PASS:
//
// - With app.tenant_id = A, a plain SELECT with no WHERE clause
//   returns only A's rows (catches a tool that forgets its filter).
// - With app.tenant_id = A, asking explicitly for B's rows returns
//   zero rows in every table.
// - With no company set at all, every table returns zero rows
//   (catches a query that runs outside forTenant).
// - With app.tenant_id = A, inserting a row for B is refused
//   (catches a policy missing WITH CHECK), and updating or deleting
//   B's rows touches zero rows.
//
// The connection string is never printed.

import { Pool, type PoolClient } from "@neondatabase/serverless";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DEV_VARS = join(dirname(fileURLToPath(import.meta.url)), "..", ".dev.vars");
const TABLES = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "staging.flat_sales",
  "staging.sales_1nf",
];

function loadDevVars(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

function arg(name: string): string | null {
  const args = process.argv.slice(2);
  const at = args.indexOf(name);
  if (at !== -1 && args[at + 1]) return args[at + 1];
  const eq = args.find((a) => a.startsWith(`${name}=`));
  return eq ? eq.slice(name.length + 1) : null;
}

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    passed++;
    console.log(`PASS ${label}${detail ? ` (${detail})` : ""}`);
  } else {
    failed++;
    console.log(`FAIL ${label}${detail ? ` (${detail})` : ""}`);
  }
}

async function count(client: PoolClient, sql: string, params: unknown[] = []): Promise<number> {
  const result = await client.query(sql, params as unknown[]);
  return Number(result.rows[0]?.n ?? 0);
}

async function main() {
  const orgA = arg("--org-a");
  const orgB = arg("--org-b");
  if (!orgA || !orgB) {
    console.error("Usage: npm run db:matrix -- --org-a <your company id> --org-b <other company id>");
    process.exit(1);
  }
  const url =
    process.env.CONNECTOR_DATABASE_URL ?? loadDevVars(DEV_VARS).CONNECTOR_DATABASE_URL;
  if (!url) {
    console.error("CONNECTOR_DATABASE_URL is not set in .dev.vars.");
    process.exit(1);
  }
  // Locally this runs over Neon's WebSocket pool; the deployed
  // Worker reaches the same role through Hyperdrive instead.
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const role = await client.query("SELECT current_user AS role");
    console.log(`Connected as ${role.rows[0].role}; acting as company A against company B.`);

    // No company set: fail closed on every table.
    for (const table of TABLES) {
      const n = await count(client, `SELECT COUNT(*) AS n FROM ${table}`);
      check(`no company set: ${table} returns zero rows`, n === 0, `${n} rows`);
    }

    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgA]);
    for (const table of TABLES) {
      const total = await count(client, `SELECT COUNT(*) AS n FROM ${table}`);
      const foreign = await count(
        client,
        `SELECT COUNT(*) AS n FROM ${table} WHERE org_id <> $1`,
        [orgA]
      );
      check(
        `as A, no WHERE: ${table} shows only A's rows`,
        foreign === 0,
        `${total} rows visible, ${foreign} foreign`
      );
      const explicit = await count(
        client,
        `SELECT COUNT(*) AS n FROM ${table} WHERE org_id = $1`,
        [orgB]
      );
      check(`as A, asking for B: ${table} returns zero rows`, explicit === 0, `${explicit} rows`);
    }

    // Writing for B must be refused by WITH CHECK.
    await client.query("SAVEPOINT write_probe");
    let insertRefused = false;
    try {
      await client.query(
        "INSERT INTO customers (org_id, customer_id, name, email, city) VALUES ($1, 'MATRIX-PROBE', 'Probe', 'probe@example.com', 'Karachi')",
        [orgB]
      );
    } catch {
      insertRefused = true;
    }
    await client.query("ROLLBACK TO SAVEPOINT write_probe");
    check("as A, inserting a row for B is refused (WITH CHECK)", insertRefused);

    const updated = await client.query(
      "UPDATE customers SET city = 'Nowhere' WHERE org_id = $1",
      [orgB]
    );
    check("as A, updating B's customers touches zero rows", updated.rowCount === 0);
    const deleted = await client.query("DELETE FROM orders WHERE org_id = $1", [orgB]);
    check("as A, deleting B's orders touches zero rows", deleted.rowCount === 0);
    await client.query("ROLLBACK");
  } finally {
    client.release();
    await pool.end().catch(() => undefined);
  }
  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    console.log("The data does NOT stay apart. Do not deploy until every check passes.");
    process.exit(1);
  }
  console.log("The data stays apart.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
