-- Existing jobs retain the original ACC path. New jobs explicitly opt into the complete matrix.
ALTER TABLE jobs ADD COLUMN qa_profiles TEXT NOT NULL DEFAULT '[]';
ALTER TABLE jobs ADD COLUMN qa_matrix_required INTEGER NOT NULL DEFAULT 0 CHECK(qa_matrix_required IN(0,1));
CREATE TRIGGER job_qa_snapshot_immutable BEFORE UPDATE OF qa_profiles,qa_matrix_required ON jobs
 WHEN NEW.qa_profiles!=OLD.qa_profiles OR NEW.qa_matrix_required!=OLD.qa_matrix_required
 BEGIN SELECT RAISE(ABORT,'job QA snapshot immutable'); END;
CREATE TABLE qa_profile_versions(
 tenant_id TEXT NOT NULL REFERENCES tenants(id),code TEXT NOT NULL,version INTEGER NOT NULL,configuration TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,code,version)
);
CREATE TRIGGER qa_profile_no_update BEFORE UPDATE ON qa_profile_versions BEGIN SELECT RAISE(ABORT,'QA profile immutable'); END;
CREATE TRIGGER qa_profile_no_delete BEFORE DELETE ON qa_profile_versions BEGIN SELECT RAISE(ABORT,'QA profile immutable'); END;
ALTER TABLE acc_evidence ADD COLUMN lang TEXT;
ALTER TABLE acc_evidence ADD COLUMN format TEXT;
ALTER TABLE acc_evidence ADD COLUMN version_hash TEXT;
ALTER TABLE acc_evidence ADD COLUMN note TEXT;
CREATE INDEX acc_variant_lookup ON acc_evidence(tenant_id,job_id,version_id,target,lang,format,created_at);
CREATE TRIGGER acc_evidence_no_update BEFORE UPDATE ON acc_evidence BEGIN SELECT RAISE(ABORT,'ACC evidence immutable'); END;
CREATE TRIGGER acc_evidence_no_delete BEFORE DELETE ON acc_evidence BEGIN SELECT RAISE(ABORT,'ACC evidence immutable'); END;
CREATE TABLE qa_browser_runs(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,version_id TEXT NOT NULL,version_hash TEXT NOT NULL,
 lang TEXT NOT NULL,format TEXT NOT NULL,simulated_at TEXT,checks TEXT NOT NULL,passed INTEGER NOT NULL CHECK(passed IN(0,1)),
 initial_png BLOB,final_png BLOB,actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE INDEX qa_browser_lookup ON qa_browser_runs(tenant_id,version_id,lang,format,created_at);
CREATE TRIGGER qa_browser_no_update BEFORE UPDATE ON qa_browser_runs BEGIN SELECT RAISE(ABORT,'QA run immutable'); END;
CREATE TRIGGER qa_browser_no_delete BEFORE DELETE ON qa_browser_runs BEGIN SELECT RAISE(ABORT,'QA run immutable'); END;
