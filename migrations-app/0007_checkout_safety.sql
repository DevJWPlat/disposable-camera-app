CREATE TRIGGER IF NOT EXISTS checkout_requires_draft
BEFORE INSERT ON checkout_sessions
WHEN NEW.event_id IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM events
  WHERE id = NEW.event_id
    AND status = 'draft'
    AND is_active = 1
    AND purged_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'Event is no longer an active draft');
END;

CREATE TRIGGER IF NOT EXISTS checkout_prevents_event_deletion
BEFORE DELETE ON events
WHEN EXISTS (
  SELECT 1 FROM checkout_sessions
  WHERE event_id = OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'Event has an outstanding checkout');
END;

CREATE TRIGGER IF NOT EXISTS checkout_prevents_pass_activation
BEFORE UPDATE OF status ON events
WHEN OLD.status = 'draft'
  AND NEW.status = 'live'
  AND NEW.paid_via = 'pass'
  AND EXISTS (
    SELECT 1 FROM checkout_sessions
    WHERE event_id = OLD.id
  )
BEGIN
  SELECT RAISE(ABORT, 'Event has an outstanding card checkout');
END;
