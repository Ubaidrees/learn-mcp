# Step 06: Production Data Tools on Neon - Notes

Live URL: https://learn-mcp-step-06.ubaidrees.workers.dev/mcp

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-06
Deployed: 13 December 2026
Neon project: my-neon-project (bitter-darkness-09998187), branches
step-06 (production) and dev-06 (experiments first)
D1 database: learn-mcp-step-06-auth, id 5baa2327-a5ff-48b8-a1a1-1168af4f5118
Hyperdrive: learn-mcp-step-06, id 688fdb580ad64378bb319d22c53c8760,
query caching disabled

## What was built

The step 05 sales server, made production-ready. This step was
written from my own step 05 code, following this step's README.

- Hyperdrive in front of Neon, with the pg driver and
  nodejs_compat. Caching is off on purpose: a cache that cannot see
  the company setting could hand one company another company's
  rows.
- Two roles. The owner role runs migrations and the seed script by
  hand and its string never reaches the Worker. The connector role
  `stockroom_app` (db/connector-role.sql) is the only role the
  Worker connects as, through Hyperdrive: it can read and write
  business rows, cannot change the schema, has no BYPASSRLS, and
  cannot TRUNCATE.
- Row-level security (migration 0005) enabled and forced on all
  seven business tables, with a policy TO stockroom_app:
  USING and WITH CHECK on
  `org_id = current_setting('app.tenant_id', true)`, so no company
  set means no rows visible and none writable. It fails closed.
- One helper, forTenant() in src/db.ts: every tool call opens a
  transaction, sets app.tenant_id from the verified token's company
  with set_config(..., true) so the setting dies with the
  transaction, runs the tool's queries, and commits. A pooled
  connection can never leak the last call's company.
- New tools: list_orders (filters plus cursor pagination on
  order_date and order_id), get_sales_summary (totals by month,
  product or customer), create_order (strict validation, customer
  and product checks with identical "not found" errors whether the
  id is missing or another company's, catalog price copied into
  unit_price, order and lines in the one transaction).
- The step 05 tools (describe_schema, answer_business_question,
  compare_designs) now also run inside forTenant, so the database
  guard covers them too. Their explicit org_id filters stay: two
  guards, either alone keeps companies apart.

## Proof: the data matrix

`npm run db:matrix` connects as stockroom_app and acts as one
company against another across all seven tables: 24 checks, all
PASS on both dev-06 and the step-06 branch. No company set sees
zero rows everywhere; company A sees only its own rows with no
WHERE clause and when explicitly asking for B's rows; inserting a
row for B is refused; updating or deleting B's rows touches zero
rows. Planted bugs and what caught them are in PLANTED_BUGS.md,
including the honest surprise that a policy without WITH CHECK
still refused the insert, because Postgres reuses USING as the
check when WITH CHECK is omitted.

## Live results, 13 December 2026

- Unauthenticated /mcp refused with "missing authorization header";
  sign-in page loads.
- Claude (claude-schema.png): fresh sign-up, 7 tables, 0 rows for
  the new company. After seeding (9 customers, 11 products, 50
  orders, 132 order items, 635,090 PKR): list_orders paged 5 + 5
  through the cursor (claude.png), create_order wrote
  ORD-20261213114254-815 for Al-Noor Traders, 2 x Cooking Oil 1L
  @ 850 = 1,700 PKR (claude-create-order.png), and the monthly
  summary totalled 636,790 PKR across 51 orders, the seeded total
  plus the new order (claude-summary.png).
- ChatGPT (chatgpt.png, chatgpt-summary.png), same account: the
  same first five orders and the same 636,790 PKR total. Same
  company, same data, both clients.
