# Predicat Hub — Node.js implementation (V8.3.8 — Automated creative generation)

A real multi-tenant web application for creative production, from a brief to a locked release, with owner administration. Automated generation is the current priority; further creative editor development is deferred.

This is a **tested implementation baseline**, not a certification of all V8.3 acceptance criteria. The supplied V8.3 workbook contains 219 tickets and declares them specification-refinement work. The exact coverage of every ticket is in [backlog-traceability.csv](docs/backlog-traceability.csv). The [implementation-aligned workbook](docs/PREDICAT_HUB_Backlog_V8.3.8.xlsx) preserves the historical specification and adds the current technical baseline, ticket coverage and revised roadmap. See [backlog alignment](docs/BACKLOG_ALIGNMENT.md). Read [production readiness](docs/PRODUCTION_READINESS.md) before deploying.

**New in V8.3.8:** Job → Generate creatives after estimation approval, assignment and start. Configure a preset or exact existing Studio revisions, localized text and brand assets; preview by format and date, then generate a master or localized candidate. The same QA and review gates apply. Requires Pro and Studio entitlement; no Editor work required. See [generation changelog](docs/CHANGELOG_V8.3.8.md).

## Start locally (Windows, macOS, Linux)

Install Node.js **24 LTS or later within the 24.x line**, then from the extracted `predicat-hub` directory:

```bash
npm ci
npm run demo
npm start
```

Open **http://localhost:8080**. No Docker, cloud account, separate database server or secrets are needed for the demo. SQLite migrations run automatically; the persisted demo database is created at `data/hub.sqlite`. Running the demo initializer twice does not overwrite existing data. To start fresh, stop the server and move/delete the demo database and its WAL files (only if you intentionally want to reset the demo).

### Upgrade an existing local V8.3 installation (Windows, no Docker)

Stop the running server first. Keep a backup of your entire existing project directory, especially `data/hub.sqlite` and any accompanying WAL/SHM files (or run `npm run backup -- C:\path\hub-backup.sqlite` before stopping). Extract the release to a fresh directory, copy the existing **stopped** data directory or restore a consistent backup to its data directory, then run in PowerShell:

```powershell
npm ci
$env:NODE_ENV = "development"
$env:HUB_DEMO = "1"
$env:HOST = "127.0.0.1"
$env:PORT = "8090"
$env:PUBLIC_URL = "http://127.0.0.1:8090"
npm start
```

Open http://127.0.0.1:8090. The ordered migration runs on startup. For a fresh install, run `npm run demo` before `npm start`; preserve existing DB rather than replacing it with demo data.

**Also available from V8.3.1:** Workspace settings → Production policy (catalog, defaults, included rounds, immutable history), Access (license and scoped assignments; split from Team in V8.3.6.3), and Platform administration → Default creative language catalog. Create job reads current policy defaults and requires an explicit master. Existing jobs keep their saved values.

**New in V8.3.2:** Personal and team account dashboards, temporary planned absence, permanent job handover, immutable assignment history, pipeline filters and CSV/XLSX export, unread version/feedback indicators and in-app deadline alerts. See [PDF priority matrix](docs/PO_PRIORITY_MATRIX.md) and [changelog](docs/CHANGELOG_V8.3.2.md).

**New in V8.3.3:** Creative preview comparison (wipe slider and hash-based file differences), timezone-aware date/time simulation, pinned review feedback with replayable simulated date context, feedback filters and per-format safe-zone guides. See [V8.3.3 changelog](docs/CHANGELOG_V8.3.3.md). The editor is not expanded in this release.

**New in V8.3.4:** Workspace settings → QA profiles: configure expanded package limits, click identifiers, fallback checks, safe-zone margins and mandatory browser QA by target. New jobs save exact profile versions. Each upload receives automatic static QA; local browser QA can be run for each variant, with initial/final screenshot evidence and optional simulated UTC time. ACC now requires a recorded pass for every selected target × language × format. See [V8.3.4 changelog](docs/CHANGELOG_V8.3.4.md).

For full browser QA on Windows, the application searches standard installed Chrome/Edge locations. If necessary, set the path to an already installed, approved browser in the same PowerShell window before starting:

```powershell
$env:QA_BROWSER_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm start
```

On other operating systems, explicitly configure the path to an installed supported Chromium-based browser. No browser download is required for static QA. If a target requires browser QA and no supported browser is available, the workflow blocks rather than inventing a pass. The local browser runner is disabled in production pending a dedicated hardened worker. The HUB baseline is an internal default, not an external platform certification.

