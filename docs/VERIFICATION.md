# Verification — V8.3.1 — 16 December 2026

Executed in the selected Linux workspace, Node **24.24.0**. These are actual runs, not inferred acceptance results.

| Check | Result |
|---|---|
| `npm run check` | PASS — 25 JavaScript files checked for syntax |
| `npm test` | PASS — 10 integration scenarios, 0 failures, real migrated temporary SQLite and actual HTTP network calls |
| `npm run test:browser` | PASS — real Chromium/Playwright smoke |
| `npm audit --omit=dev --audit-level=high` | 0 known vulnerabilities reported by npm for original V8.3; no dependency changes in V8.3.1 (audit not rerun) |
| Production demo startup guard | PASS — production refused demo/missing HTTPS OIDC config |
| Consistent local backup | PASS — snapshot opened read-only; integrity_check ok, 2 expected tenants, foreign_key_check empty |
| Release archival | PASS — ZIP header and checksum-verified locked release downloaded, later reopen preserved old release |

## Integration scenarios

1. Authentication, CSRF, tenant isolation, platform-owner separation, private second tenant and scoped list/dashboard.
2. Three-party production: no upload before estimate; explicit estimate decision; stale ETag; unshared/foreign reviewer denied; upload passing QA; exact agency approval and share; pending feedback not actionable to studio; moderation / dispatch / revision accounting; corrected master reapproval; localized candidate; reject final submission without ACC; automatic final approval/lock; immutable version trigger; approved-only ZIP; separate delivered-release sharing; time and capped invoice snapshot; reopen; tenant suspension immediately revokes new preview and download.
3. Direct workflow: failed structural QA blocks publish, no agency-to-end-customer gate, single master language creates complete candidate, distinct final ACC locks.
4. Separation of duties with combined roles; Free user cannot start production or access Pro Studio.
5. Owner plan/version agreement, assigned paid seats excluding Free, manual SaaS invoice; template draft generation ZIP; membership revocation/reactivation.
6. External resource QA rejection, unsafe ZIP file-type rejection, migration count, immutable audit.
7. Versioned calendar holiday/business-day calculation, recurring independent occurrence, idempotent retry.

Tests use synthetic demo fixtures deliberately distinct from real customer data. Test suite uses no actual Entra or cloud resources.

8. Tenant production policy catalog and canonical regional languages; authorized change history; invalid fields; stale policy checks; explicit master; immutable saved job snapshot; current defaults; real localized creative upload with PT-BR.
9. Platform owner catalog seeding new tenant without modifying an existing tenant.
10. Explicit member license change and scoped role assignment/revocation; incompatibility, duplicate, self/cross-tenant rejection; tenant preference merge.

**Upgrade test:** Created a real SQLite demo database using the previously delivered V8.3 ZIP with migrations 001–004, then opened it with V8.3.1. Migration 005 applied; 6 jobs kept the same identity, languages, master, rounds, state and version, both tenants received policy v1, and SQLite integrity/foreign-key checks passed. This is a demo fixture upgrade, not a production data migration exercise.

## Browser verification

Headless Chromium executable provided by the test dependency after the system browser wrapper proved nonfunctional. Logged expected 401 responses for unauthenticated initial session checks; the browser smoke finished with no uncaught page errors.

Verified demo role sign-in, Home KPI, List, Board, Calendar, estimate create/submit and approval, start production, real HTML file upload and passing QA, sandboxed iframe with inline creative JavaScript execution, Creative Studio canvas and undo/live preview, timesheet/reporting navigation, workspace admin, new policy version editing, member license change, scoped grant assignment/revocation, create job with current ES/PT-BR defaults and explicitly selected ES master, platform catalog update, and isolated second workspace. Screenshot evidence is under `docs/screenshots/`.

## Known unverified scope

- Actual identity provider login/MFA, real AEM packaging, cloud deployment, client firewalls, independent penetration testing, performance/capacity, browser QA beyond structural checks, RPO/RTO/DR in target infrastructure, WCAG/localization audit, legal/commercial acceptance, third-party services and real client pilot have **not** been certified.
- The V8.3 backlog includes 219 tickets and 1,237 detailed acceptance criteria. These ten scenarios are integration workflows, not exhaustive tests of all acceptance criteria. See coverage matrix for remaining gaps.
- The Docker/Compose and GitHub workflow files are templates; Docker and remote CI were not executed here.
- The local snapshot health check validates a generated fixture copy, not a production restore exercise or contractual RTO/RPO.

## Backlog coverage (not completion)

| Status | Tickets | Meaning |
|---|---:|---|
| CORE_IMPLEMENTED | 62 | Central executable behavior present; original ticket criteria are not all certified. |
| PARTIAL | 87 | Some functionality present; substantial criteria remain. |
| NOT_IMPLEMENTED | 63 | No qualifying implementation or required primary capability absent. |
| EXTERNAL_VALIDATION_REQUIRED | 7 | Requires real external fixtures/provider/operator/independent evidence. |
| Total | 219 | All original IDs accounted for, no ticket marked Done. |

