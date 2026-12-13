-- Step 06: row-level security on every business table.
--
-- The connector role (stockroom_app, created by db/connector-role.sql)
-- is the only role the Worker connects as, through Hyperdrive. These
-- policies make Postgres itself filter every query to the company in
-- app.tenant_id, which forTenant() sets per transaction from the
-- verified token. current_setting(..., true) returns NULL when no
-- company is set, so a query with no company sees no rows and can
-- write none: it fails closed.
--
-- FORCE is on so the table owner is not exempt from row security in
-- general, and each policy is written TO the connector role: that is
-- the only role the Worker can connect as, so it is the role the
-- database must constrain. The owner role is used only by hand, for
-- migrations and the seed script, and its connection string never
-- reaches the Worker or Hyperdrive.
--
-- TRUNCATE is revoked: row-level security does not apply to
-- TRUNCATE, so the connector role may never use it.

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON customers;
CREATE POLICY tenant_isolation ON customers TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON customers FROM PUBLIC;
REVOKE TRUNCATE ON customers FROM stockroom_app;

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON categories;
CREATE POLICY tenant_isolation ON categories TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON categories FROM PUBLIC;
REVOKE TRUNCATE ON categories FROM stockroom_app;

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON products;
CREATE POLICY tenant_isolation ON products TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON products FROM PUBLIC;
REVOKE TRUNCATE ON products FROM stockroom_app;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON orders;
CREATE POLICY tenant_isolation ON orders TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON orders FROM PUBLIC;
REVOKE TRUNCATE ON orders FROM stockroom_app;

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON order_items;
CREATE POLICY tenant_isolation ON order_items TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON order_items FROM PUBLIC;
REVOKE TRUNCATE ON order_items FROM stockroom_app;

ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.flat_sales;
CREATE POLICY tenant_isolation ON staging.flat_sales TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON staging.flat_sales FROM PUBLIC;
REVOKE TRUNCATE ON staging.flat_sales FROM stockroom_app;

ALTER TABLE staging.sales_1nf ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.sales_1nf FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.sales_1nf;
CREATE POLICY tenant_isolation ON staging.sales_1nf TO stockroom_app
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON staging.sales_1nf FROM PUBLIC;
REVOKE TRUNCATE ON staging.sales_1nf FROM stockroom_app;

