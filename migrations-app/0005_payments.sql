-- Card payments through Stripe (step 6).
-- Applied with: npx wrangler d1 migrations apply odc-events-db --remote

-- One row per completed Stripe payment, so a resent notification is only
-- ever acted on once.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  stripe_id TEXT NOT NULL UNIQUE,
  account_id TEXT,
  event_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'pass')),
  amount_pence INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- 1 while the yearly pass will renew, 0 once it's been cancelled.
ALTER TABLE accounts ADD COLUMN pass_renews INTEGER;
