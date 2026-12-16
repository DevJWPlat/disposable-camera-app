ALTER TABLE staff_benefits ADD COLUMN allowance_start TEXT;
UPDATE staff_benefits SET allowance_start=updated_at;
CREATE TABLE staff_redemptions (
 event_id INTEGER PRIMARY KEY REFERENCES events(id), email TEXT NOT NULL COLLATE NOCASE,
 account_id TEXT NOT NULL, period_year INTEGER NOT NULL, tier_guests INTEGER NOT NULL,
 redeemed_at TEXT NOT NULL
);
CREATE INDEX staff_redemptions_period ON staff_redemptions(email,period_year);
CREATE VIEW staff_allowance AS
 SELECT b.*, CAST(strftime('%Y','now') AS INTEGER) - CASE WHEN strftime('%m-%d','now') < substr(b.allowance_start,6,5) THEN 1 ELSE 0 END AS period_year
 FROM staff_benefits b WHERE allowance_start IS NOT NULL;
CREATE TRIGGER staff_validate_redemption BEFORE INSERT ON staff_redemptions WHEN NOT EXISTS (
 SELECT 1 FROM staff_allowance b JOIN accounts a ON a.email=b.email COLLATE NOCASE
 JOIN event_members m ON m.account_id=a.id AND m.role='owner' JOIN events e ON e.id=m.event_id
 WHERE b.email=NEW.email COLLATE NOCASE AND a.id=NEW.account_id AND a.founder_access=0
 AND e.id=NEW.event_id AND e.status='draft' AND e.is_active=1 AND e.purged_at IS NULL
 AND e.tier_guests=NEW.tier_guests AND e.tier_guests IN (25,50,100,175,250) AND e.tier_guests<=b.max_guests
 AND b.enabled=1 AND (b.expires_at IS NULL OR b.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 AND b.period_year=NEW.period_year AND (b.unlimited=1 OR (SELECT COUNT(*) FROM staff_redemptions r WHERE r.email=b.email AND r.period_year=b.period_year)<b.annual_events)
 AND NOT EXISTS(SELECT 1 FROM checkout_sessions c WHERE c.event_id=e.id)
) BEGIN SELECT RAISE(ABORT,'Staff benefit unavailable'); END;
CREATE TRIGGER staff_activate_redemption AFTER INSERT ON staff_redemptions BEGIN
 DELETE FROM sessions WHERE event_id=NEW.event_id;
 UPDATE events SET status='live',paid_at=COALESCE(paid_at,NEW.redeemed_at),paid_via='staff',updated_at=NEW.redeemed_at WHERE id=NEW.event_id AND status='draft';
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.account_id,'benefits.redeemed',NEW.email,json_object('eventId',NEW.event_id,'guests',NEW.tier_guests,'period',NEW.period_year));
END;
CREATE TRIGGER staff_lock_tier BEFORE UPDATE OF tier_guests ON events WHEN OLD.status='live' AND OLD.paid_via='staff' AND NEW.tier_guests IS NOT OLD.tier_guests BEGIN SELECT RAISE(ABORT,'Staff event tier is locked'); END;
CREATE TRIGGER staff_lock_delete BEFORE DELETE ON events WHEN EXISTS(SELECT 1 FROM staff_redemptions WHERE event_id=OLD.id) BEGIN SELECT RAISE(ABORT,'Staff redemption history must be retained'); END;
