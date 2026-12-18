# Production readiness and release gates

**Status: runnable development/pilot baseline. Not production-certified.** This implementation was tested locally; no real client IdP, ad-network contract, payment provider, hosting subscription or independent security/DR/load acceptance was supplied. The V8.3 release gates remain binding where relevant. Do not expose demo mode publicly or put production client assets into it.

## Deployment pattern

Use a single Node.js process on a Linux VM or container host with encrypted, durable **local block storage** for the SQLite database. Do not use a shared SMB/NFS or Azure Files volume for the WAL database. Do not horizontally scale the service against one SQLite file. The optional Dockerfile and Compose setup are templates and were not executed here. An Azure VM with encrypted managed disk, backup and trusted TLS reverse proxy is one possible initial host. A distributed deployment requires a deliberate storage/worker migration.

1. Install Node.js 24, perform `npm ci --omit=dev`; provision a dedicated unprivileged user and writable private data directory.
2. Configure an Entra External ID/OIDC application: exact issuer URL, client ID, secret where applicable, callback `https://<host>/api/v1/auth/oidc/callback`, MFA and conditional access for privileged accounts. Provision real users from verified issuer and subject, not merely email.
3. Copy `.env.example` to `.env` and set your values. For native process use `npm run start:local` or export variables and run `npm start`. Production refuses startup with demo auth or missing HTTPS OIDC config.
4. Initialize a fresh database and the first platform owner using the verified subject:

```bash
NODE_ENV=production DB_PATH=/data/hub.sqlite node scripts/provision-owner.js "Owner Name" owner@example.com "https://<issuer>" "<verified subject>"
```

5. Deploy behind a reverse proxy terminating TLS. Set `PUBLIC_URL` to the exact public origin, `TRUST_PROXY=1` only with one trusted proxy and restrict direct access to the application port. Configure TLS certificate lifecycle, HTTP security headers, host firewall, secrets management and resource limits.
6. Use the owner console to provision tenants and tenant admins. Admins create organizations, clients, campaigns, and real OIDC-linked members. A platform owner does not see tenant job content by default.
7. Set up monitoring: uptime probes, structured request logs, errors, disk space, SQLite integrity/lock rates and backup age; alert on failures.
8. Create backups regularly to a secure location. The backup command uses a consistent SQLite snapshot rather than copying the live WAL database: `DB_PATH=/data/hub.sqlite npm run backup -- /secure-backups/hub-2026-12-16.sqlite`. Encrypt backups, restrict access, transfer off-host, test restore into a separate instance and verify hashes and tenant boundaries. Do not restore over a running database.

## Gates not passed by this delivery

| Gate | What is present | What remains to certify |
|---|---|---|
| R0 foundations | Real relational DB, migration tests, isolation, accounts/grants, license gates, plan snapshots, manual invoices, audit, production OIDC code | Actual Entra tenant/MFA, SSO federation/recovery and custom grant authority (predefined scoped assignments and explicit license changes are now implemented), storage/HA choice, infrastructure and CI in real host, advanced agreement lifecycle, retention/restore isolation, exact NFR load targets |
| R1 production | Direct and three-party full core flow; real HTML/ZIP upload and QA, sandbox preview, distinct approval/lock/release, feedback, time, invoice, calendars and recurring jobs | Real AEM target fixture, browser QA and safe-zone/date simulation compliance, structured custom forms, planned absence/delegation, contract amendments and SLA clocks; versioned language/default/round policy implemented, remaining typed security resolution and forms, all revision modes, emails, Excel exports, rate/billing exact contractual semantics, data rights, assessment of 1,237 detailed criteria and pilot sign-off |
| R2/R3 operations/enterprise | Basic reporting, time and manual billing; versioned catalog/agreements, owner portal | Network-specific formats, third-party Drive/chat/accounting, payment event integration, self-service, custom domain, SCIM, partner portal, support and metered billing complexity |
| R4 creative generation | Existing draft Editor retained; job-level native HTML5 batch engine with explicit localized matrix, exact template revisions or two presets, dated phases/countdowns, client assets, scoped previews, immutable config/hash provenance and QA/review integration | Generic module SDK, drawbreak, approved feeds/fallback, recurring monthly switches, distributed batch workers and retry, static exports, optimizer, contextual/interactive DCO policy and commercial acceptance |

Generation has synchronous bounded memory and batch limits and uses the existing studio entitlement, with no external API access. Production concurrency, preview-worker isolation and large asset optimization must be separately load/security tested.

## Security caveats

