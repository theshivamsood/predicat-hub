# Approved business rules — V8.2

## BR-01 — Approved decision

Studio reads pending feedback only; no moderation, assignment, resolution or task until accepted and transmitted by ordering customer. Rejected feedback stays historical, not actionable.

Tickets: COL-002, COL-008, COL-003, COL-005

## BR-02 — Approved decision

Production contract version specifies whether extra-scope work waits for approved supplement; enforce in API and worker. If required, pending/rejected supplement blocks correction; otherwise explicit dispatch permits work, but only approved billable amounts enter invoice.

Tickets: NEW-006, EST-003, COL-004, COL-005, OPS-009

## BR-03 — Approved decision

In three-party workflow, every corrected master following end-customer feedback returns through ordering-customer review and explicit re-share; no inherited shares/approvals. Direct workflow follows BR-17.

Tickets: APR-001, APR-002, VER-007, VER-001, PRJ-008

## BR-04 — Approved decision

ACC correction consumption depends on underlying classification (BR-19) and contractual revision allowance (BR-18). Production defects always free and never consume allowance.

Tickets: COL-004, EST-003, APR-004

## BR-05 — Approved decision

No administrator, owner or force flag bypasses approved estimate before production/upload. Rejected or missing estimate blocks start.

Tickets: PRJ-008, EST-002, VER-001

## BR-06 — Approved decision

Master-changing ACC corrections invalidate current creative approval eligibility, preserve historical evidence, restart applicable creative review gates, rederive affected variants, rerun QA/ACC; variant-only corrections preserve unchanged master approval and require fresh ACC approval.

Tickets: APR-004, APR-005, APR-003, APR-002, VER-001, PRJ-008

## BR-07 — Approved decision

In workflows with intermediary moderation, pending moderation and unresolved accepted work block master approval; rejected feedback is historical.

Tickets: APR-002, COL-008

## BR-08 — Approved decision

Organization may play studio, ordering customer or end customer in different tenant/job contexts, including combined explicit grants. Same identity can hold multiple memberships; no global role inferred from organization type. Owner is distinct.

Tickets: TEN-001, TEN-004, TEN-006, SAAS-04-01, PRJ-001

## BR-09 — Approved decision

Microsoft Entra External ID is confirmed CIAM; dedicated external tenant proposed. Validate issuer, audience, signature, expiry, identity linking and SSO capability; app owns memberships and scoped authorization; no email-only linking.

Tickets: TEN-003, SAAS-05-01, SAAS-05-02

## BR-10 — Approved decision

Master is one explicitly selected creative language per job, not a hardcoded locale; choose from the configured required job languages as in V7.1. UI locale is independent. Approve master first, then complete remaining language/format variants and final ACC. Single-language jobs skip translation only.

Tickets: TEN-008, PRJ-003, NEW-004, VER-001, VER-003, APR-002, APR-003, APR-004, APR-005, GEN-003

## BR-11 — Permission-based Free, Basic and Pro licenses

Free: authorized requests, briefs, views, review, moderation, approvals, sharing and downloads; Basic: full manual production, estimates, assignments, versions, QA, ACC, export, time, reporting and production billing; Pro: Basic plus Creative Studio and DCO (R4), subject to enabled modules. License per tenant, not organization or role; Free never billed; paid license never grants permissions.

Tickets: SAAS-04-03, SAAS-08-03, SAAS-08-01, SAA-001, TEN-004, SAAS-20-01

## BR-12 — Versioned configurable commercial pricing

Support base plus licenses, per-license only, bundled allowances and negotiated enterprise terms; monthly/annual fixed fees, Basic/Pro fees, storage/overage, premium modules, SLA/support, onboarding, SSO, services and discounts. Freeze effective plan and negotiated charges; no retroactive invoices.

Tickets: SAAS-07-01, SAAS-07-02, SAAS-07-03, SAAS-10-01, SAAS-11-01

## BR-13 — Configurable paid-license measurement

Support assigned paid licenses, monthly active paid users under contractual activity definition, and committed minimum plus additional assigned. Version measurement windows, allowances, proration and corrections; free users never counted; distinct users per tenant.

Tickets: SAAS-08-03, SAAS-09-01, SAAS-09-02, SAAS-09-03, SAAS-11-01

## BR-14 — Configurable target profiles; AEM first

Version target structure, click handling, size, naming, fallbacks and QA. AEM is first real validated pilot profile; other targets later. Use code adapters only when config insufficient. Missing target spec blocks compliance; baseline security cannot be disabled.

Tickets: DLV-001, DLV-002, DLV-003, DLV-004, INT-001, INT-002, INT-003, INT-004, INT-005, QAS-001, QAS-004, MIG-003

## BR-15 — HUB primary delivery; optional later connectors

Private HUB artifacts and secure sharing are source of truth; per-target and full bundles in MVP. Drive, SharePoint and OneDrive optional after MVP. Sync failure never invalidates HUB delivery; retry and history.

Tickets: DLV-004, DLV-005, DLV-006, INT-006

