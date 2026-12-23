-- Guest checkout: orders.account_id was NOT NULL, but a buyer without a
-- signed-in session (guest purchase) has no account yet. Rebuild the table
-- to allow NULL, and keep the email-based entitlement lookup (buyer_email)
-- as the way a guest's allowances are found.
CREATE TABLE orders_new (
  id TEXT PRIMARY KEY,
  provider_order_id TEXT UNIQUE,
  account_id TEXT,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  currency TEXT,
  checkout_session_id TEXT,
  buyer_email TEXT,
  expires_at INTEGER,
  created_at INTEGER
);
INSERT INTO orders_new
  (id, provider_order_id, account_id, plan_id, amount_cents, status, updated_at, currency, checkout_session_id, buyer_email, expires_at, created_at)
SELECT id, provider_order_id, account_id, plan_id, amount_cents, status, updated_at, currency, checkout_session_id, buyer_email, expires_at, created_at
FROM orders;
DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;
CREATE INDEX orders_account_id ON orders (account_id);
CREATE INDEX orders_provider_order ON orders (provider_order_id);
