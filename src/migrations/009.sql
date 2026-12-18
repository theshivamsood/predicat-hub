-- Delivery plans pin exact approved source artifacts and optional live QA fallback bytes.
CREATE TABLE release_packages(
 tenant_id TEXT NOT NULL, release_id TEXT NOT NULL, target TEXT NOT NULL,
 profile_version INTEGER NOT NULL, manifest TEXT NOT NULL, manifest_hash TEXT NOT NULL,
 PRIMARY KEY(tenant_id,release_id,target),
 FOREIGN KEY(tenant_id,release_id) REFERENCES releases(tenant_id,id)
);
CREATE TRIGGER release_package_no_update BEFORE UPDATE ON release_packages BEGIN SELECT RAISE(ABORT,'release package immutable'); END;
CREATE TRIGGER release_package_no_delete BEFORE DELETE ON release_packages BEGIN SELECT RAISE(ABORT,'release package immutable'); END;
CREATE TABLE release_exports(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,release_id TEXT NOT NULL,target TEXT NOT NULL,attempt INTEGER NOT NULL,
 filename TEXT NOT NULL,sha256 TEXT NOT NULL,size INTEGER NOT NULL,actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,release_id,target,attempt),
 FOREIGN KEY(tenant_id,release_id) REFERENCES releases(tenant_id,id)
);
CREATE TRIGGER release_export_no_update BEFORE UPDATE ON release_exports BEGIN SELECT RAISE(ABORT,'release export immutable'); END;
CREATE TRIGGER release_export_no_delete BEFORE DELETE ON release_exports BEGIN SELECT RAISE(ABORT,'release export immutable'); END;
-- Historical release delivery timestamp may be set once and never rewritten.
CREATE TRIGGER release_delivery_once BEFORE UPDATE OF delivered_at ON releases WHEN OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS NOT OLD.delivered_at
 BEGIN SELECT RAISE(ABORT,'release delivery immutable'); END;
