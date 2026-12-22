-- Finance Resume Checker: the five tables the backend contract names, plus
-- the platform-standard shipsite_events inbox for the site's own analytics
-- kit. The free ATS check uses none of these — it runs entirely in the
-- browser. Sessions serve sign-in; plans/usage/orders serve the metered
-- cloud rewrite; shipsite_contact_messages stores the contact form.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account_id ON sessions (account_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  provider_order_id TEXT UNIQUE,
  account_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_account_id ON orders (account_id);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  billing_period TEXT NOT NULL,
  rewrite_allowance INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS usage (
  account_id TEXT NOT NULL,
  period TEXT NOT NULL,
  rewrite_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, period)
);

CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  sid TEXT,
  created_at INTEGER NOT NULL
);

INSERT INTO plans (id, name, price_cents, billing_period, rewrite_allowance, active) VALUES
  ('free', 'Free', 0, 'none', 0, 1),
  ('pro_monthly', 'Pro monthly', 900, 'monthly', 40, 1),
  ('pro_yearly', 'Pro yearly', 9000, 'yearly', 40, 1),
  ('pass_7day', '7-day pass', 995, '7-day', 15, 1)
ON CONFLICT (id) DO NOTHING;
