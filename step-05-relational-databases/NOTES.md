# Step 05: Relational Databases - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-05
Live URL: https://learn-mcp-step-05.ubaidrees.workers.dev/mcp
Deployed: 13 December 2026
Neon project: my-neon-project (bitter-darkness-09998187), branches
step-05 (graded) and dev (tried first)
D1 database: learn-mcp-step-05-auth, id 76782099-4dfa-4a48-9f84-61c3aafad6fb

## What was built

The Step 04 signed-in server, now backed by a real relational database
on Neon Postgres instead of KV notes. Stockroom's sales data lives in
seven tables: customers, categories, products, orders, order_items,
plus two staging tables that show the journey from the messy flat
spreadsheet to the normalized design.

- Four migrations, applied dev branch first, then the step-05 branch:
  0001 flat sales, 0002 first normal form, 0003 second normal form,
  0004 third normal form. Each is recorded in schema_migrations, so
  re-running skips applied ones.
- Every business row carries org_id, and every tool query is scoped to
  the signed-in user's company from the verified token. No tool takes
  a company id as input.
- Read-only schema and sales tools: describe_schema explains the
  tables and how they connect, and the sales questions (top products,
  best customers, monthly revenue) are answered from real rows.
- order_items.unit_price is deliberately a copy of the price at order
  time, so a catalog price change never rewrites old orders.

## Live results, 13 December 2026

- Unauthenticated /mcp refused with "missing authorization header";
  sign-in page loads.
- Claude (claude.png): schema explained, 7 tables, 0 rows for the new
  company before seeding. The tool did not reveal the company id, so
  it was read from the D1 database instead.
- After seeding the demo sales into my company (9 customers, 11
  products, 50 orders, 132 order items, 635,090 PKR revenue):
  Claude (claude-business.png) ranked Wheat Flour 10kg first at
  143,000 PKR, then Basmati Rice 5kg 137,750 and Cooking Oil 1L
  75,750, adding up against the 635,090 total.
- ChatGPT (chatgpt.png), same account: best customer Korangi
  Supplies, 111,280 PKR from 8 orders; Karachi Foods last at 18,990
  from 1 order. Same company, same data, both clients.

## Honest note

Asked why the old spreadsheet gave Karachi Foods two cities, Claude
answered honestly that the flat staging table holds 0 rows for my
company (the seed copies only the normalized tables), so it could not
show the actual two cities, and explained the update anomaly in
general terms instead: the city was repeated on every order line, so
two lines could disagree; now the city lives once in customers and
orders only point at it. That limitation is recorded here rather than
hidden.
