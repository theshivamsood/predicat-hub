# API guide

API prefix: `/api/v1`. JSON error responses use a problem document with HTTP status, code, message and request ID. Use cookie session authentication. Calls modifying private state require the CSRF token from `GET /auth/me` in `X-CSRF-Token`. Tenant API calls require `X-Tenant-ID`; the alternate prefix `/api/v1/t/{tenantId}` is used by browser preview/assets and performs the same tenant checks. Job commands require `If-Match: "<job.version>"`. Response 409 indicates stale version or guard rejection; refresh then reapply if appropriate.

| Scope | Methods and endpoints |
|---|---|
| Auth | GET /auth/config, GET /auth/me, POST /auth/login (demo only), GET /auth/oidc/start & /callback, POST /auth/logout |
| Tenant | GET /workspace, GET/POST /organizations, /clients, /products, /campaigns; GET /members, invitations and role assignment/status endpoints, /preferences, /audit |
| Platform owner | GET/POST /owner/tenants, POST /owner/tenants/:id/lifecycle or /agreement, GET/POST /owner/plans, GET/POST /owner/invoices, invoice action/export |
| Jobs | GET /jobs, /dashboard, /jobs/export; POST /jobs, GET/PATCH /jobs/:id, POST /jobs/:id/assign, /duplicate, /actions/:action |
| Estimates | POST /jobs/:id/estimates and /estimates/:eid/submit, /approve, /reject |
| Creative | POST /jobs/:id/versions (multipart kind, JSON pairs, files), GET /jobs/:id/versions/:vid/preview/:lang/:format/:path, POST /jobs/:id/acc |
| Feedback | POST /jobs/:id/comments, /comments/:cid/moderate, /comments/:cid/resolve, /feedback/dispatch |
| Delivery | POST /jobs/:id/shares/:audience/revoke, /releases/:rid/share; GET /jobs/:id/releases/:rid/download |
| Operations | GET/POST /rates, GET /timesheet & /export, POST /jobs/:id/time, GET /reports, GET/POST /invoices, invoice action/export |
| Scheduling | GET/POST /calendar-settings, GET /business-deadline, GET /recurring-schedules, POST /jobs/:id/recurring, POST /recurring-schedules/:id/state |
| Studio | GET/POST /brand-assets, GET /brand-assets/:id/content, GET/POST /studio/templates, PUT /studio/templates/:id, POST /studio/templates/:id/generate |
| Notifications | GET /notifications, POST /notifications/read |
| Health | GET /health/live, /health/ready |

The DTO definitions and validations are in the feature slice files. The executable HTTP tests in `test/workflow.test.js` give actual payload examples, role requirements and negative fixtures. The API does not claim complete OpenAPI coverage of the proposed V8.3 endpoint contract.

## V8.3 increment 1 — policy and member administration

| Method / route | Permission and behavior |
|---|---|
| GET /tenant/policy | Active membership; current production defaults and version. |
| PATCH /tenant/policy | Full tenant admin, If-Match policy version; validate changed fields, persist immutable new version and before/after audit. |
| GET /tenant/policy/history | Full tenant admin; versions, timestamp and actor. |
| GET/PATCH /owner/creative-defaults | Platform owner only; PATCH requires If-Match. Only future tenant provisioning uses this catalog. |
| PATCH /members/:id/license | Full tenant admin; explicit license, reject incompatible active grants and own license changes. |
| POST /members/:id/grants | Full tenant admin; assign a predefined role with explicit organization/client scope to an existing active member, reject duplicate, cross-tenant and self grants. |
| DELETE /members/:uid/grants/:id | Full tenant admin; remove one non-admin grant, not the membership. Own grants protected. |

Supported policy payload fields (partial PATCH): `languageCatalog`, `defaultLanguages`, `timezone`, `includedRevisionRoundsDefault`. The catalog uses validated, canonical uppercase language tags, including regional tags such as PT-BR. Job POST supports optional `expectedPolicyVersion` (409 when stale); if languages or revision limit omitted the current policy provides them. The master language remains explicitly required and must be included in the selected languages. Existing jobs retain their revision allowance, languages, approval evidence and `policy_version`; authorized studio/ordering detail includes `policySnapshot`. A configured business calendar overrides the tenant default timezone. Explicit job dates are not recomputed on policy edits.

This is not yet a general policy engine, custom form builder or arbitrary grant-authority model. No paid seat cap is introduced without a corresponding agreement model.

