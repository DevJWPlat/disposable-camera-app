CREATE TABLE business_profile (
 id INTEGER PRIMARY KEY CHECK(id=1), profile_json TEXT NOT NULL CHECK(json_valid(profile_json)), updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
CREATE TRIGGER business_profile_insert AFTER INSERT ON business_profile BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'settings.business_profile','business_profile',json_object('operation','created'));
END;
CREATE TRIGGER business_profile_update AFTER UPDATE ON business_profile WHEN OLD.profile_json IS NOT NEW.profile_json BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'settings.business_profile','business_profile',json_object('operation','updated'));
END;
