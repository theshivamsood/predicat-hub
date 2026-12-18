CREATE TABLE tenants(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','terminated')),
 reason TEXT, plan TEXT NOT NULL DEFAULT 'Standard', studio_enabled INTEGER NOT NULL DEFAULT 0,
 job_limit INTEGER NOT NULL DEFAULT 1000 CHECK(job_limit>0), storage_limit INTEGER NOT NULL DEFAULT 1073741824,
 basic_price INTEGER NOT NULL DEFAULT 4900, pro_price INTEGER NOT NULL DEFAULT 9900, base_price INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE users(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 password_hash TEXT, issuer TEXT, subject TEXT, owner INTEGER NOT NULL DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, UNIQUE(issuer,subject)
);
CREATE TABLE sessions(
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL,
 created_at TEXT NOT NULL, expires_at TEXT NOT NULL, auth_method TEXT NOT NULL
);
CREATE TABLE oidc_attempts(state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE organizations(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('studio','ordering','customer')),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,name)
);
CREATE TABLE tenant_users(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), user_id TEXT NOT NULL REFERENCES users(id),
 license TEXT NOT NULL CHECK(license IN ('Free','Basic','Pro')), active INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(tenant_id,user_id)
);
CREATE TABLE clients(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL,
 ordering_org TEXT NOT NULL, end_org TEXT, created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,name),
 FOREIGN KEY(tenant_id,ordering_org) REFERENCES organizations(tenant_id,id),
 FOREIGN KEY(tenant_id,end_org) REFERENCES organizations(tenant_id,id)
);
CREATE TABLE grants(
 tenant_id TEXT NOT NULL, id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL,
 org_id TEXT NOT NULL, client_id TEXT, valid_until TEXT,
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,user_id) REFERENCES tenant_users(tenant_id,user_id),
 FOREIGN KEY(tenant_id,org_id) REFERENCES organizations(tenant_id,id),
 FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id)
);
CREATE INDEX grants_user ON grants(tenant_id,user_id);
CREATE TABLE products(tenant_id TEXT NOT NULL,id TEXT NOT NULL,client_id TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,client_id,name),UNIQUE(tenant_id,id,client_id),FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id));
CREATE TABLE campaigns(tenant_id TEXT NOT NULL,id TEXT NOT NULL,client_id TEXT NOT NULL,product_id TEXT,name TEXT NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,id,client_id),FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id),FOREIGN KEY(tenant_id,product_id,client_id) REFERENCES products(tenant_id,id,client_id));
CREATE TABLE jobs(
 tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, reference TEXT NOT NULL,
 client_id TEXT NOT NULL, campaign_id TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL, brief TEXT NOT NULL,
 figma TEXT, po TEXT, deadline TEXT, preview_deadline TEXT, acc_deadline TEXT, go_live TEXT,
 workflow TEXT NOT NULL CHECK(workflow IN('Direct','ThreeParty')), languages TEXT NOT NULL, master_lang TEXT NOT NULL, formats TEXT NOT NULL,
 revision_limit INTEGER NOT NULL DEFAULT 2, supplement_required INTEGER NOT NULL DEFAULT 1, rounds_used INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'Brief' CHECK(status IN ('Brief','InProgress','Preview','CustomerApproval','EndClientApproval','AccTest','FinalApproval','Locked','Delivered','Closed','Cancelled')),
 created_by TEXT NOT NULL REFERENCES users(id), pm_id TEXT, developer_id TEXT,
 estimate_id TEXT, master_id TEXT, approved_master_id TEXT, candidate_id TEXT, locked_id TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,reference),
 FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id),
 FOREIGN KEY(tenant_id,campaign_id,client_id) REFERENCES campaigns(tenant_id,id,client_id),
 FOREIGN KEY(tenant_id,pm_id) REFERENCES tenant_users(tenant_id,user_id),
 FOREIGN KEY(tenant_id,developer_id) REFERENCES tenant_users(tenant_id,user_id)
);
CREATE INDEX jobs_filter ON jobs(tenant_id,status,deadline,client_id);
CREATE TABLE counters(tenant_id TEXT NOT NULL REFERENCES tenants(id),year INTEGER NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(tenant_id,year));
CREATE TABLE estimates(
 tenant_id TEXT NOT NULL, id TEXT NOT NULL, job_id TEXT NOT NULL, revision INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('estimate','supplement')), state TEXT NOT NULL CHECK(state IN ('draft','submitted','approved','rejected')),
 lines TEXT NOT NULL, total_cents INTEGER NOT NULL, minutes INTEGER NOT NULL, prepared_by TEXT NOT NULL REFERENCES users(id),
 decided_by TEXT, decision_reason TEXT, created_at TEXT NOT NULL, decided_at TEXT,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,job_id,revision), FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE TABLE creative_versions(
 tenant_id TEXT NOT NULL, id TEXT NOT NULL, job_id TEXT NOT NULL, number INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('master','candidate')), master_id TEXT,
 manifest TEXT NOT NULL, hash TEXT NOT NULL, qa TEXT NOT NULL, passed INTEGER NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,job_id,number),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id), FOREIGN KEY(tenant_id,master_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE artifacts(
 tenant_id TEXT NOT NULL, id TEXT NOT NULL, version_id TEXT NOT NULL, lang TEXT NOT NULL, format TEXT NOT NULL,
 filename TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,version_id,lang,format,filename),
 FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE shares(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL, job_id TEXT NOT NULL, version_id TEXT NOT NULL,
 audience TEXT NOT NULL CHECK(audience IN ('ordering','customer')), expires_at TEXT NOT NULL, revoked_at TEXT,
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id), FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE approvals(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,version_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('agency','master','acc')),
 actor_id TEXT NOT NULL REFERENCES users(id), hash TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,version_id,kind),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id), FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE comments(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,version_id TEXT NOT NULL, author_id TEXT NOT NULL REFERENCES users(id), author_role TEXT NOT NULL,
 lang TEXT NOT NULL,format TEXT NOT NULL, body TEXT NOT NULL,x REAL,y REAL,
 audience TEXT NOT NULL CHECK(audience IN('studio','ordering','all')),
 moderation TEXT NOT NULL CHECK(moderation IN('pending','accepted','rejected','not_required')),
 state TEXT NOT NULL CHECK(state IN('open','dispatched','resolved')),classification TEXT,round_id TEXT,
 created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE rounds(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,number INTEGER NOT NULL,classification TEXT NOT NULL,consumes INTEGER NOT NULL,
 supplement_id TEXT,created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,job_id,number),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE TABLE acc_evidence(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,version_id TEXT NOT NULL,target TEXT NOT NULL,url TEXT NOT NULL,
 result TEXT NOT NULL CHECK(result IN('pass','fail')),actor_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE releases(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,version_id TEXT NOT NULL,manifest TEXT NOT NULL,hash TEXT NOT NULL,
 created_at TEXT NOT NULL,delivered_at TEXT,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,version_id),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,version_id) REFERENCES creative_versions(tenant_id,id)
);
CREATE TABLE time_entries(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,job_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),date TEXT NOT NULL,minutes INTEGER NOT NULL CHECK(minutes>0),
 rate_cents INTEGER NOT NULL CHECK(rate_cents>=0),cost_cents INTEGER NOT NULL CHECK(cost_cents>=0),description TEXT NOT NULL,billable INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
