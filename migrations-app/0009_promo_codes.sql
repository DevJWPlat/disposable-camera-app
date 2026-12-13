CREATE TABLE promo_codes (
 code TEXT PRIMARY KEY NOT NULL,
 max_guests INTEGER NOT NULL CHECK(max_guests IN (25,50,100,175,250)),
 max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 1000),
 email TEXT,
 expires_at TEXT,
 disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TABLE promo_redemptions (
 event_id TEXT PRIMARY KEY NOT NULL,
 code TEXT NOT NULL REFERENCES promo_codes(code),
 account_id TEXT NOT NULL,
 redeemed_at TEXT NOT NULL
);
CREATE INDEX promo_redemptions_code ON promo_redemptions(code);
