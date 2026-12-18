# Architecture and decisions

## Context

The V8.3 source specifies a .NET/EF Core, React and Azure PaaS deployment. The owner explicitly allowed technology changes and asked for clean Node.js rather than continuing prior .NET code. No repository was present in the selected workspace: this is a greenfield implementation, not a migration or repair of prior .NET code.

## ADRs

| ID | Decision | Rationale and trade-off |
|---|---|---|
| ADR-N01 | Node.js 24 / Express 5 | Mature HTTP stack, minimal code, one process, ESM. |
| ADR-N02 | Relational SQLite / direct SQL | Native run; ACID and FK checks; artifact storage/lock in one transaction. One process and local disk, not multi-node SQL Server. SQL is intentionally close to its feature. Move to Azure SQL or PostgreSQL when load/HA warrants; use asynchronous DB API then. |
| ADR-N03 | Feature-oriented modular monolith | Capability-based ownership, direct function calls, shared primitives only. No generic repositories, UoW wrappers, or artificial services. |
| ADR-N04 | HTML/CSS/browser ES modules | Straightforward setup, zero build tooling, dashboard inspired by supplied PDFs, data rendered from authenticated APIs. Future framework migration can preserve API contract. |
| ADR-N05 | OIDC + opaque session | Code flow with PKCE and nonce, issuer/subject, signed ID-token validation, revocation and tenant membership checked each request. No email linking in production. IdP MFA and identity provisioning must be configured and tested. |
| ADR-N06 | Private SQL artifact storage | Version bytes stored with SHA-256, immutable artifact and version triggers, tenant-scoped broker. Sandboxed iframe and restrictive CSP. Avoid a distributed SQL/Blob lock transaction in this first implementation. |
| ADR-N07 | Explicit workflow | Direct and ThreeParty families; commands use optimistic job version checks. Separate estimate, master, ACC approval evidence, automatic lock. No generic workflow engine. |
| ADR-N08 | Integer monetary amounts | EUR cents and integer minutes. Round hour × rate to a cent per entry; approval caps invoices; rate snapshot is immutable at entry. Four-decimal pricing, tax/proration and negotiated billing need extension. |
| ADR-N09 | One-minute recurring schedule worker | Runs within same process; transaction and unique occurrence keys prevent duplicate briefs. No arbitrary scheduling engine. Failure remains on schedule and retries. |
| ADR-N10 | ZIP generation at request time | Release manifest and artifact hashes verified; generated ZIP streamed to authorized users. No verified AEM/ad-server delivery adapter yet. |

## Boundaries and persistence

- Control plane: tenant status, plan versions, agreements, SaaS invoice snapshots. Owner roles do not imply tenant membership.
- Identity/authorization: external identity, sessions, tenant memberships, active grants, role templates, license check, organization/client scopes; dev access additionally requires assignment, reviewer access requires version/delivery grant.
- Production: Client, Product, Campaign, Job, Estimate, CreativeVersion, Artifact, Share, Comment, Round, Approval, ACCEvidence, Release.
- Operations: TimeEntry (rate snapshot), RateCard, Invoice, recurring schedule and occurrence, calendar version, audit, in-app notifications.
- Studio: client-scoped brand assets, templates, revision snapshots, generation usage events.

Every tenant-owned resource has a tenant key, queries use it, related records use composite keys where modeled. All authorization checks run on the server. Versions and approvals are append-only. Jobs use explicit state transitions and optimistic concurrency. SQL migrations track names and execute atomically. A direct SQL helper exists to parameterize statements, not to hide feature-specific SQL in a generic repository.

## Key constraints

- Production lifecycle and role/action gates are checked even when called outside the UI.
- Actual package safety is limited to accepted file types, path/size/entry checks, structural QA and preview CSP. It is not a malware scanner or full browser-automated ad-network QA.
- SQLite transactions and foreign-key checks protect relational integrity, not a database superuser who can replace files or disable constraints. Backups and operator controls remain necessary.
- One active Node service and its local persistent database; do not share the database on network filesystems or run multi-replica containers.
- SQL snapshots use application-managed integer concurrency versions; commands that affect a job use If-Match. Not every control-plane operation implements idempotency keys or optimistic concurrency yet.

## Migration direction

