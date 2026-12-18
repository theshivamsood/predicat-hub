# PREDICAT HUB implementation guidelines

- Preserve direct, feature-oriented vertical slices; group the routes, DTO validation, authorization, SQL and domain guards for a capability. Do not introduce generic repositories, UoW, CQRS libraries or additional architectural layers without a demonstrated need.
- V8.3 approved business rules are preserved in docs/reference. Technology ADRs in docs/ARCHITECTURE.md record the owner-authorized Node.js change. Never mark a ticket complete because a screen or endpoint exists; map its acceptance criteria to passing tests.
- Tenant ID and verified user membership must be resolved on every tenant access, including preview, file, worker and export paths. Enforce license and scope independently of roles. Owner admin remains separate.
- Never bypass approved estimate, exact creative review, complete ACC evidence, final approval or immutable release lock. All job mutations requiring concurrency must check If-Match. Add ordered migrations for DB changes; preserve already shipped migrations.
- Do not use demo fixtures in real environments. Do not invent external provider contracts, secrets, QA compliance evidence or test results.
- Run npm run check, npm test and npm run test:browser after changes. Update docs/backlog-traceability.csv and verification evidence when functional scope changes.

- Local development must run natively on Windows with Node.js 24 and SQLite. Docker is optional deployment material only; never require installing or using it locally. Keep versioned tenant policy history and existing job policy snapshots immutable.

- Product-owner functional priorities come from the five supplied PDFs. Use docs/PO_PRIORITY_MATRIX.md to choose next slices; the full V8.3 backlog remains a traceability and acceptance reference.

- Product priority: creative editor is a nice-to-have; do not extend it until the core product workflows are completed. User priority for V8.3.8 onward: automated creative generation ahead of remaining billing/reporting; preserve production review and QA gates. Retain regression checks for the existing editor.
