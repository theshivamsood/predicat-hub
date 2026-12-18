# Authorization contract — V8.3 (implementation proposal)

Normative rules: BR-08/09/11/23/24/25/32/34/36/37/38. Existing ROLES_V8_2.md and PERMISSIONS.md are retained. The following resolves the execution/grant distinction and defines testable decision ordering. It is not a complete reviewed endpoint-to-permission matrix or a deployed IAM configuration.

## Authorization sequence

1. Verify Entra External ID issuer + subject and token audience for authenticated operations. Email is never an identity key or membership proof. Protected application routes require a valid authenticated identity; public grant-scoped preview/download routes may use permitted anonymous or verified-recipient sessions (BR-25). Email-only verification does not create membership, seat or formal approval authority.
2. Resolve selected tenant context from an active membership or grant-scoped share session. Owner control plane is distinct; owner roles grant no implicit tenant content access. Resolve current lifecycle by reason, effective agreement, action and current instant; security suspension denies every new business preview/download immediately. No stale token or cache extends access.
3. Validate that the requested resource belongs to this tenant, and that all referenced related resources are tenant-scoped. Evaluate organization/client/campaign/job relationships from trusted persistence, never from untrusted claims or resource IDs alone. Inaccessible resources do not reveal existence.
4. Resolve active, effective scoped execution grants. Union applies only within each assignment's legitimate resource scope; consider revocations, expiry, explicit delegation and resource grants. Intersect with license tier and enabled module. Free is not a role. A paid tier cannot confer permissions. Field-level visibility applies consistently across detail, search, counts, exports and notifications.
5. Evaluate mandatory guards: workflow state, exact version, QA/ACC evidence, SoD, approved contract and ETag. Default strict estimate SoD denies self-approval even if two roles together confer prepare/approve. A flexible exception must be explicitly approved and in the applicable snapshot; still require the approval command. A mutable role cannot override this rule.
6. Deny by default. Audit privileged grant mutations, denials where required, approvals and security decisions without leaking sensitive content. Never rely on front-end visibility as the guard.

## Grant authority vs execution

Separate `RoleDefinitionVersion`, `RolePermission`, `RoleAssignment`, `GrantAuthorityAssignment`, and `TemporaryDelegation`. Each has tenant/resource scope and effective interval where applicable. Role version references must be immutable once used; new role versions do not silently elevate existing assignees. Authority records specify exactly which permission identifiers can be granted, permitted scope, valid interval, and explicit onward delegation rights if authorized. An administrator may assign `estimate.approve` within grant authority without personally executing estimate approval. Verify each effective permission for every affected user on create, edit, assignment, role-version migration, revoke and temporary delegation. Reject attempts to grant outside authority, self-escalate through role edits, include owner permissions, or grant incompatible paid capabilities to Free members. The administrative grantor's execution license is not automatically a grantable-permission catalog; recipient entitlement and grantor authority are independent checks. Bootstrap first administrator by explicit platform provisioning with auditable grant scope. Neither owner nor tenant admin can force an approval.

## Initial operation-to-permission matrix (draft)

The permission names are based on the V8.2 catalog; where a finer operation is required, the proposed names must be confirmed in slice review. No access is granted merely by this table. 'Free' means minimum capability; actual scope and all mandatory checks still apply.

| Operation | Execution permission | Minimum tier | Key invariant |
|---|---|---|---|
| Create customer request / edit brief | job.create, brief.edit | Free | active ordering scope; create independent Brief |
| Prepare/submit estimate | estimate.edit, estimate.submit | Basic | exact revision; approved terms |
| Approve estimate/supplement | estimate.approve, supplement.approve | Free | ordering scope and SoD; no bypass |
| Assign job member | job.assign | Basic | eligible member, current resource and delegation authority |
| Upload / publish creative | version.upload, version.publish | Basic | scoped job, required QA, no overwrite of published artifact |
| View version | version.view | Free | current authorized resource or share session |
| Comment / studio comment | comment, comment.studio | Free / Basic respectively | exact version, audience, authenticated identity |
| Moderate/dispatch feedback | moderation.decide, feedback.dispatch | Free | authorized ordering role and applicable ThreeParty gate |
| Approve exact master | master.approve | Free | appropriate workflow family, exact content, moderation guard |
| Manage ACC / upload variants | acc.manage, variants.upload | Basic | approved master, passing QA, exact candidate |
| Submit final candidate | job.submitFinal | Basic | all required formats/languages and evidence |
| Final ACC approval | acc.approve | Free | distinct approval, exact candidate, authenticated actor |
| Generate ZIP / deliver / reopen | export.run, job.deliver, job.reopen | Basic | Locked verified manifest or authorized new correction workflow |
| Download / share delivery | deliverable.download, deliverable.share | Free | revocable broker, separate share grant, current lifecycle |
| Timesheets and reporting | time.log, reports.view | Basic | scoped job and financial visibility |
| Draft/approve/export invoice | invoices.draft, invoices.approve, invoices.export | Basic | versioned approved amounts; external accounting authoritative |
| Manage users/roles/forms/policy | users.manage, roles.manage, forms.manage, policy.manage | Basic (template proposal) | independent explicit grant authority and policy restrictions |
| Studio, template publish, generation | studio.edit, template.publish, generation.run | Pro + module (R4) | no approval/QA bypass |

## Mandatory negative fixtures

- A token with a forged TenantId or foreign child ID never reads/writes tenant B, including lists/counts/search/exports and workers. A privileged owner without SupportGrant cannot read tenant content.
- An administrator granted only permission-assignment authority for Client A may assign an approval permission in A, but cannot execute it, grant in B, or edit an assigned role to elevate self. Role changes leave prior audit immutable.
- A Free member with a compatible explicit brief permission may create a request, irrespective of organization; an attempted paid production action is denied. A Pro member without module entitlement cannot run Studio generation.
- Strict SoD blocks the preparer of exact estimate revision even with combined roles; explicit approved flexible exception may record approval only under the current contract and ordering authority.
- An email-only verification session with the same address as a privileged member cannot gain authenticated privileges. An anonymous session cannot comment or approve. Tenant security suspension invalidates new asset/download requests even with an unexpired link; protected content is streamed without client-visible read SAS, and cached policy cannot bypass denial.
- A delegated grant expires at its effective end independent of scheduler. A commercial suspension follows action-specific configured restrictions; it does not become an unconditional global deny if read/export is contractually permitted.

Each operation must be expanded to actual endpoint/DTO, permission IDs, resource scope and complete positive/negative/failure matrix before Specification Ready. Required actual application tests remain unexecuted.