Preserve API contracts and domain rules when moving to .NET or a distributed setup. Replace the storage implementation slice by slice, using the integration tests as behavioral characterization. Do not recreate repository abstractions over a future DbContext. A move to Azure SQL, private Blob and a reliable worker/outbox should preserve tenant keys, exact hashes, immutable history and atomic approval/lock intent.

### ADR-N11 — Versioned production defaults (V8.3 increment 1)

Use a typed tenant policy version row and an immutable (tenant, version) job reference; scope is creative catalog, delivery defaults, IANA timezone and included revision rounds. The owner-controlled seed is copied upon provisioning. Changes to a tenant default do not mutate old jobs, approvals or releases. Migration 005 gives existing jobs a synthetic version-1 baseline while leaving previously saved terms intact. This is intentionally not a reconstruction of past policy history or a rules engine. Existing business calendar versions take precedence over the default timezone. New duplicate/recurring jobs must satisfy the current language catalog; removed languages may block the operation for review rather than silently changing creative requirements.

Multiple predefined grants can now be administered with explicit license and scope, and membership revocation remains independent of grants. Full tenant admins only; no self-escalation, no additional admin bootstrapping from this interface. Custom roles, delegated grant authority and agreement-specific seat caps remain future work.

### Account continuity and notifications (increment 2)
Migration 006 introduces account_absences, append-only assignment_history and deadline_alert_events. Read access is distinct from job mutation access: organization-scoped read access alone cannot approve, cancel, edit or hand over a colleague's job. Effective substitution is evaluated against current grants and active membership on each request, using the absence timezone and inclusive calendar dates; no transitive delegation. The job-level primary account does not change until an explicit audited reassignment. Deadline events are deduplicated transactionally by tenant, job, deadline and alert kind; the native Node server checks once a minute and on startup. The worker does not need a third-party service. Export uses the same scoped job query as the dashboard and existing ZIP dependency for OOXML.

### Creative review (increment 3)
Preview clock injection is request-scoped and only modifies HTML response copies after job/version/artifact authorization. It keeps the existing opaque iframe sandbox, no network connectivity, exact variant path restrictions and no-store response. Neither uploaded BLOBs nor manifest hashes are changed. Client timezone conversion identifies an unambiguous UTC instant, rejects DST gaps/overlaps, and browser preview state does not persist except optional comment context. The JS shim does not change the browser timezone or server clock. Migration 007 extends comments additively. Review controls use current read/write role distinction; prior versions are never fetched absent an active share. File differences are computed from the authorized manifests (filename and SHA hash). Editor development is deferred until after operational workflow work.

### QA and ACC (V8.3.4)
Migration 008 adds immutable job QA snapshot fields, append-only tenant QA profile versions, browser runs (including evidence PNGs), and variant/hash columns on append-only ACC evidence. Static checks are performed on upload, including copied master variants. A local browser runner uses an isolated context, synthetic origin, interception of requests, network restrictions and a bounded observation period; no application session is passed to the renderer. The same candidate hash, variant and latest live run govern readiness and final approval. Screenshots count toward tenant storage. Simulated runs are exploratory only. Legacy jobs retain the old aggregate ACC gate until variant results are recorded. Production-mode browser execution is disabled; move to an independently hardened worker before production, with separate resource/egress enforcement.

### V8.3.5 delivery and local demo
Attach delivery layout, naming and fallback configuration to existing versioned QA target profiles, so selected QA/ACC/delivery targets cannot drift. Migration 009 stores immutable release_packages (one exact target manifest per release/profile version), immutable release_exports (attempt, archive SHA, bytes, actor/time), and a one-time delivery timestamp guard. A final approval transaction writes the release and frozen plans together; no external execution inside the transaction. Candidate readiness evaluates fallback size/dimensions and reads only the latest passing live end-frame for that exact candidate/variant if explicitly configured. Source artifact paths are not rewritten. Release export revalidates the final approval, the original manifest SHA, each frozen target plan and referenced source checksums; the authenticated caller's membership and share are rechecked before sending. Target ZIPs and the all-target archive are built deterministically from the frozen source manifest with fixed ZIP timestamps. The export path is single-concurrent and bounded; actual async provider transfer, background recovery and platform-specific certification are future work. Legacy release rows remain unchanged and use the original ZIP structure.
Display role names changed only in the UI; persisted roles, licenses, identities and ACL checks are unchanged. Loopback-only demo request budget increased without weakening failed login throttling or production limits.


### V8.3.6 planning and next-action guidance

