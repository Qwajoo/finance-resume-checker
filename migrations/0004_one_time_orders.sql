-- One-time purchase support (pricing contract: Single Polish $9.90 once,
-- Season Pass $29 once / 90 days). Orders bind a checkout session, a currency,
-- the buyer's email (guest buyers) and the pass's expiry; rewrite_ledger counts
-- each paid rewrite against the exact order that paid for it, so derived
-- allowances always match the source order (P26).
ALTER TABLE orders ADD COLUMN currency TEXT;
ALTER TABLE orders ADD COLUMN checkout_session_id TEXT;
ALTER TABLE orders ADD COLUMN buyer_email TEXT;
ALTER TABLE orders ADD COLUMN expires_at INTEGER;
ALTER TABLE orders ADD COLUMN created_at INTEGER;
UPDATE orders SET created_at = updated_at WHERE created_at IS NULL;

ALTER TABLE plans ADD COLUMN valid_days INTEGER;
UPDATE plans SET valid_days = 90 WHERE id = 'season_pass';

CREATE TABLE IF NOT EXISTS rewrite_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rewrite_ledger_account ON rewrite_ledger (account_id, order_id);