## Clean archive check

Original V8.3 clean archive check passed: fresh install, demo initialization, readiness and authentication. V8.3.1 package verification is recorded below.

V8.3.1 ZIP integrity check passed. A standalone offline `npm ci --omit=dev` could not run because the npm cache lacked a registry tarball in this restricted environment. The dependency lock is byte-equivalent as parsed JSON to V8.3 except package version metadata, and no new dependencies were introduced. The extracted ZIP was started with the existing installed locked dependencies in a fresh temporary directory/SQLite database. Readiness, frontend HTTP 200, demo login, policy v1 and the five scoped dashboard jobs all passed. Native Windows execution was not independently run in this Linux environment.

## V8.3.2 verification
- `npm run check`: passed.
- `npm test`: 13/13 integration tests passed including read-only peer permissions, handover/immutable history, scoped substitute authority and revocation, redirection, version unread/read state, idempotent deadline alerts, period filters and CSV/XLSX scoped content.
- `npm run test:browser`: passed sign-in, list/board/calendar, estimate, preview/editor, timesheet, reports, policy/grant editing, planned absence, substitute dashboard, XLSX download and tenant isolation. Intermittent expected 401 console messages during authentication transitions; no page exceptions.
- V8.3.1 → V8.3.2 upgrade: verified previous demo database preserved jobs, approvals, releases, and users; migration 006 backfilled initial assignment history; SQLite integrity and foreign key checks passed.
- Verification ran in Linux with Node 24, not on the user's corporate Windows station. Dependency tree was already installed; no clean offline installation claimed.
- Native server smoke: bound explicitly to loopback, initialized fresh SQLite database, deadline worker ran, root responded and new demo colleague authenticated successfully.

## V8.3.3 verification — creative review
- Node v24.24.0, Linux execution environment, native SQLite (no Docker).
- `npm run check`: 33 JavaScript files passed.
- `npm test`: 16/16 automated tests passed (14 integration scenarios plus 2 review unit tests). Includes exact version visibility and read-only peer restrictions, original artifact bytes unchanged, simulation timestamp rejection, coordinate pair validation, recorded UTC simulation context, DST gap/overlap and manifest diff.
- `npm run test:browser`: passed expanded workflow and prior regressions. Real sandboxed HTML fixture verified simulated Date()/Date.now and performance time origin, real parent clock remained unchanged, UTC/Brussels conversion, pin placement, saved pinned feedback, filtering, replay from feedback, safe-zone margin, version wipe/keyboard control and hash diff. Previous Studio smoke remains a regression check only. Expected 401 console messages while signing out/in; no page exceptions.
- V8.3.2 upgrade: initialized stopped previous release demo database, added a representative previous-schema creative and anchored comment; migrated to 007 and verified original jobs, creative versions, comments, assignment history, users, approvals and releases unchanged. New simulated_at NULL on old comment; integrity and foreign-key checks passed.
- Native fresh-start smoke: explicit loopback bind, fresh demo seed, ready endpoint, review module served and account login successful.
- No corporate Windows workstation, target-specific ad-network certification, full cross-browser or clean offline npm install tested. No new dependencies introduced.
- New evidence images are in docs/screenshots/14-pinned-simulated-review.png and 15-version-comparison.png.

## V8.3.4 verification — QA and ACC
- `npm run check`: 38 JavaScript files passed.
- `npm test`: 19/19 automated tests passed, including profile versioning, immutable job snapshot, static package checks, actual Chromium runtime failure, simulated/live execution distinction, screenshots, safe-zone warnings, fallback image decoding, exact candidate hash, tenant isolation, complete target × language × format test evidence and final locking.
- `npm run test:browser`: passed previous regression workflows plus QA reports, profile creation, multi-profile job selection, partial ACC, failed retest and final lock. Expected 401 console messages while changing signed-in users; no page exceptions.
- V8.3.3 → V8.3.4 migration: initialized the previous release against a temporary SQLite database, inserted representative previous-schema candidate and ACC evidence, applied migration 008. Previous job, creative, ACC, users, approvals and releases unchanged; legacy aggregate pass retained, schema integrity/foreign-key checks and append-only trigger passed.
- No new dependencies introduced. Browser QA uses the previously installed Playwright dev dependency; use full `npm ci` for local browser QA. Linux test Chromium is explicitly configured unsandboxed only in the automated test fixture, unlike the default local runner. Windows execution and a fresh offline npm installation were not independently tested.
- Browser evidence screenshots: 16-qa-report.png, 17-acc-matrix-partial.png, 18-acc-matrix-complete.png, 19-qa-profiles.png.
- Traceability now counts 63 core implemented, 90 partial, 59 not implemented, 7 external validation required (219 total, no tickets declared fully accepted).