The planning slice is a read-model over jobs, approved commercial estimates, time entries, workspace calendar and eligible developer grants. Append-only migration 010 stores developer availability versions and job planning override versions; edits are optimistic, auditable and scoped. Forecast does not reserve capacity or change estimate/approval records. All actuals subtract from a job's total remaining budget; period actuals stay attributed to the person who logged them after reassignment. Allocations use integer minutes proportionally across eligible dates, preserving the total even if it exceeds capacity. Today's logged time reduces today's future availability. Current calendar/availability drive both projection and capacity display; no historical availability reconstruction is claimed. Scoped managers see client-authorized demand, not global utilization. The existing job action/role checks remain authoritative; workflow-guide.js returns contextual display guidance only.


### V8.3.6.1 browser routing

A small pure path codec (`public/routes.js`) defines and validates the UI URL contract. The same parser limits the Express shell fallback to recognized application paths. The browser uses the History API: push for semantic navigation, replace for canonical/default selections, popstate for history restore. Full page rendering is serialized; detached or superseded page requests do not rewrite the current route. Existing tenant/role/creative visibility guards remain authoritative. Workspace identity is part of every tenant path; verified active membership is checked before loading that workspace. A copied link is not a share token. Preview URLs can identify the exact visible version and variant, but do not grant access. State such as free-text dashboard filters, modal inputs, unsaved template drafts and simulated/comparison review is not embedded; existing local preferences and read-only review behavior remain. The demo sign-in retains the deep link; the OIDC callback's return-to-root can restore a validated same-origin route from sessionStorage (real external OIDC end-to-end remains unverified).


### V8.3.6.2 tenant provisioning

`public/provisioning.js` is the small shared validation contract (compatible with the native HTML Unicode-sets pattern and the backend Unicode regex) and editable slug suggestion. The authenticated SaaS Administrator provisions tenant, initial studio organization, active member and TenantAdmin grant in one existing SQL transaction. A slug collision is a named conflict; a new local demo identity has usable credentials, an existing active workspace identity retains credentials, and a platform owner cannot be assigned a workspace membership via this provisioning path. Exact configured OIDC identity remains mandatory outside demo. New credentials are not prefilled; password-length help is shown with Show/Hide, and login does not trim password characters. No credential material is added to audit records and no schema/migration change. The demo password is for the native development fixture, not production authentication.

## ADR — V8.3.6.3 workspace capability matrix and invitations

Append-only JSON permission versions scoped by tenant; current version intersects verified role grants, license, client and job scopes. Role ceilings and protected workspace administration prevent arbitrary role escalation. Workflow transitions retain state/QA/SoD guards. Current permission version applies to commands, not retroactively to approval history. Separate catalog vertical slice validates relationships and forbids moving/deleting used records; audit preserves mutations. Invitation possession alone creates a new local demo identity only; existing identity acceptance requires authenticated session, and production binds exact issuer/subject. No password provisioning by team admin, no grants until joined. Token hash, expiry and acceptance/revocation state are transactional. Initial admin bootstrap remains separate.

### ADR — V8.3.7 production profitability
The read-only reports slice combines approved estimates, immutable time-entry rates/costs, latest planning override, currently eligible assignment and effective cost rate, and existing invoice line snapshots. Queries are tenant-qualified and results client-filtered using only finance-capable manager grants. This is a lifetime operational forecast, not recognized revenue, payment status, tax accounting or SaaS unit economics. Forecast cost is an assumption based on the current developer; actuals never change after a new rate version. The complete aggregate forecast is null if any grouped job is commercially or financially incomplete. No schema migration; the prior SQLite database remains compatible. Exports share the identical scoped query used for the screen and explicit columns. Rate management is separately restricted to unrestricted finance managers.

### V8.3.8 generation vertical slice

`generation.js` validates the job state and schema, resolves immutable template revisions and client assets, generates the exact required matrix through `generation-renderer.js` or the retained Studio renderer, applies existing package QA and commits via the shared creative-version transaction. Migration 012 persists immutable normalized input and per-variant source/hash snapshots, usage and audit. Preview uses short-lived actor/job/version-scoped in-memory bytes with restrictive CSP and no external network. Master generation precedes normal approval; candidate generation copies exact approved master artifacts. The initial renderer is deliberately native/synchronous/bounded; a durable queue and provider module contracts are separate decisions.
