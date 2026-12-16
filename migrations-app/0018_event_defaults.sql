CREATE TABLE event_defaults (
 id INTEGER PRIMARY KEY CHECK(id=1), defaults_json TEXT NOT NULL CHECK(json_valid(defaults_json)), updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
CREATE TRIGGER event_defaults_insert AFTER INSERT ON event_defaults BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'settings.event_defaults','event_defaults',json_object('new',json(NEW.defaults_json)));
END;
CREATE TRIGGER event_defaults_update AFTER UPDATE ON event_defaults WHEN OLD.defaults_json IS NOT NEW.defaults_json BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'settings.event_defaults','event_defaults',json_object('old',json(OLD.defaults_json),'new',json(NEW.defaults_json)));
END;