## V8.3.5 verification — role clarity, throttling and delivery
- `npm run check`: 40 JavaScript files passed.
- `npm test`: 21/21 passed, including original workflow/regression tests, deterministic nested target ZIP and all-target bundle checksums, preserved approved content, immutable plans/export history, optional fallback, required-fallback rejection independent of QA/ACC, exact live candidate QA end-frame generation (uploaded FR fallback vs generated EN fallback), frozen profile edit behavior, tenant/customer download guards, explicit revoke/reshare and local loopback rate budget (110 routine authentication requests allowed, 100 in ordinary non-demo mode, 10 failed login attempts retained).
- `npm run test:browser`: passed grouped demo sign-in, end-to-end job approval, target and bundle downloads with correct filenames, export history, deliver action, profile delivery configuration, renamed access controls, editor regression and previous dashboard/roles/absence/report/owner regressions. Expected authentication-transition HTTP 401 console messages; no page exceptions.
- V8.3.4 → V8.3.5 upgrade: seeded the extracted previous release in a temporary SQLite database, inserted representative previous-schema artifact, approval, delivered release and share; applied migration 009. Original jobs, creative versions/artifacts, users, ACC/QA, approvals, releases and shares unchanged. Authenticated previous release download retained manifest.json + EN/300x250/index.html and recorded new export attempt. Integrity and foreign key checks passed.
- New screenshots: docs/screenshots/00-grouped-login.png, 20-delivery-targets.png, 21-export-history.png; updated QA target settings screenshot 19. Linux Node 24 verification; no corporate Windows environment, fresh offline dependency install, external target certification, or production worker claimed.
- All 219 source backlog IDs remain mapped; DLV criteria are partial until provider specs and external operational acceptance are verified.

## V8.3.6 verification — workflow guidance and capacity
- Node v24.24.0, Linux. Syntax check: 45 JavaScript files. HTTP/unit suite: 24/24 passed.
- Added tests for exact integer-minute forecasts, holiday/weekly/date availability, overload, unallocated work, estimate and actual separation, scoped viewing, protected capacity editing, optimistic concurrency, append-only planning history, reassignment, retained historical actuals and the explicit production-start/upload continuation. All previous tests retained.
- Browser smoke passed the full regression flow, including contextual start action, real drag-and-drop upload, creative preview, QA, complete ACC, release lock, downloads, week/month planning, edited availability/forecast and reassignment. Expected initial authentication-transition HTTP 401 console messages; no uncaught page errors. Evidence: 22-next-action.png through 25-month-planning.png.
- Native V8.3.5 → V8.3.6 migration against an extracted previous release and real SQLite demo fixture, including an approved commercial estimate and actual time entry: all 48 previous data tables unchanged, migration 010 applied, both new history tables initially empty, integrity and foreign-key checks passed.
- Traceability: 63 core implemented, 91 partial, 58 not implemented, 7 external validation required (219 total; none declared fully accepted).
- No new dependencies. Forecast is indicative only; one currently assigned developer per job, current calendar and latest availability, no automatic booking or optimization. Corporate Windows execution and a clean offline npm install remain unverified.

## V8.3.6.1 verification — navigation
- Node 24, Linux: syntax check 47 JavaScript files passed. `npm test`: 27/27 passed including the path codec, valid and invalid deep-link shell responses, API authentication and the complete prior workflow/QA suite. An initial run alongside the browser smoke encountered a local Chromium launch failure; the sequential rerun passed including runtime QA.
- `npm run test:browser`: passed. Verified dashboard list/board/calendar and month history, job-tab history, reload of job feedback/preview and exact selected version and creative pair, shared preview URL in a fresh browser context with sign-in return, Copy link selectable fallback, planning week/month history and reload, saved template deep link, timesheet month reload, a cross-tenant link denied without rendering another studio's job, and all prior end-to-end approval/delivery/role regression scenarios. Expected login-transition HTTP 401 console messages; no uncaught page errors.
- No change to migrations, schema, credentials or API authorization. No new dependencies. Real external OIDC provider and corporate Windows execution remain unverified. Route state excludes transient dashboard search/filters, modal inputs, simulation/comparison state and unsaved editor changes.

