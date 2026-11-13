-- Customer accounts (step 6): sign in by emailed link, own events.
-- Applied with: npx wrangler d1 migrations apply odc-events-db --remote

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

-- One row per emailed sign-in link. Only the hash of the link's token is kept.
CREATE TABLE IF NOT EXISTS login_tokens (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  ip_hash TEXT,
  next_url TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_login_tokens_email ON login_tokens (email, created_at);
CREATE INDEX IF NOT EXISTS idx_login_tokens_ip ON login_tokens (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS account_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT,
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);

-- Who can manage which event: the owner who paid, and organisers they invite.
CREATE TABLE IF NOT EXISTS event_members (
  event_id INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'organiser')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, account_id),
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);
CREATE INDEX IF NOT EXISTS idx_event_members_account ON event_members (account_id);

-- Self-serve events start as drafts and go live once paid.
-- Every event made before this migration stays live.
ALTER TABLE events ADD COLUMN status TEXT NOT NULL DEFAULT 'live';
ALTER TABLE events ADD COLUMN tier_guests INTEGER;
ALTER TABLE events ADD COLUMN paid_at TEXT;
