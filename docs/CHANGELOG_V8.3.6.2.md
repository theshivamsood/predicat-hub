# V8.3.6.2 — workspace provisioning usability

- Fix native browser slug-pattern compatibility: a literal hyphen in a character class requires escaping in the current HTML pattern Unicode-sets mode. Frontend and backend share one validation rule. This is not a password regex.
- Suggest the editable slug from the workspace name, normalize accented Latin letters, display the permitted length and characters, and return a clear duplicate-identifier conflict.
- Display password length rules and Show/Hide; no default password in new identity fields. In demo mode a newly created account must have a password of 12–256 characters (unless explicitly provisioned with the configured OIDC identity). Existing workspace identities retain their credentials; password is optional when reusing one. Inactive/unusable accounts and platform-owner identities cannot be provisioned as workspace members.
- Preserve exact password characters at login rather than trimming edge spaces.
- Provide actionable backend validation and retain atomic tenant, studio organization, membership and grant provisioning. Existing OIDC requirements, authentication, authorization, roles and persisted data remain intact.
- No migration, new dependency or Creative Editor change. Native Node.js 24/SQLite runtime.
