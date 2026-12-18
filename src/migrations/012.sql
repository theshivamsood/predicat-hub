-- Immutable provenance linking generated versions to their exact validated inputs.
CREATE TABLE creative_generation_runs(
 tenant_id TEXT NOT NULL, version_id TEXT NOT NULL, job_id TEXT NOT NULL,
 template_code TEXT NOT NULL, template_version INTEGER NOT NULL,
 config_schema INTEGER NOT NULL, config_json TEXT NOT NULL, variant_trace TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,version_id),
 FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE INDEX creative_generation_job ON creative_generation_runs(tenant_id,job_id,created_at);
CREATE TRIGGER creative_generation_no_update BEFORE UPDATE ON creative_generation_runs
 BEGIN SELECT RAISE(ABORT,'Generation records are immutable'); END;
CREATE TRIGGER creative_generation_no_delete BEFORE DELETE ON creative_generation_runs
 BEGIN SELECT RAISE(ABORT,'Generation records are immutable'); END;
