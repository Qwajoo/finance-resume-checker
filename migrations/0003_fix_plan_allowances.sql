-- Align the plans table with the pricing contract (pricing.md + offer-decisions.md):
-- Single Polish = 6 cloud rewrites for one resume; Season Pass = 30 rewrites in 90 days.
-- 0002 used ON CONFLICT DO NOTHING, so the rows an older round inserted (15/120) were never updated.
UPDATE plans SET rewrite_allowance = 6 WHERE id = 'single_polish';
UPDATE plans SET rewrite_allowance = 30 WHERE id = 'season_pass';