## V8.3.2 account ownership and pipeline
- GET /account-absences returns eligible colleagues, planned/active/historical absence data, today and timezone.
- POST /account-absences accepts substituteId, startDate and endDate (inclusive YYYY-MM-DD); scoped ordering account, up to 90 days, overlapping plans rejected.
- DELETE /account-absences/:id cancels the caller's coverage plan.
- GET /jobs/:id/assignment-candidates exposes eligible assignment choices only to authorized actors. POST /jobs/:id/assign with pmId and reason changes the primary account, with If-Match concurrency protection. Job detail exposes assignmentHistory and writeRoles to authorized viewers.
- GET /dashboard and /jobs support ownership=mine|team, period=week|month|quarter|year, from/to, clientId, productId (or unsorted), pmId, developerId (studio only), type, status and q.
- GET /jobs/export accepts the same filters and format=csv|xlsx. All rows are filtered server side; management-only metrics are role restricted.
- POST /jobs/:id/seen marks the caller's job notifications read; unreadNew on the dashboard signals visible version/feedback notifications.

## V8.3.3 creative review
- GET /t/:tenantId/jobs/:id/versions/:vid/preview/:lang/:format/index.html?simulateAt=2028-03-15T12%3A30%3A00.000Z returns a temporary sandboxed HTML response copy with a preview-only date shim. Timestamp must be canonical UTC ISO with milliseconds, years 2000–2100. Original request without query returns untouched bytes. Same access/share/version/artifact authorization applies. Invalid time or a non-HTML-entry request returns 422.
- GET /jobs/:id includes reviewTargetVersionId (only if visible) and commentableVersionIds derived from current scope and stage. These are not new grants.
- POST /jobs/:id/comments accepts optional simulatedAt (canonical UTC; accepted only for an HTML creative pair) and x/y (both normalized [0,1] or both null/absent). Existing If-Match, exact version, role, audience and moderation guards remain.
- Comparison and file difference use already-authorized immutable manifests delivered in job detail; no broader read endpoint is added.

## V8.3.4 QA profiles and ACC evidence
- `GET /qa/profiles`: current tenant profile versions; `GET /qa/profiles/:code/history`: full tenant administrator.
- `PUT /qa/profiles/:code`: full tenant admin with If-Match (0 for a new code); name, maxPackageKiB, formatLimits [{format,maxKiB}], safeZones [{format,top,right,bottom,left}], clickTag, requireFallback, requireRuntime, observeMs. Profile codes are uppercase identifiers. All updates append immutable versions.
- New job creation accepts qaProfileRefs [{code,version}], maximum five distinct current profiles; a stale selection gets 409.
- `GET /qa/runtime` reports local runner availability. `POST /jobs/:id/versions/:vid/qa/run` runs the authorized current variant with If-Match; body lang, format, optional simulatedAt. `GET /jobs/:id/versions/:vid/qa/runs/:rid/:image` fetches studio-only initial or final PNG evidence.
- `POST /jobs/:id/acc` records versionId, target, lang, format, url, result and optional note (required on failed individual tests). Existing aggregate HUB evidence is effective only for migrated jobs without individual evidence. Reports bind the saved result to the version hash. A new job requires all cells and applicable live QA passes, including at final lock.

## V8.3.5 delivery
QA target profile PUT accepts optional delivery: {layout:"variantZip"|"folders", variantNaming, fallback:"optional"|"required"|"generateIfMissing", maxFallbackKiB}. The naming pattern requires {language} and {format}, supports {job}, {version}, {target}, and allows ASCII letters, numbers, underscores and hyphens outside placeholders. Defaults: variantZip, {language}_{format}, optional, 8192 KiB. It is included in the immutable QA target profile snapshot. Older snapshots get the generic default; the actual profile name is not a compliance claim.
Job detail exposes deliveryReadiness for the visible current candidate and package summaries on visible locked releases. Submit/final approval reject an incomplete plan (422 export.invalid).
- GET /jobs/:id/releases/:rid/download — all-target ZIP (legacy release retains old layout).
- GET /jobs/:id/releases/:rid/targets/:target/download — exact locked target ZIP.
- GET /jobs/:id/releases/:rid/exports — studio-only immutable successful export history.
- POST /jobs/:id/releases/:rid/revoke — ordering account with current If-Match may revoke a delivered end-client share. Existing /share grants access again.
Each successful archive includes X-Release-SHA256 and X-Export-Attempt. Download names use job reference and creative revision. Existing release/share/approval guards remain. A created but non-delivered locked release is studio-only.


## V8.3.6 — planning and next action

