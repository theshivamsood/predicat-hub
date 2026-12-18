ALTER TABLE time_entries ADD COLUMN round_id TEXT;
CREATE INDEX time_round ON time_entries(tenant_id,round_id);
CREATE TRIGGER release_immutable BEFORE UPDATE OF tenant_id,id,job_id,version_id,manifest,hash,created_at ON releases BEGIN SELECT RAISE(ABORT,'release immutable'); END;
CREATE TRIGGER release_no_delete BEFORE DELETE ON releases BEGIN SELECT RAISE(ABORT,'release immutable'); END;
CREATE TRIGGER approved_estimate_no_update BEFORE UPDATE ON estimates WHEN old.state IN ('approved','rejected') BEGIN SELECT RAISE(ABORT,'decided estimate immutable'); END;
CREATE TRIGGER decided_estimate_no_delete BEFORE DELETE ON estimates WHEN old.state IN ('approved','rejected') BEGIN SELECT RAISE(ABORT,'decided estimate immutable'); END;
