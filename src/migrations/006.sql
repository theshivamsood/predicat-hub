CREATE TABLE account_absences(
 tenant_id TEXT NOT NULL, id TEXT NOT NULL, owner_id TEXT NOT NULL, substitute_id TEXT NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL, timezone TEXT NOT NULL, created_at TEXT NOT NULL, cancelled_at TEXT,
 PRIMARY KEY(tenant_id,id),CHECK(owner_id!=substitute_id),CHECK(start_date<=end_date),
 FOREIGN KEY(tenant_id,owner_id) REFERENCES tenant_users(tenant_id,user_id),
 FOREIGN KEY(tenant_id,substitute_id) REFERENCES tenant_users(tenant_id,user_id)
);
CREATE INDEX absence_owner ON account_absences(tenant_id,owner_id,start_date,end_date);
CREATE INDEX absence_substitute ON account_absences(tenant_id,substitute_id,start_date,end_date);
CREATE TABLE assignment_history(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('account','developer')),
 before_user_id TEXT REFERENCES users(id),after_user_id TEXT REFERENCES users(id),actor_id TEXT REFERENCES users(id),
 reason TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
INSERT INTO assignment_history SELECT tenant_id,lower(hex(randomblob(16))),id,'account',NULL,pm_id,NULL,'Initial migrated assignment',created_at FROM jobs WHERE pm_id IS NOT NULL;
INSERT INTO assignment_history SELECT tenant_id,lower(hex(randomblob(16))),id,'developer',NULL,developer_id,NULL,'Initial migrated assignment',created_at FROM jobs WHERE developer_id IS NOT NULL;
CREATE TRIGGER assignment_history_immutable_update BEFORE UPDATE ON assignment_history BEGIN SELECT RAISE(ABORT,'assignment history immutable'); END;
CREATE TRIGGER assignment_history_immutable_delete BEFORE DELETE ON assignment_history BEGIN SELECT RAISE(ABORT,'assignment history immutable'); END;
ALTER TABLE notifications ADD COLUMN redirected_from_user_id TEXT REFERENCES users(id);
ALTER TABLE notifications ADD COLUMN kind TEXT NOT NULL DEFAULT 'general';
ALTER TABLE notifications ADD COLUMN audience TEXT NOT NULL DEFAULT 'all';
ALTER TABLE notifications ADD COLUMN version_id TEXT;
CREATE TABLE deadline_alert_events(
 tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,deadline_date TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('approaching','missed')),
 created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,job_id,deadline_date,kind),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
