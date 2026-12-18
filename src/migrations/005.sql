-- A single, editable platform catalog seeds each newly provisioned tenant.
CREATE TABLE platform_creative_defaults(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 languages TEXT NOT NULL CHECK(json_valid(languages)),
 default_languages TEXT NOT NULL CHECK(json_valid(default_languages)),
 version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO platform_creative_defaults VALUES(1,'["EN","FR","NL","DE"]','["EN","FR","NL"]',1);
CREATE TABLE tenant_policy_versions(
 tenant_id TEXT NOT NULL REFERENCES tenants(id),
 version INTEGER NOT NULL CHECK(version>0),
 language_catalog TEXT NOT NULL CHECK(json_valid(language_catalog)),
 default_languages TEXT NOT NULL CHECK(json_valid(default_languages)),
 timezone TEXT NOT NULL,
 revision_rounds INTEGER NOT NULL CHECK(revision_rounds BETWEEN 0 AND 50),
 actor_id TEXT REFERENCES users(id),
 created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,version)
);
-- Legacy jobs keep their exact master, language list, revision allowance and approvals.
-- Their initial snapshot is a migration baseline, not a reconstruction of past configuration.
INSERT INTO tenant_policy_versions SELECT t.id,1,
 (SELECT json_group_array(code) FROM (
   SELECT value AS code FROM json_each(p.languages)
   UNION SELECT l.value FROM jobs j,json_each(j.languages) l WHERE j.tenant_id=t.id
 )),
 p.default_languages,
 coalesce((SELECT b.timezone FROM business_calendars b WHERE b.tenant_id=t.id ORDER BY b.version DESC LIMIT 1),'Europe/Brussels'),
 2,NULL,strftime('%Y-%m-%dT%H:%M:%fZ','now')
 FROM tenants t CROSS JOIN platform_creative_defaults p;
CREATE TRIGGER tenant_policy_seed AFTER INSERT ON tenants
 BEGIN
  INSERT INTO tenant_policy_versions SELECT new.id,1,languages,default_languages,'Europe/Brussels',2,NULL,new.created_at FROM platform_creative_defaults WHERE singleton=1;
 END;
ALTER TABLE jobs ADD COLUMN policy_version INTEGER NOT NULL DEFAULT 1;
CREATE TRIGGER job_policy_insert BEFORE INSERT ON jobs
 WHEN NOT EXISTS(SELECT 1 FROM tenant_policy_versions p WHERE p.tenant_id=new.tenant_id AND p.version=new.policy_version)
 BEGIN SELECT RAISE(ABORT,'invalid job policy snapshot'); END;
CREATE TRIGGER job_policy_immutable BEFORE UPDATE OF policy_version,tenant_id ON jobs
 WHEN new.policy_version!=old.policy_version OR new.tenant_id!=old.tenant_id
 BEGIN SELECT RAISE(ABORT,'job policy snapshot immutable'); END;
CREATE TRIGGER policy_version_no_update BEFORE UPDATE ON tenant_policy_versions BEGIN SELECT RAISE(ABORT,'policy version immutable'); END;
CREATE TRIGGER policy_version_no_delete BEFORE DELETE ON tenant_policy_versions BEGIN SELECT RAISE(ABORT,'policy version immutable'); END;
