CREATE TABLE storage_extensions (
 id TEXT PRIMARY KEY, event_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 previous_expiry TEXT NOT NULL, new_expiry TEXT NOT NULL, reason TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX storage_extensions_event ON storage_extensions(event_id,created_at);
CREATE TRIGGER storage_extension_apply AFTER INSERT ON storage_extensions BEGIN
 UPDATE events SET storage_until=NEW.new_expiry, storage_reminder_sent_at=NULL, updated_at=NEW.created_at
 WHERE id=NEW.event_id AND purged_at IS NULL AND storage_until=NEW.previous_expiry
 AND julianday(storage_until)>julianday('now') AND julianday(NEW.new_expiry)>julianday(storage_until);
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Gallery expiry changed or cannot be extended') END;
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.actor_id,'storage.extended',NEW.event_id,json_object('previousExpiry',NEW.previous_expiry,'newExpiry',NEW.new_expiry,'reason',NEW.reason));
END;