## V8.3.6.2 verification — tenant provisioning
- Node 24, Linux: syntax check 49 JavaScript files; 29/29 automated tests passed. New coverage: same slug rule compiles in Unicode and Unicode-sets modes, invalid/duplicate slugs and missing/short passwords return usable errors, unauthorized and platform-owner provisioning rejected, failed inserts roll back, active existing identity credentials retained, and new administrator signs in with exact password characters (including spaces), with tenant isolation intact.
- Browser smoke passed the full regression scenarios and native form path: generated slug from accented workspace name, verified browser pattern mismatch on invalid value, valid editable slug, friendly missing-password error, clearing error after editing, Show/Hide, actual tenant creation, then sign-in and Workspace settings access as the new initial administrator. Expected sign-in-transition 401 and deliberate validation 422 console messages; no uncaught page errors. Screenshot 26 is a synthetic demo fixture with masked password.
- No new dependencies or database migrations. Production OIDC and actual corporate Windows runtime remain unverified.

## V8.3.6.3 — Business management, workspace matrix and invitation flow (17 December 2026)

- Node 24.24.0 on Linux. Syntax check: **54 JS files**, passed.
- HTTP/unit test suite: **32/32 passed**, including all prior production workflows, QA, immutable release and tenant isolation scenarios; new scopes, actual configuration denial, allowed-action filtering, stale matrix version, admin protected cell, unused CRUD, referenced deletion/move rejection, existing identity acceptance, no-role membership, incompatible license, edited/revoked grant, expiry, revocation and replay rejection. New catalog/access/join route round-trips separately rerun successfully after adding those assertions.
- Chromium/Playwright smoke: **passed** with permission matrix save, business organization/client/campaign add/edit/delete, invitation link creation, invitee-chosen password, Awaiting workspace access / Check access, admin license and role assignment, sign-in as joined production manager, new product, and prior workflows. An intermediate browser rerun hit a sign-out/navigation test race; the test now waits for sign-out before opening the join URL, and the final full browser run passed. Screenshot fixtures 27–32 show the new screens.
- V8.3.6.2 upgrade: created a database with the prior ZIP, opened with migration 011; **all 50 preexisting tables exactly preserved**, 10→11 migrations, integrity_check ok, foreign_key_check empty. No schema reset. New permission version/invitation tables only.
- Dependency lock comparison: identical package/dependency tree aside from root package version metadata.
- Local demo onboarding verified, not a real email or OIDC provider pilot. OIDC exact-subject onboarding requires actual external integration testing. Native corporate Windows execution not independently tested; no Docker or new dependency is required.

## V8.3.7 — backlog alignment and production profitability (17 December 2026)

- Node 24.24.0/Linux: 57 JavaScript files passed syntax checking. **35/35** HTTP/unit tests passed. New tests include approved supplements vs unapproved scope, immutable actual rate snapshots and nonbillable costs, invoice states, plan override, missing assignment/rate/actuals, overrun and zero value, weighted group contribution, scoped manager and disabled finance permission, CSV and real numeric XLSX. The existing grant, workflow, approval, delivery and QA assertions remain passing.
- Full Chromium/Playwright smoke passed after the final layout refinement. Profitability, client grouping, filter deep link, refresh and authorized XLSX download verified alongside all earlier features. Expected unauthorized responses during sign-in transitions and validation responses are not page exceptions. Screenshots 34–35 included.
- Previous V8.3.6.3 ZIP seeded a separate SQLite database, then V8.3.7 started it directly with Node on loopback. 11 captured business tables were unchanged; 5 authorized jobs returned; integrity check OK and foreign-key check empty. No new schema migration.
- Workbook compared with original: 219 unique original IDs, all 20 non-start historical worksheets preserve values (blank cells may be serialized as empty text), original filters retained; four new sheets and 219-row current backlog. Formula summary cached 63 core implemented, 91 partial, 58 not implemented, 7 externally unverified. These are coverage categories, not completion claims.
- No new dependencies, Docker usage, production external provider test, accounting certification or corporate Windows runtime verification. Forecast assumes current assigned developer rate and includes only direct labor.

## V8.3.8 verification

- Syntax check: 61 JavaScript files passed.
- Native Node.js test suite: 38/38 passed, including explicit localized multi-format generation, correct master preservation, brand asset scope and provenance, reuse limited to authorized same-client jobs, immutable generation records, expired/stale draft, exact Studio revisions, QA gates, permission and license denial.
- Full Chromium browser smoke: passed. Includes simulated active phase and expired countdown, generated master commit and regression through final approval/ACC/delivery. Expected auth/validation HTTP errors during negative tests; no uncaught page exceptions. Evidence: screenshots 36–38.
- Migration upgrade: seeded V8.3.7 native SQLite database upgraded from migration 011 to 012. All rows in 52 previously existing application tables preserved (row hashes compared); foreign key check and integrity check passed.
- Backlog workbook preserves original historical detail sheets, all 219 ticket IDs and formula-driven counts: 63 core, 95 partial, 54 not implemented, 7 external validation. Generation now precedes remaining billing. No full acceptance asserted.
- Windows host, online fresh registry installation, external provider contracts, production load and independent security not independently tested here. Native Linux test host used the existing locked dependency tree; no Docker or new dependencies.