## BR-16 — Permission-based job creation

Customer request, studio on behalf, internal jobs configurable; explicit authorized ordering role approves estimate for every mode, no administrator bypass.

Tickets: PRJ-003, PRJ-008, EST-002

## BR-17 — Contract-versioned two-party and three-party workflows

Two predefined workflow families, no generic engine. Direct: estimate/master/final ACC mandatory, no duplicate intermediary review/moderation by default. Three-party: intermediary creative review, share and moderation mandatory. Contract may require extra agency gates. Snapshot policy on job.

Tickets: PRJ-008, APR-001, APR-002, APR-003, APR-004, APR-005, COL-008, VER-007

## BR-18 — Contractual revision allowances

Shared, separate or unlimited revision allowance per contract and approved estimate snapshot. Count dispatched grouped eligible requests, not comments; excess follows BR-02; two rounds only a proposed pilot example.

Tickets: NEW-006, EST-003, COL-004, COL-005, OPS-009

## BR-19 — Audited correction classification

Production defects always free and never consume allowance. Customer change, scope extension and new creative direction follow contract. ACC classification based on nature. Authorized classify/reclassify with reason, actor, old/new, timestamp and financial impact; no silent invoice edits.

Tickets: COL-004, COL-005, EST-003, APR-004, OPS-009

## BR-20 — Hybrid Kanban

Drag-and-drop only for authorized operational transitions; explicit actions for commercial, creative, ACC approval, delivery and closure; final approval initiates automatic lock, never draggable. Server validates state, role, guards and concurrency.

Tickets: PRJ-008, PRJ-011, PRJ-012, OPS-004

## BR-21 — Global and filtered dashboard KPIs

User selects authorized global or filtered KPI scope; persist preference per tenant; list/board/calendar and exports respect filters; global ignores selected filters but never crosses tenant or resource permissions.

Tickets: PRJ-010, PRJ-011, PRJ-012, NEW-002

## BR-22 — Configurable data retention and archiving

Version policies per agreement; independently retain files and metadata, approval/audit and finance per legal requirements; archive, unlimited where permitted, legal holds, controlled deletion and export. Suspension never deletes data.

Tickets: SAAS-12-02, SAAS-03-03, NEW-009

## BR-23 — Configurable offboarding lifecycle

Agreement controls grace, read-only, authorized export, suspend/reactivate, termination, retention and deletion. Effective-date enforcement in APIs, preview, downloads, workers and connectors; no irreversible deletion on expiry.

Tickets: SAAS-03-02, SAAS-03-03, SAAS-10-03, SAAS-12-02

## BR-24 — Suspension-aware revocable sharing

Commercial access configurable by reason and agreement; security suspension immediately denies every new preview/download request. Legal/compliance restrictions enforced. Broker checks current lifecycle, grant and resource; no direct long-lived SAS bypass; downloaded copies cannot be recalled.

Tickets: SAAS-03-02, SAAS-06-02, VER-008, DLV-006

## BR-25 — Configurable recipient sharing security

Tenant baseline may be tightened by client/job; authenticated Entra, email verification and secure anonymous read-only modes where permitted; formal comments/moderation and approvals require authenticated scoped grants. Expiration, revocation, audit; anonymous access does not create seat.

Tickets: SAAS-06-02, VER-007, VER-008, DLV-006, TEN-003

## BR-26 — Tenant and user notification policy

Tenant policies constrain user preferences; mandatory critical notices, immediate/digest in-app and email MVP; later Teams, Slack, Google Chat and other channels. Durable outbox, dedupe, retry, delivery status, authorization at send time.

Tickets: NEW-007, NEW-002, COL-006, INT-007

## BR-27 — Configurable legacy migration

No data, active only, selective history or full available history per tenant. Simulation, mapping, reconciliation, dedupe, restart and paid professional service; no fabricated approval/billing. Active-only Predicat proposal not universal.

Tickets: MIG-001, MIG-002, MIG-003, MIG-004, NEW-009

## BR-28 — 99.9% engineering availability and configurable SLA

99.9% platform objective measured 24/7; version availability, support hours, severity, response/resolution objectives and credits by agreement. Higher contract guarantees need tested infrastructure; report actual evidence separately.

Tickets: SAAS-17-01, SAAS-17-03, NEW-014, NEW-015

## BR-29 — Disaster recovery tiers

Baseline RPO <=15 minutes, RTO <=4 hours for full SQL plus Blob and required dependencies. Automated backups, monitoring, restore exercises, reconciliation, auditable evidence; higher contractual tiers only after validation.

Tickets: NEW-017, SAAS-12-03, FND-006

## BR-30 — Performance and capacity baseline

API read p95 <=300ms, write <=500ms; dashboard <=2s, search <=1s, preview <=3s under defined conditions; QA 90 variants <=2min, typical ZIP <=60s; 500 concurrent users, 50 active tenants, 1000 active jobs and 500 new jobs/month per tenant. Configurable quotas, scale, isolation, backpressure, workload evidence; contract tiers validated.

