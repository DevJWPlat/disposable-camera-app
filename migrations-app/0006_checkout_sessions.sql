-- Tracks outstanding Stripe checkout attempts.
CREATE TABLE IF NOT EXISTS checkout_sessions (
  scope TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL,
  event_id INTEGER,
  stripe_session_id TEXT,
  params_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id),
  FOREIGN KEY (event_id) REFERENCES events(id)
);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_account
ON checkout_sessions (account_id);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_event
ON checkout_sessions (event_id);