| Method / route | Permission and behavior |
|---|---|
| GET /planning?period=week&date=YYYY-MM-DD | Basic-or-higher Production Manager; week/month, workspace or scoped client demand. Returns period/day capacity, aggregate forecast/actual, job estimates, risks and unallocated remaining hours (integer minutes in API). |
| GET /planning/developers/:uid/capacity | Unrestricted workspace manager; current availability and up to 50 immutable versions. |
| PUT /planning/developers/:uid/capacity | Same; If-Match is current capacity version (0 if none). Body weeklyMinutes is seven Sunday-first values (null = calendar default), exceptions is [{date,minutes}]. Limits are calendar-capped. |
| GET /jobs/:id/plan | Manager within the job's authorized scope; current and up to 50 historical overrides. |
| PUT /jobs/:id/plan | Same; If-Match job version; body {startDate,endDate,totalMinutes,reason}, nullable dates/effort, nonempty reason, only nonterminal jobs. Independent of financial estimates. |
| GET /jobs/:id | Adds workflowGuide, derived from existing actions, visibility, permissions and guard state. UI guidance does not authorize actions. |

Dates are ISO calendar dates, workspace timezone determines today. Current calendar and latest availability are used for planning, not as-of historical capacity. Forecast is a projection for up to 366 days; users explicitly handle unallocated work/overload.

## V8.3.6.3 — Workspace business and access endpoints

- `GET/POST /organizations|clients|products|campaigns`; `PATCH/DELETE /{collection}/{id}`. PATCH takes the same complete editable fields as POST. Lists include `canEdit`, `canDelete`. Client lists include `canManageProducts`, `canManageCampaigns`. Parent changes and deletion are rejected (409) when referenced; scope mismatch is denied.
- `GET /permissions` (admin) → catalog, roles, matrix, version. `PUT /permissions` accepts `{matrix: {capability: [role, ...]}}` with complete matrix and If-Match version. Unsupported roles, protected access-admin modification, incomplete matrix, or stale version are rejected.
- `GET/POST /invitations` (admin; POST name, email, optional exact OIDC subject). POST returns one-time token and expiry. `DELETE /invitations/{id}` revokes a pending invitation.
- `POST /auth/invitation/info` accepts token and returns recipient/workspace details only for valid pending link. `POST /auth/invitation/register` accepts token/password in demo mode and creates a session. `POST /auth/invitation/accept` accepts token with authenticated session and CSRF. Both join without roles; existing account credentials never reset. The raw token must not enter audit/logs.
- `GET /members`, existing license/status/role assignment and revoke endpoints; new `PATCH /members/{uid}/grants/{id}` edits non-admin grant role/orgId/clientId atomically. Former `POST /members` direct provisioning removed; invite first.
- `PATCH /owner/tenants/{id}` (name, slug; If-Match) updates workspace metadata without moving data.

## V8.3.7 — Production profitability

- GET `/api/v1/reports/profitability?group=job|client|campaign&client=<uuid>&campaign=<uuid>&status=<job status>` — returns scoped filters, all-time job rows, grouped totals, as-of calendar date, currency and risk flags. Optional filters omit unrestricted dimensions. Unknown valid UUID filter produces no rows; invalid filter returns 422.
- GET `/api/v1/reports/profitability/export?format=csv|xlsx&client=...&campaign=...&status=...` — exports the same authorized job detail rows even when the screen is grouped; null unknown forecasts remain blank. Uses integer cents in server calculation, EUR in export. Numeric XLSX cells, guarded CSV text.
- Both require authenticated Basic/Pro membership, enabled `finance.manage`, and Production Manager client scope. External customer, developer, tenant admin alone and platform owner alone are denied.
- GET/POST rates: global rate list and creation require unrestricted Production Manager finance scope; scoped managers see an empty list and cannot create rates.

## Job creative generation (V8.3.8)

All routes use the existing authenticated workspace prefix. GET `/jobs/:id/generation` returns the eligible exact variant matrix, presets, client assets, saved template revisions and prior authorized configurations/history. POST `/jobs/:id/generation/preview` accepts `{config,pair:{lang,format},simulateAt?}`; returns a short-lived URL for the selected draft and static QA evidence. The preview URL is actor/job/version-bound and does not create an artifact or charge usage. POST `/jobs/:id/generation` accepts schemaVersion 1 configuration and creates an atomic job creative version, static QA result and immutable source record. Mutations require the job If-Match header.

Preset configuration example:
```json
{"schemaVersion":1,"template":"offer","templateVersion":1,"background":"#152d58","foreground":"#ffffff","accent":"#f8cf56","ctaColor":"#172b4d","clickUrl":"https://example.test","localized":[{"lang":"EN","headline":"New offer","body":"Discover our range","cta":"Explore"}]}
```
For saved Studio revisions use template `studio`, `templateRefs:[{format,id,revision}]` for every required format and `localized:[{lang,variables:{headline:"..."}}]`. All referenced variables must be present. Preset localized entries support `heroAssetId`, `logoAssetId`, dated `phases` (from/to UTC strings, headline, CTA, optional body/image) and `countdownEndText` with optional root `countdown:{target}`. Server validates exact required languages and formats and same-client assets. See the input schema in generation.js for limits. License and workspace permissions apply; all QA/review/ACC gates remain unchanged.
