-- Atomic complimentary activation. No card payment or pass slot is created.
ALTER TABLE promo_redemptions ADD COLUMN tier_guests INTEGER;
CREATE TRIGGER odc_validate_promo_redemption BEFORE INSERT ON promo_redemptions
WHEN NOT EXISTS (
  SELECT 1 FROM events e JOIN promo_codes p ON p.code=NEW.code
  JOIN event_members m ON m.event_id=e.id AND m.role='owner'
  JOIN accounts a ON a.id=m.account_id
  WHERE e.id=NEW.event_id AND a.id=NEW.account_id
    AND e.status='draft' AND e.is_active=1 AND e.purged_at IS NULL
    AND e.tier_guests=NEW.tier_guests AND e.tier_guests IN (25,50,100,175,250)
    AND e.tier_guests<=p.max_guests AND p.disabled=0
    AND (p.email IS NULL OR lower(p.email)=lower(a.email))
    AND (p.expires_at IS NULL OR p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    AND (SELECT COUNT(*) FROM promo_redemptions r WHERE r.code=p.code)<p.max_uses
    AND NOT EXISTS (SELECT 1 FROM checkout_sessions c WHERE c.event_id=e.id)
)
BEGIN SELECT RAISE(ABORT,'Complimentary code unavailable'); END;
CREATE TRIGGER odc_activate_promo_redemption AFTER INSERT ON promo_redemptions
BEGIN
  DELETE FROM sessions WHERE event_id=NEW.event_id;
  UPDATE events SET status='live', paid_at=COALESCE(paid_at,NEW.redeemed_at),
    paid_via='promo', updated_at=NEW.redeemed_at WHERE id=NEW.event_id AND status='draft';
END;
-- Protect an activated complimentary event against a stale concurrent draft save/delete.
-- An intentional support upgrade/removal needs a separately designed admin operation.
CREATE TRIGGER odc_promo_lock_tier BEFORE UPDATE OF tier_guests ON events
WHEN OLD.status='live' AND OLD.paid_via='promo' AND NEW.tier_guests IS NOT OLD.tier_guests
BEGIN SELECT RAISE(ABORT,'Complimentary event tier is locked'); END;
CREATE TRIGGER odc_promo_lock_delete BEFORE DELETE ON events
WHEN OLD.status='live' AND OLD.paid_via='promo'
BEGIN SELECT RAISE(ABORT,'Complimentary event cannot be deleted as a draft'); END;