**New in V8.3.5:** Demo sign-in roles are grouped by business actor; public display names are clearer without changing stored role IDs, grants, licences, email addresses or workflow permissions. On loopback-only demo use (no trusted reverse proxy), routine authentication requests get 2,000/15 min and general requests 3,000/min; failed login attempts retain 10/15 min. Non-demo/production limits remain 100 authentication requests/15 min and 600 API requests/min. HTTP 429 responses now include a retry duration; restart the native server to clear in-memory counters without resetting data.

Workspace settings → QA & delivery target profiles: configure the ZIP/folder layout, safe variant naming pattern, fallback requirement/generation and size; choose matching target profiles when creating a job. New profile versions affect only new jobs. The final candidate must pass QA, ACC and delivery readiness before final approval. Review the ACC & delivery tab: each approved release has one downloadable ZIP per target plus an all-target bundle and immutable export history. Fallbacks can use existing valid PNG/JPEG/GIF files, a static PNG/JPEG/GIF entry, or an explicitly configured successful live QA end-frame PNG from the exact candidate. The generated option fails closed if no valid evidence is available. See [V8.3.5 changelog](docs/CHANGELOG_V8.3.5.md).

For an existing demo database, migrations upgrade it automatically (009 adds immutable delivery plans and download history); no reset is required. Previously locked releases keep the original ZIP layout. Existing jobs may retain their original job-level ACC gate until individual evidence is recorded. The additional demo account is seeded only on fresh initialization. To retain your existing data, use the tenant administrator to invite a colleague, then assign an eligible OrderingCustomer grant after joining.

**New in V8.3.6:** Every job shows its current workflow stage, next action, responsible actor and contextual continuation button. After estimate approval and assignment, the **Production Manager** opens the job and clicks **Continue: Start production**. The assigned Creative Developer can then open **Creative preview → Select creative files**, or drop a file on the required language/format slot. Uploads create versioned creatives; the existing QA, publication, customer sharing and approval rules remain mandatory.

**Production Manager → Production planning:** weekly/monthly forecast, individual availability, workspace calendar/holidays, approved hours versus actual time, unallocated work, missing deadlines/assignments and overload warnings. Set optional start/finish and total planning hours with a reason; the override is not a commercial estimate change. Forecast remaining effort is the override (or approved estimate plus approved supplements) minus all logged job time, floored at zero. Remaining work is proportionally distributed over the assigned developer's eligible dates from today/planned start through planned finish/delivery deadline, up to 366 days. Capacity is indicative, not a reservation or optimizer; work with no eligible window remains unallocated. Full workspace managers configure availability; scoped managers see only their authorized client demand (which may understate total developer workload). Migration 010 adds append-only planning histories without changing existing jobs. See [V8.3.6 changelog](docs/CHANGELOG_V8.3.6.md).

**New in V8.3.6.1 (routing patch):** The address bar now follows the current workspace and page. Use **Copy link** in the top bar, or copy the browser address. Back/Forward and reload restore the dashboard view (including calendar month), job tab, selected creative version/variant, feedback version/pair/status, planning week/month/date, timesheet month and saved Studio template. A recipient must sign in and have the same authorized workspace/job/version access; the URL itself grants no access. The existing sign-in flow returns to the requested page. When running on localhost, colleagues must access the same reachable deployment; copying a localhost address does not expose your PC. No database changes, migrations or new dependencies. Transient input state, dashboard search/filters (personal preferences), simulations/comparisons and unsaved editor changes are not serialized into the URL.

Example shapes (replace IDs with the actual address bar values):

- `/workspaces/{workspaceId}/overview/board`
- `/workspaces/{workspaceId}/jobs/{jobId}/preview?version={versionId}&pair=EN%7C300x250`
- `/workspaces/{workspaceId}/planning/month?date=2026-12-17`
- `/owner`

Deploy the Node server at the origin root (as before). It serves the HTML shell on recognized app routes; API, health and static resource responses are unchanged. If using a reverse proxy, forward these application requests as well as assets/API to the Node server (do not redirect paths to root). See [V8.3.6.1 changelog](docs/CHANGELOG_V8.3.6.1.md).

