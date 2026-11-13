-- Self-serve events and the yearly pass (step 6).
-- Applied with: npx wrangler d1 migrations apply odc-events-db --remote

-- Yearly pass: active while pass_until is in the future.
ALTER TABLE accounts ADD COLUMN pass_until TEXT;
ALTER TABLE accounts ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE accounts ADD COLUMN stripe_subscription_id TEXT;

-- How a live event was paid for: card, pass or manual (set in the builder).
ALTER TABLE events ADD COLUMN paid_via TEXT;
