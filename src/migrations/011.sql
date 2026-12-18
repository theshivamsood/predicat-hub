CREATE TABLE workspace_permission_versions(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), version INTEGER NOT NULL,
 matrix TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,version)
);
CREATE TABLE workspace_invitations(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE,
 name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, issuer TEXT, subject TEXT,
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 accepted_by TEXT REFERENCES users(id), accepted_at TEXT, revoked_at TEXT,
 PRIMARY KEY(tenant_id,id)
);
CREATE INDEX workspace_invites_email ON workspace_invitations(tenant_id,email);
CREATE TRIGGER workspace_permission_version_no_update BEFORE UPDATE ON workspace_permission_versions
 BEGIN SELECT RAISE(ABORT,'Permission versions are immutable'); END;
CREATE TRIGGER workspace_permission_version_no_delete BEFORE DELETE ON workspace_permission_versions
 BEGIN SELECT RAISE(ABORT,'Permission versions are immutable'); END;
