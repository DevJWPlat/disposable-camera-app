CREATE TABLE staff_benefits (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES founder_team(email),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 unlimited INTEGER NOT NULL CHECK(unlimited IN (0,1)),
 annual_events INTEGER NOT NULL CHECK(annual_events BETWEEN 0 AND 1000),
 max_guests INTEGER NOT NULL CHECK(max_guests IN (25,50,100,175,250)),
 discount_percent INTEGER NOT NULL CHECK(discount_percent IN (0,10,15,20,25,50,75)),
 expires_at TEXT,
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE TRIGGER staff_benefits_audit_insert AFTER INSERT ON staff_benefits BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'benefits.created',NEW.email,json_object('enabled',NEW.enabled,'unlimited',NEW.unlimited,'annualEvents',NEW.annual_events,'maxGuests',NEW.max_guests,'discount',NEW.discount_percent,'expiresAt',NEW.expires_at));
END;
CREATE TRIGGER staff_benefits_audit_update AFTER UPDATE ON staff_benefits BEGIN
 INSERT INTO founder_audit(actor_id,action,target,details) VALUES(NEW.updated_by,'benefits.updated',NEW.email,json_object('enabled',NEW.enabled,'unlimited',NEW.unlimited,'annualEvents',NEW.annual_events,'maxGuests',NEW.max_guests,'discount',NEW.discount_percent,'expiresAt',NEW.expires_at));
END;
