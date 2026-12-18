-- Planning is a forecast, separate from approved commercial terms and actual time entries.
CREATE TABLE developer_capacity_versions(
 tenant_id TEXT NOT NULL,user_id TEXT NOT NULL,version INTEGER NOT NULL,
 weekly_minutes TEXT NOT NULL,exceptions TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,user_id,version),FOREIGN KEY(tenant_id,user_id) REFERENCES tenant_users(tenant_id,user_id)
);
CREATE TRIGGER capacity_no_update BEFORE UPDATE ON developer_capacity_versions BEGIN SELECT RAISE(ABORT,'capacity version immutable'); END;
CREATE TRIGGER capacity_no_delete BEFORE DELETE ON developer_capacity_versions BEGIN SELECT RAISE(ABORT,'capacity version immutable'); END;
CREATE TABLE job_plan_versions(
 tenant_id TEXT NOT NULL,job_id TEXT NOT NULL,version INTEGER NOT NULL,
 start_date TEXT,end_date TEXT,total_minutes INTEGER CHECK(total_minutes IS NULL OR total_minutes>=0),reason TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,job_id,version),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE TRIGGER plan_no_update BEFORE UPDATE ON job_plan_versions BEGIN SELECT RAISE(ABORT,'job plan immutable'); END;
CREATE TRIGGER plan_no_delete BEFORE DELETE ON job_plan_versions BEGIN SELECT RAISE(ABORT,'job plan immutable'); END;