**New in V8.3.6.2:** The SaaS Administrator's **+ Provision tenant** form suggests an editable workspace identifier (slug) from the display name. Example: `Springbok Agency` → `springbok-agency`. The unique slug must be 2–40 lowercase ASCII letters, numbers or hyphens, beginning with a letter/number. Clear help is visible and validation matches the current browser and backend. For a new local demo account choose a unique login email and a 12–256 character password; no uppercase, digit or symbol requirement. Show/Hide is available. If reusing an existing active workspace identity, leave the password blank — existing credentials are not reset. Use a separate workspace user, not the platform-owner account. After creation sign out as owner and sign in with the workspace administrator email/password. Wrong or duplicate slug, missing password, inactive identity, platform-owner reuse and identity conflicts now return meaningful errors; failed provisioning rolls back all inserts. Passwords are checked exactly, including intentional edge spaces. OIDC provisioning continues to use the exact configured issuer and subject. See [V8.3.6.2 changelog](docs/CHANGELOG_V8.3.6.2.md). No schema changes or database reset.

### Business management and member onboarding (V8.3.6.3)

Sign in as the Workspace Administrator. **Team**, **Invitations**, **Access**, and **Permission matrix** are now separate pages. Use **Invitations → Invite member**, enter the recipient's name/email, and copy the generated seven-day single-use link. In local demo mode, the invitee sets their own 12–256 character password or signs in with an existing account. They join as Free with no role. From **Access**, upgrade the license if needed and assign a role, organization and optional client. Roles can be edited or revoked; membership can be deactivated in Team. No automated email service is configured. A localhost invitation works only where the server is reachable. In OIDC mode, the configured exact issuer/subject is required for a new identity, and the user authenticates through the provider.

**Permission matrix** saves independent, audited, versioned workspace capability settings; compatible cells are editable, incompatible cells are disabled. The default Workspace Administrator no longer creates products/campaigns; enable its compatible cells if desired, or assign a Production Manager. Existing role assignments are retained; permission changes are live for new requests. Neither the matrix nor a paid license bypasses scope, approval, QA or licensing constraints.

**Business management** in the sidebar: Organizations, Clients, Products and Campaigns. Production Managers and scoped ordering accounts manage the records appropriate to their roles. Edit names and unreferenced relationships; delete unused records with confirmation. Referenced items cannot be deleted or moved. Use SaaS admin **Edit** to correct workspace name/slug. Workspace deletion is not supported; use lifecycle controls.

Existing databases automatically receive migration 011. Do not reset SQLite. See [V8.3.6.3 changelog](docs/CHANGELOG_V8.3.6.3.md).

### Demo accounts

All demo users have the local-only password **PredicatDemo!2026**.

| Email | Role |
|---|---|
| pm@demo.test | Production Manager / Pro |
| dev@demo.test | Creative Developer / Basic |
| agency@demo.test | Agency Account Manager / Direct Client / Free |
| agency2@demo.test | Account Manager — Colleague (demo only) / Free (fresh demo) |
| review@demo.test | Advertiser / End Client / Free |
| admin@demo.test | Workspace Administrator / Basic |
| owner@demo.test | SaaS Administrator, no tenant content membership |
| other@demo.test | Second Studio (demo only) |

The sign-in screen also has demo-role shortcuts. The second tenant intentionally has a private job so isolation is easy to demonstrate.

## Exercise the three-party workflow

1. Sign in as studio manager. Open an existing Brief, prepare an estimate, submit it, and assign the developer (demo jobs have assignments already).
2. Sign in as ordering customer. Open the Brief and approve the submitted estimate.
3. As Production Manager, open the job and click Continue: Start production. Then, as Creative Developer (or manager), open Creative preview and use Select creative files or drop a file on each required master format. A creative with passing QA can be published and shared with the ordering customer.
4. Sign in as ordering customer, review the exact version, and explicitly share it with the end customer.
5. Sign in as end reviewer. Comment or approve the master. An end-customer comment must be accepted and dispatched by the ordering customer before studio correction; rejected feedback stays historical.
6. Studio uploads the localized candidate. The approved master files are copied unchanged. Record passing ACC test evidence for each target, language and format; run any required browser checks. Submit the full candidate.
7. End reviewer approves final ACC. The approval, hash verification and lock are one SQL transaction.
8. Manager downloads an individual target ZIP or all-target bundle, delivers, and closes the job. Account manager downloads after delivery and can explicitly share or revoke access for the end client.

A Direct job has a separate estimate, master and ACC decision without artificial agency-to-end-client gates.

For a quick valid HTML fixture, use `test/fixtures/master-300x250.html`. Each required language/format needs its own matching creative package. Static dimensions are checked; HTML requires a matching ad.size and configured click identifier except CSS jobs. Target profiles also check expanded package size and optional fallback. This is baseline QA, not ad-network compliance.

## Run verification

```bash
npm run check
npm test
npm run test:browser
npm audit --omit=dev
```

