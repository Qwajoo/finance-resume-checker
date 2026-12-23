-- One-time plans replace the subscription tiers (owner decision, 2026-12-23):
-- Single Polish $9.90 once, Season Pass $29 for 90 days.
UPDATE plans SET active = 0 WHERE id IN ('pro_monthly', 'pro_yearly', 'pass_7day');

INSERT INTO plans (id, name, price_cents, billing_period, rewrite_allowance, active) VALUES
  ('single_polish', 'Single Polish', 990, 'one-time', 15, 1),
  ('season_pass', 'Season Pass', 2900, '90-day', 120, 1)
ON CONFLICT (id) DO NOTHING;