CREATE TABLE rate_cards(tenant_id TEXT NOT NULL,id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),effective_on TEXT NOT NULL,rate_cents INTEGER NOT NULL,cost_cents INTEGER NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,user_id,effective_on),FOREIGN KEY(tenant_id,user_id) REFERENCES tenant_users(tenant_id,user_id));
CREATE TABLE production_invoices(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,client_id TEXT NOT NULL,period TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('draft','approved','closed')),
 lines TEXT NOT NULL,total_cents INTEGER NOT NULL,external_reference TEXT,created_by TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,client_id,period),FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id)
);
CREATE TABLE invoice_entries(tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,entry_id TEXT NOT NULL,PRIMARY KEY(tenant_id,entry_id),FOREIGN KEY(tenant_id,invoice_id) REFERENCES production_invoices(tenant_id,id),FOREIGN KEY(tenant_id,entry_id) REFERENCES time_entries(tenant_id,id));
CREATE TABLE audit(
 id INTEGER PRIMARY KEY AUTOINCREMENT,tenant_id TEXT,actor_id TEXT,action TEXT NOT NULL,resource_type TEXT NOT NULL,resource_id TEXT NOT NULL,
 details TEXT NOT NULL,created_at TEXT NOT NULL
);
CREATE INDEX audit_scope ON audit(tenant_id,resource_type,resource_id,id);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'audit immutable'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'audit immutable'); END;
CREATE TABLE notifications(tenant_id TEXT NOT NULL,id TEXT NOT NULL,user_id TEXT NOT NULL,job_id TEXT NOT NULL,message TEXT NOT NULL,read_at TEXT,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id),FOREIGN KEY(tenant_id,user_id) REFERENCES tenant_users(tenant_id,user_id));
CREATE TABLE brand_assets(tenant_id TEXT NOT NULL,id TEXT NOT NULL,client_id TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL,hash TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id));
CREATE TABLE templates(tenant_id TEXT NOT NULL,id TEXT NOT NULL,client_id TEXT NOT NULL,name TEXT NOT NULL,config TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,client_id) REFERENCES clients(tenant_id,id));
CREATE TABLE usage_events(tenant_id TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,quantity INTEGER NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id) REFERENCES tenants(id));
CREATE TABLE saas_invoices(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id),period TEXT NOT NULL,lines TEXT NOT NULL,total_cents INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('draft','approved','paid')),payment_reference TEXT,created_at TEXT NOT NULL,UNIQUE(tenant_id,period));
CREATE TABLE plan_versions(id TEXT PRIMARY KEY,name TEXT NOT NULL,version INTEGER NOT NULL,base_price INTEGER NOT NULL,basic_price INTEGER NOT NULL,pro_price INTEGER NOT NULL,job_limit INTEGER NOT NULL,storage_limit INTEGER NOT NULL,studio_enabled INTEGER NOT NULL,created_at TEXT NOT NULL,UNIQUE(name,version));
CREATE TABLE agreements(tenant_id TEXT NOT NULL,id TEXT NOT NULL,plan_id TEXT NOT NULL REFERENCES plan_versions(id),effective_on TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id) REFERENCES tenants(id));
CREATE TABLE preferences(tenant_id TEXT NOT NULL,user_id TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(tenant_id,user_id),FOREIGN KEY(tenant_id,user_id) REFERENCES tenant_users(tenant_id,user_id));
CREATE TRIGGER immutable_versions_update BEFORE UPDATE ON creative_versions BEGIN SELECT RAISE(ABORT,'version immutable'); END;
CREATE TRIGGER immutable_versions_delete BEFORE DELETE ON creative_versions BEGIN SELECT RAISE(ABORT,'version immutable'); END;
CREATE TRIGGER immutable_artifacts_update BEFORE UPDATE ON artifacts BEGIN SELECT RAISE(ABORT,'artifact immutable'); END;
CREATE TRIGGER immutable_artifacts_delete BEFORE DELETE ON artifacts BEGIN SELECT RAISE(ABORT,'artifact immutable'); END;
CREATE TRIGGER immutable_approvals_update BEFORE UPDATE ON approvals BEGIN SELECT RAISE(ABORT,'approval immutable'); END;
CREATE TRIGGER immutable_approvals_delete BEFORE DELETE ON approvals BEGIN SELECT RAISE(ABORT,'approval immutable'); END;
