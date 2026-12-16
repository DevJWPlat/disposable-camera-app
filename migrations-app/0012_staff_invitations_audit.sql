ALTER TABLE founder_team ADD COLUMN accepted_at TEXT;
ALTER TABLE founder_team ADD COLUMN invited_at TEXT;
ALTER TABLE founder_team ADD COLUMN invite_attempt_at TEXT;
ALTER TABLE founder_team ADD COLUMN updated_by TEXT;
-- Existing records retain their previous eligibility; this is a migration marker,
-- not evidence that a historical invitation was accepted.
ALTER TABLE founder_team ADD COLUMN legacy_access INTEGER NOT NULL DEFAULT 0 CHECK(legacy_access IN (0,1));
UPDATE founder_team SET legacy_access=1;
ALTER TABLE promo_codes ADD COLUMN disabled_by TEXT;
CREATE TABLE founder_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor_id TEXT,
 action TEXT NOT NULL,
 target TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER founder_audit_team_insert AFTER INSERT ON founder_team BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'team.created',NEW.email,json_object('role',NEW.role,'permissions',json(NEW.permissions_json),'active',NEW.active));
END;
CREATE TRIGGER founder_audit_team_update AFTER UPDATE ON founder_team
WHEN OLD.role IS NOT NEW.role OR OLD.permissions_json IS NOT NEW.permissions_json OR OLD.active IS NOT NEW.active OR OLD.display_name IS NOT NEW.display_name BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'team.updated',NEW.email,json_object('oldRole',OLD.role,'newRole',NEW.role,'oldPermissions',json(OLD.permissions_json),'newPermissions',json(NEW.permissions_json),'oldActive',OLD.active,'newActive',NEW.active));
END;
CREATE TRIGGER founder_audit_team_accept AFTER UPDATE OF accepted_at ON founder_team WHEN OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL BEGIN
 INSERT INTO founder_audit(actor_id,action,target) VALUES(NEW.updated_by,'team.accepted',NEW.email);
END;
CREATE TRIGGER founder_audit_promo_insert AFTER INSERT ON promo_codes BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.created_by,'promotion.created',NEW.code,json_object('maxGuests',NEW.max_guests,'maxUses',NEW.max_uses));
END;
CREATE TRIGGER founder_audit_promo_disable AFTER UPDATE OF disabled ON promo_codes WHEN OLD.disabled=0 AND NEW.disabled=1 BEGIN
 INSERT INTO founder_audit(actor_id,action,target) VALUES(NEW.disabled_by,'promotion.disabled',NEW.code);
END;
