// The Postgres connection for this Worker, step 06 edition.
//
// Step 05 reached Neon with the HTTP driver and an owner-role
// connection string. Step 06 is production-shaped:
//
// - The Worker connects through Cloudflare Hyperdrive, which pools
//   Postgres connections in front of Neon, so many short tool calls
//   do not exhaust Neon's connection limit. Hyperdrive's connection
//   string carries the least-privilege connector role
//   (stockroom_app), never the owner. Query caching is disabled on
//   the Hyperdrive config: a cache that cannot see the company
//   setting could hand one company another company's rows.
// - Every tool call runs inside forTenant(): one transaction that
//   first sets app.tenant_id from the verified token's company with
//   set_config(..., true), so the setting dies with the transaction
//   and a pooled connection can never leak the last call's company
//   into the next call. Row-level security policies (migration
//   0005) read that setting and filter every table to that company,
//   failing closed when it is not set.
//
// The SqlAdapter interface is unchanged from step 05: query(text,
// params). Inside forTenant the adapter is bound to the transaction's
// single client, so all of a tool's queries share the company
// setting and commit or roll back together.

import { Client } from "pg";

export interface SqlAdapter {
  query(text: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
}

export interface TenantDb {
  forTenant<T>(orgId: string, fn: (sql: SqlAdapter) => Promise<T>): Promise<T>;
}

export function createPgDb(connectionString: string): TenantDb {
  return {
    async forTenant(orgId, fn) {
      const client = new Client({ connectionString });
      await client.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
        const sql: SqlAdapter = {
          async query(text: string, params: unknown[] = []) {
            const result = await client.query(text, params as unknown[]);
            return result.rows as Record<string, unknown>[];
          },
        };
        const out = await fn(sql);
        await client.query("COMMIT");
        return out;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // The connection may already be gone; the original error
          // is the one worth reporting.
        }
        throw error;
      } finally {
        await client.end().catch(() => undefined);
      }
    },
  };
}

// Numbers come back from Postgres as strings for NUMERIC, and as
// numbers for INTEGER. Dates come back as Date objects from pg.
// Every tool normalizes with these helpers so the model always sees
// plain JSON numbers and ISO date strings.
export function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

export function rowsAsNumbers(
  rows: Record<string, unknown>[],
  numericKeys: string[]
): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = { ...row };
    for (const key of numericKeys) {
      if (key in out) out[key] = num(out[key]);
    }
    return out;
  });
}