Tickets: NEW-015, FND-009, NEW-014, SAAS-08-02, SAAS-06-03

## BR-31 — Hybrid Azure architecture

React Static Web Apps, .NET API and workers Container Apps, Jobs where appropriate, Azure SQL with direct EF Core, private Blob, Service Bus, Key Vault and managed identities. No Kubernetes or local Docker prerequisite. Monitor/App Insights and Bicep proposed; validate hosting and costs.

Tickets: FND-001, FND-004, FND-006, FND-009, FND-013, FND-007

## BR-32 — Team visibility and delegation

Individual and multiple assignees, team scopes, management rights, temporary planned absence replacement, effective dates, automatic expiry and audit. No wider rights than delegated scope, license or grant; historical ownership retained.

Tickets: PRJ-005, PRJ-006, PRJ-011, TEN-004

## BR-33 — Custom typed business fields and forms

MVP jobs and briefs, later other supported entities; typed definitions, versioned forms, validation, conditional visibility, required fields, field permissions, filter/search/report/export. No arbitrary code or override of core rules; preserve historical values.

Tickets: PRJ-003, TEN-008, CFG-001, CFG-002, CFG-003

## BR-34 — Custom roles and granular authorization

Predefined templates and custom roles, multiple assignments, organization/client/campaign/job scopes, separation of duties and audit. Permission delegation bounded by authority, license, tenant boundary and mandatory rules; owner no implicit content.

Tickets: TEN-004, SAAS-02-02, SAAS-04-02, AUTH-001

## BR-35 — Progressive production billing

MVP estimates, timesheets, rates, cost and profitability, concessions, monthly invoice drafts, CSV/Excel and external invoice references. Later accounting/e-invoicing integration and payment sync. External accounting authoritative; SaaS and production separate.

Tickets: OPS-001, OPS-002, OPS-003, OPS-006, OPS-007, OPS-008, OPS-009, OPS-010, FIN-001

## BR-36 — Configurable separation of duties

Strict by default: estimate preparer cannot approve the same estimate; authorized tenant/production-contract exceptions may permit self-approval only with explicit scoped execution rights. Apply applicable version, audit exceptions and decision; no admin bypass, no retroactive changes to historical approvals.

Tickets: AUTH-001, TEN-004, EST-001, EST-002, EST-003, PRJ-013

## BR-37 — Execution permissions and delegation authority

Separate execution from explicit grantable permissions and resource scopes. Check role creation/edit/assignment/revocation, cumulative grants, temporary delegation and self-escalation. Protect owner permissions; audit every change.

Tickets: TEN-004, AUTH-001, PRJ-006, SAAS-04-02, SAAS-02-02

## BR-38 — Policy-aware configuration inheritance

Non-overridable platform constraints; lower security policies may only tighten tenant policy; license/module bounds. Version and snapshot commercial/production terms; most specific authorized operational preference wins within constraints. Typed deterministic resolution with provenance; no generic rule engine.

Tickets: CFG-004, TEN-008, CFG-001, PRJ-008, SAAS-10-03, VER-007, DLV-006

## BR-39 — Controlled contractual amendments

Existing jobs retain approved snapshot by default; explicitly approved prospective amendments require effective date, impact analysis and workflow validation. Preserve earlier snapshots, locked versions, approvals and financial records; no retroactive rewriting or mandatory-gate bypass.

Tickets: PRJ-013, EST-002, EST-003, COL-004, OPS-001, OPS-003, OPS-009, APR-006

## BR-40 — Optimistic concurrency and conflict management

Optimistic concurrency by default; detect stale modifications and support explicit resolution, no silent overwrite. Atomic SQL critical operations and idempotent retries; cross-store durable reconciliation; justified temporary exclusive edit locks only. Approved versions immutable.

Tickets: FND-008, FND-011, FND-012, PRJ-008, EST-002, APR-006, SAAS-08-02, STU-004

## BR-41 — Configurable business calendars

Versioned tenant/organization/production-contract calendars with timezones, working hours, holidays, closures and DST; deterministic auditable calculations, authorized justified deadline overrides; no silent recalculation. Preserve date-only local intent.

Tickets: PRJ-014, PRJ-007, NEW-005, PRJ-016

## BR-42 — Production SLA clocks

Contract-specific pause/resume conditions; track studio production, agency and customer waiting separately; business calendar, immutable deadline history, breach reporting and authorized deadline adjustments. SLA pause never silently moves committed delivery/go-live dates; distinct from timesheets and platform SLA.

Tickets: PRJ-015, PRJ-007, PRJ-011, PRJ-012, OPS-002

## BR-43 — Recurring production automation

MVP manual duplication, configurable reuse, scheduled creation, assignment and deadline calculation; pause/resume/cancel, history and idempotent occurrence retries. Each occurrence independent, current applicable contract, new estimates/versions/approvals/billing; lifecycle, quotas, timezone enforced. Creative generation/DCO R4 only; mandatory QA and approval gates.

Tickets: NEW-004, PRJ-016, PRJ-014, PRJ-008, GEN-008, GEN-009