The HTTP integration suite launches the actual app against a temporary real SQLite database. The browser test launches Chromium headlessly using the bundled Linux test binary; set `CHROMIUM_PATH` to an installed executable for another OS. Browser tests are dev-only. To capture screenshots, set `SCREENSHOT_DIR` before running the browser test. No production database is used.

## Technology decisions

- **Node 24, Express 5, Zod, HTML/CSS/ES modules.** No frontend build chain required; HTTP and static interface are served together. Vanilla JavaScript avoids a second framework and accelerates a greenfield implementation.
- **SQLite relational persistence (WAL, transactions, migrations, foreign keys).** Selected instead of .NET/EF/Azure SQL to guarantee a native, reproducible run with no database service. Real persisted data and binary creative artifacts are hashed and protected in SQL. This is a conservative single-instance design, not horizontal cloud scale.
- **Vertical slices** by business capability; features own their queries, commands, validations and guards. There is no generic repository, Unit of Work wrapper, mediator pipeline, artificial service layer or microservice overhead.
- OIDC authorization-code + PKCE, issuer/subject identity mapping and secure sessions are implemented. Production requires HTTPS and an actual configured OIDC provider. Demo passwords are unavailable in production mode. Privileged MFA must be enforced at the configured IdP.

See [architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [verification](docs/VERIFICATION.md) and [production readiness](docs/PRODUCTION_READINESS.md).

## Project map

```
src/
  app.js, server.js   Composition, middleware, startup
  db.js              SQL connection, migrations, atomic transactions
  shared.js          Small cross-cutting primitives
  migrations/        Ordered relational schema
  features/
    auth.js          Sessions and authorization
    workspaces.js    Tenant, member, organization and owner billing
    jobs.js          Brief, dashboard and domain transitions
    estimates.js     Versioned estimate approval
    creative.js      Upload, QA, preview, ACC and ZIP
    qa-policy.js     Versioned target profiles, runtime/ACC gates
    qa-static.js     Automatic structural package checks
    qa-runtime.js    Optional local browser evidence
    delivery.js      Frozen target plans, fallbacks and verified exports
    feedback.js      Visibility, moderation, correction rounds
    operations.js    Rates, time, reports and invoice drafts
    studio.js        Assets, template editor persistence, draft exports
    scheduling.js    Business calendars and recurring occurrences
public/              Browser application
test/                Real HTTP integration tests, HTML fixture
scripts/             Demo, owner provisioning, backup and browser smoke
docs/                Architecture, coverage, verification, release gates
```

## Production mode

This release does **not** put a demo account or known password in the production database. Do not copy the demo DB to production. Follow the production checklist for configuring an identity provider, provisioning the owner, TLS, backups and pilot verification. The supplied Dockerfile and Compose file are optional single-node deployment templates; native Node also runs. No cloud environment was deployed from this conversation.

### Production profitability (V8.3.7)

Sign in as **Production Manager** and choose **Profitability** in the sidebar. Group by job, client or campaign; filter by client/campaign/status, open a job, and download CSV or Excel. Configure actual labor and future hourly cost under Reports & billing → Rate cards (requires full workspace finance scope). Time logging and approved estimates populate the report automatically; override forecast hours in Production planning. Values are lifetime amounts, not monthly accounting balances. A missing assigned developer/rate or unapproved commercial scope makes the forecast unavailable, rather than assuming zero cost. No new migration or database reset. See [V8.3.7 changelog](docs/CHANGELOG_V8.3.7.md).

### Automated creative generation (V8.3.8)

1. Sign in as Production Manager (Pro) or an assigned Developer with Pro and the required workspace permissions and Studio module enabled.
2. Upload client brand images in the Brand kit. Create an HTML5 job with the desired formats, languages and master language; approve the estimate, assign the developer and start production.
3. Open the job → Generate creatives. Choose Offer, Image-led or saved Studio revisions for the required formats. Enter explicit localized headlines, CTA, copy and optional logo/hero images. Add date-phase overrides or countdown if needed; enter UTC times. Reuse an earlier configuration if appropriate.
4. Preview on each format and optionally simulate a date. Click Generate master. Run the normal QA/review gates. Once master approval is recorded, generate the remaining language/format matrix as a candidate; the approved master is preserved byte for byte. Continue candidate QA, ACC, approvals and locked delivery.

Generation is deterministic native HTML5, not a translation/image-AI service. It does not produce standalone PNGs or fetch external feeds. Long batches, dedicated monthly recurrence and additional modules remain future work. The previous Editor is unchanged.
