-- ODC annual pass entitlement and durable usage accounting.
ALTER TABLE accounts ADD COLUMN founder_access INTEGER NOT NULL DEFAULT 0 CHECK (founder_access IN (0,1));
ALTER TABLE accounts ADD COLUMN pass_period_start TEXT;
ALTER TABLE checkout_sessions ADD COLUMN pass_period_key TEXT;
CREATE TABLE pass_event_usage (
  event_id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  activated_at TEXT NOT NULL
);
CREATE INDEX idx_pass_usage_period ON pass_event_usage(account_id, period_key);
CREATE INDEX idx_checkout_pass_period ON checkout_sessions(account_id, pass_period_key);
CREATE VIEW odc_pass_state AS
WITH base AS (
  SELECT id, founder_access, pass_until, pass_renews,
    CASE WHEN pass_until > strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 1 ELSE 0 END AS active,
    CASE WHEN stripe_subscription_id IS NOT NULL AND pass_period_start IS NOT NULL
      THEN stripe_subscription_id || ':' || pass_period_start END AS period_key
  FROM accounts
)
SELECT b.*,
  (SELECT COUNT(*) FROM pass_event_usage u WHERE u.account_id=b.id AND u.period_key=b.period_key) AS used,
  (SELECT COUNT(*) FROM checkout_sessions c JOIN events e ON e.id=c.event_id
   WHERE c.account_id=b.id AND c.pass_period_key=b.period_key AND e.status='draft') AS reserved
FROM base b;
-- A discounted checkout holds a slot until expiry or successful activation.
CREATE TRIGGER odc_pass_reservation_limit BEFORE INSERT ON checkout_sessions
WHEN NEW.pass_period_key IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM odc_pass_state a WHERE a.id=NEW.account_id AND a.active=1
    AND a.founder_access=0 AND a.period_key=NEW.pass_period_key
    AND a.used+a.reserved<30
)
BEGIN SELECT RAISE(ABORT,'Yearly pass allowance unavailable'); END;
-- Free pass activation must satisfy the same quota inside the transaction.
CREATE TRIGGER odc_pass_activation_limit BEFORE UPDATE OF status ON events
WHEN OLD.status='draft' AND NEW.status='live' AND NEW.paid_via='pass'
AND NOT EXISTS (
  SELECT 1 FROM event_members m JOIN odc_pass_state a ON a.id=m.account_id
  WHERE m.event_id=OLD.id AND m.role='owner'
    AND (a.founder_access=1 OR (a.active=1 AND a.period_key IS NOT NULL
      AND OLD.tier_guests<=100 AND a.used+a.reserved<30))
)
BEGIN SELECT RAISE(ABORT,'Yearly pass allowance unavailable'); END;
-- Usage is never restored by deleting or closing an event.
CREATE TRIGGER odc_record_pass_activation AFTER UPDATE OF status ON events
WHEN OLD.status='draft' AND NEW.status='live' AND NEW.paid_via='pass'
BEGIN
  INSERT INTO pass_event_usage(event_id,account_id,period_key,activated_at)
  SELECT NEW.id,a.id,a.period_key,NEW.paid_at
  FROM event_members m JOIN odc_pass_state a ON a.id=m.account_id
  WHERE m.event_id=NEW.id AND m.role='owner' AND a.founder_access=0
    AND a.active=1 AND a.period_key IS NOT NULL
    AND OLD.tier_guests<=100 AND a.used+a.reserved<30
  ORDER BY a.id LIMIT 1;
END;
CREATE TRIGGER odc_record_discounted_activation AFTER UPDATE OF status ON events
WHEN OLD.status='draft' AND NEW.status='live' AND NEW.paid_via='card'
BEGIN
  INSERT INTO pass_event_usage(event_id,account_id,period_key,activated_at)
  SELECT NEW.id,c.account_id,c.pass_period_key,NEW.paid_at
  FROM checkout_sessions c WHERE c.event_id=NEW.id AND c.pass_period_key IS NOT NULL;
END;
