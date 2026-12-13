# Planted bugs: proving the data matrix catches leaks

The data matrix (`npm run db:matrix`) connects as the connector
role `stockroom_app`, the same role the Worker uses through
Hyperdrive, and acts as one company against another across all
seven business tables. Three bugs were planted on the dev-06
branch only, each of which the matrix must catch, then removed.
The step-06 branch was never touched by these experiments.

## Bug 1: a query with no WHERE clause

The matrix itself runs `SELECT COUNT(*) FROM <table>` with no
filter while acting as company A, for every table. With row-level
security on, it sees only A's rows (customers 9, products 11,
orders 50, order_items 132, all foreign counts 0). A tool that
forgets its company filter therefore leaks nothing.

## Bug 2: a policy without WITH CHECK

The customers policy was recreated with `USING` only, and the
matrix still passed all 24 checks, including "inserting a row for
B is refused". That is real Postgres behaviour worth knowing:
when `WITH CHECK` is omitted, the `USING` expression doubles as
the check. The explicit `WITH CHECK` stays in migration 0005
anyway, because the intent should be readable in the schema, not
implied.

## Bug 3: row-level security switched off

`ALTER TABLE customers DISABLE ROW LEVEL SECURITY` on dev-06.
The matrix caught it immediately:

```
FAIL no company set: customers returns zero rows (9 rows)
FAIL as A, inserting a row for B is refused (WITH CHECK)
22 passed, 2 failed.
The data does NOT stay apart. Do not deploy until every check passes.
```

RLS was re-enabled and forced, the probe row deleted, and the
clean matrix run passes 24 of 24: no company set sees zero rows
in every table, company A sees only its own rows with or without
a WHERE clause, explicit requests for company B's rows return
zero, and writes against B are refused or touch zero rows.
