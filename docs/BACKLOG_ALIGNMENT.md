# Current implementation baseline — V8.3.8

The original V8.3 workbook is a historical specification, including owner rules, original AC and draft BDD. The implementation tracker ties every original ID to the actual repository, not a declaration of full acceptance. The current delivery sequence follows the five product-owner PDFs. No mandatory Docker, no Editor expansion before the production/operations workflow.

| Legacy design | Current baseline | Verification / remaining obligation |
|---|---|---|
| .NET and EF Core | Node.js 24+ ES modules; Express 5; feature slices; direct parameterized SQL with node:sqlite | npm ci, npm run check, npm test; exact legacy .NET criteria are historical |
| Azure SQL Server | Real native SQLite, migrations 001–012, composite tenant keys, optimistic job integer versions, money in EUR integer cents | Integration tests on isolated temporary SQLite files; review complete ERD and concurrency/security; no claim of SQL Server equivalence |
| React SPA | Native ES module HTML/CSS/JS SPA served by Express, canonical workspace/job paths and navigation | npm run test:browser in Chromium; accessibility and localization review pending |
| Azure Blob / Service Bus / Container Apps | Local database BLOBs, in-process bounded worker, streamed ZIP, local persistent storage; optional deployment containers only | Remote storage, multi-instance worker/outbox, cloud topology and production hardening separate future decisions |
| Managed identity / SSO | Demo password login for local exploration; production OIDC configuration and signed sessions, scoped membership and license gates | Real external IdP and deployment acceptance required; not certified |
| .NET/xUnit/Gherkin | node:test, HTTP integration tests, Playwright-core browser smoke; npm scripts and traceability | Exact mapping of all 1,217 historical BDD scenarios still requires review |
| Fixed role assumptions | Versioned workspace permission matrix with fixed role ceilings, license + scope; separate invitations/team/access | Join creates inactive-access Free member (no grants); assignment occurs subsequently; automated invitation email pending |
| Original editor-first parallel tracks | Creative review/upload, QA, capacity and financial-control baseline; automated generation now takes priority over remaining billing | Existing draft Studio retained; Editor last, nice-to-have |

Financial controlling is **production job** economics, not SaaS subscription profitability (SAAS-16-02). Approved estimates are contracted commercial value/cap, not recognized or collected revenue. Existing accounting and enterprise acceptance gaps remain. See docs/backlog-traceability.csv and docs/PO_PRIORITY_MATRIX.md.

Generation now integrates with job versions and review gates rather than requiring the Editor. Native presets and exact Studio revisions generate explicit localized HTML5 batches; immutable source configuration and hashes are persisted. Original generator integration and full module acceptance remain outstanding.

## Current acceptance policy

- CORE_IMPLEMENTED = working core behavior, not all original criteria passed.
- PARTIAL = some behavior implemented, identified gaps remain.
- NOT_IMPLEMENTED = no equivalent behavior verified.
- EXTERNAL_VALIDATION_REQUIRED = relies on an external party, provider or formal validation.
- Original approval decisions and business rules remain authoritative. Stack-specific checks must be translated to the native implementation. Never mark a ticket Done merely from a count of tests.