- Auth and scoped access are tested with local demo accounts. OIDC path is implemented but not tested against a real provider. MFA is provider policy, not independently verified here. Rate limits are process-local.
- Preview files are served through authenticated routes and sandboxed with restrictive CSP; the HTML structural checks are not equivalent to a malware scan or full independent browser-security test. Disable arbitrary third-party imports and add malware scanning before real client data.
- The upload pipeline has per-file, compressed/expanded limits, quota accounting, proven path/type checks; assess memory/capacity limits under representative concurrent traffic.
- Audit is append-only at DB trigger level, not external tamperproof/WORM logging. No production SIEM or independent pen test was run.
- SQLite DB/backup contain client data. Encryption at rest, key management, backup retention, deletion rights and compliance policy are infrastructure and governance work to complete.
- Public anonymous preview/email verification, privileged delegation, contract-specific read-only grace/export, legal holds and tenant restore are not implemented. Authenticated version-scoped sharing is implemented.
- This is not a legally valid invoice/e-invoicing provider. Monetary output is EUR cents, draft/approval/CSV/external reference; actual accounting remains authoritative. No VAT/tax, proration or statutory invoice numbering.
- All acceptance evidence in the V8.3 pack was draft. The coverage matrix tracks implemented executable behavior versus gaps and never marks all tickets Done.

## Before accepting a production tenant

- [ ] Configure and test real OIDC including MFA, token replay/expiry and revocation.
- [ ] Review authorization per endpoint and independent security test including IDOR, upload, sandbox/CSRF, rate limits and malicious active content.
- [ ] Approve storage/availability strategy and test encrypted backups/restore, RPO/RTO, deployment rollback.
- [ ] Test live AEM/profile fixtures, contract terms, commercial calculations and legal/data retention.
- [ ] Execute representative capacity/latency tests and target browser/accessibility/localization validation.
- [ ] Complete remaining critical V8.3 criteria and pilot acceptance with real stakeholders.

### Review capability (V8.3.3)
Temporary preview time simulation and hash-based matching-variant comparison are now available. The safe-zone margin is an indicative review guide, not a platform-specific compliance test. Runtime QA workers, certified platform packaging rules, isolated preview host, external provider integrations and production load/security testing remain required. Further editor work is deferred by product priority.

### V8.3.4 QA readiness
The Chromium runner is a local development/demo tool, not a production sandbox service. Do not enable it for untrusted production uploads through the application process. Require dedicated isolated, resource-limited worker execution with network policy, incident handling, retention and independent security review. Linux automated tests use an explicitly test-only unsandboxed Chromium fixture; production runner is disabled and the local runner normally requires the browser sandbox. External target policy sources and ACC test systems have not been integrated or certified. Browser QA observes a bounded interval and safe-zone heuristics, not every animation phase or interaction.

### V8.3.5 delivery readiness
Generic target profile rules do not constitute provider compliance. AEM/GAM/Xandr/Adnami/GumGum adapters and verified technical fixtures remain external acceptance gates. On-demand archives use bounded in-memory construction and one active download per process; migrate to scoped durable worker/storage, retry/dead-letter, retention and idempotent export contracts before large-scale production. A dynamic fallback is the exact stored live QA end-frame when expressly configured, not a separately approved creative artifact or claim of visual compliance. Expired/revoked shares stop future authorized downloads but cannot delete copies already downloaded.


### V8.3.6 planning readiness

The weekly/monthly forecast is indicative workload visibility, not automatic booking, resource optimization, contractual SLA scheduling or historical capacity reconstruction. Calendar opening duration is the default availability (configure realistic individual hours, including breaks); holidays are manually configured. One current assigned developer per job is forecast; individual history and logged actuals are preserved across reassignment. A scoped manager's utilization is a partial view. Validate scheduling assumptions with the studio, assess representative workload and concurrency, and agree privacy/availability-data retention before pilot. No sensitive reasons are collected for availability exceptions.

V8.3.6.3 introduces manual secure invitation links and membership-first onboarding. Transactional email delivery, actual target OIDC/Entra invitation acceptance, MFA, federation recovery, arbitrary custom roles and independent grant-authority delegation are not externally certified.

V8.3.7 production profitability is a management indicator (labor cost only). It does not perform financial accounting, overhead allocation, recognition, cash collection, future rate calendars, multi-resource cost planning or tax. Monthly/custom reporting, commercial concessions, forfait pricing, accounting export acceptance and formal financial reconciliation remain outstanding. Historical rate snapshots and invoice snapshots are not modified by the analytics slice. No claim is made for SAAS-16-02 tenant subscription profitability.
