CREATE TABLE pass_bonus_grants (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL, period_key TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 100), reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500), actor_id TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_pass_bonus_period ON pass_bonus_grants(account_id,period_key);
CREATE TRIGGER pass_bonus_validate BEFORE INSERT ON pass_bonus_grants WHEN NOT EXISTS (
 SELECT 1 FROM odc_pass_state s WHERE s.id=NEW.account_id AND s.active=1 AND s.founder_access=0 AND s.period_key=NEW.period_key AND s.event_limit+NEW.amount<=1030
) BEGIN SELECT RAISE(ABORT,'Current subscription allowance unavailable'); END;
CREATE TRIGGER pass_bonus_audit AFTER INSERT ON pass_bonus_grants BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.actor_id,'subscription.bonus_granted',NEW.account_id,json_object('amount',NEW.amount,'reason',NEW.reason,'period',NEW.period_key));
END;
DROP TRIGGER odc_pass_reservation_limit;
DROP TRIGGER odc_pass_activation_limit;
DROP TRIGGER odc_record_pass_activation;
DROP VIEW odc_pass_state;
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
   WHERE c.account_id=b.id AND c.pass_period_key=b.period_key AND e.status='draft') AS reserved,
  30 + COALESCE((SELECT SUM(g.amount) FROM pass_bonus_grants g WHERE g.account_id=b.id AND g.period_key=b.period_key),0) AS event_limit
FROM base b;
-- A discounted checkout holds a slot until expiry or successful activation.
CREATE TRIGGER odc_pass_reservation_limit BEFORE INSERT ON checkout_sessions
WHEN NEW.pass_period_key IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM odc_pass_state a WHERE a.id=NEW.account_id AND a.active=1
    AND a.founder_access=0 AND a.period_key=NEW.pass_period_key
    AND a.used+a.reserved<a.event_limit
)
BEGIN SELECT RAISE(ABORT,'Yearly pass allowance unavailable'); END;
-- Free pass activation must satisfy the same quota inside the transaction.
CREATE TRIGGER odc_pass_activation_limit BEFORE UPDATE OF status ON events
WHEN OLD.status='draft' AND NEW.status='live' AND NEW.paid_via='pass'
AND NOT EXISTS (
  SELECT 1 FROM event_members m JOIN odc_pass_state a ON a.id=m.account_id
  WHERE m.event_id=OLD.id AND m.role='owner'
    AND (a.founder_access=1 OR (a.active=1 AND a.period_key IS NOT NULL
      AND OLD.tier_guests<=100 AND a.used+a.reserved<a.event_limit))
)
BEGIN SELECT RAISE(ABORT,'Yearly pass allowance unavailable'); END;
CREATE TRIGGER odc_record_pass_activation AFTER UPDATE OF status ON events
WHEN OLD.status='draft' AND NEW.status='live' AND NEW.paid_via='pass'
BEGIN
  INSERT INTO pass_event_usage(event_id,account_id,period_key,activated_at)
  SELECT NEW.id,a.id,a.period_key,NEW.paid_at
  FROM event_members m JOIN odc_pass_state a ON a.id=m.account_id
  WHERE m.event_id=NEW.id AND m.role='owner' AND a.founder_access=0
    AND a.active=1 AND a.period_key IS NOT NULL
    AND OLD.tier_guests<=100 AND a.used+a.reserved<a.event_limit
  ORDER BY a.id LIMIT 1;
END;
