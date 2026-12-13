-- The connector role: the only role the Worker ever connects as,
-- through Hyperdrive. It can read and write business rows, but it
-- cannot change the schema, cannot bypass row-level security, and
-- cannot TRUNCATE.
--
-- Run this once per Neon branch (dev first, then step-06), as the
-- owner, with CHANGE_ME replaced by a generated password. Never
-- commit the filled-in file; the committed copy keeps CHANGE_ME.
-- Safe to run twice.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stockroom_app') THEN
    CREATE ROLE stockroom_app LOGIN PASSWORD 'CHANGE_ME';
  ELSE
    ALTER ROLE stockroom_app WITH LOGIN PASSWORD 'CHANGE_ME';
  END IF;
END $$;

ALTER ROLE stockroom_app NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO stockroom_app;
GRANT USAGE ON SCHEMA staging TO stockroom_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON customers, categories, products, orders, order_items
  TO stockroom_app;
GRANT SELECT ON staging.flat_sales, staging.sales_1nf TO stockroom_app;
REVOKE TRUNCATE
  ON customers, categories, products, orders, order_items,
     staging.flat_sales, staging.sales_1nf
  FROM stockroom_app;
