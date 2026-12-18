CREATE TABLE business_calendars(
 tenant_id TEXT NOT NULL REFERENCES tenants(id),id TEXT NOT NULL,version INTEGER NOT NULL,
 timezone TEXT NOT NULL,working_days TEXT NOT NULL,holidays TEXT NOT NULL,open_time TEXT NOT NULL,close_time TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,version)
);
ALTER TABLE jobs ADD COLUMN calendar_id TEXT;
CREATE TABLE recurring_schedules(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,source_job_id TEXT NOT NULL,owner_id TEXT NOT NULL,blueprint TEXT NOT NULL,
 frequency TEXT NOT NULL CHECK(frequency IN('daily','weekly','monthly')),next_date TEXT NOT NULL,anchor_day INTEGER NOT NULL,timezone TEXT NOT NULL,
 lead_days INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('active','paused','cancelled')),last_error TEXT,created_at TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,source_job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,owner_id) REFERENCES tenant_users(tenant_id,user_id)
);
CREATE TABLE recurring_occurrences(
 tenant_id TEXT NOT NULL,schedule_id TEXT NOT NULL,occurrence_date TEXT NOT NULL,job_id TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,schedule_id,occurrence_date),FOREIGN KEY(tenant_id,schedule_id) REFERENCES recurring_schedules(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE INDEX recurring_due ON recurring_schedules(state,next_date);
CREATE TABLE template_revisions(tenant_id TEXT NOT NULL,template_id TEXT NOT NULL,revision INTEGER NOT NULL,name TEXT NOT NULL,config TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,template_id,revision),FOREIGN KEY(tenant_id,template_id) REFERENCES templates(tenant_id,id));
