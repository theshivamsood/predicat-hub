# Product-owner PDF priorities — V8.3.8

The five product-owner PDFs are the functional priority, not the order of the 219-ticket implementation pack. This matrix records incremental coverage, not product-owner sign-off.

| PDF / workflow | Current coverage | Next acceptance work |
|---|---|---|
| Carnet projet, account and agency organization; User journey, absence/passover | Personal/team dashboard, colleague read-only, permanent account handover with reason and immutable history, bounded temporary substitute, scoped notifications. | Multiple simultaneous account assignees, bulk handovers, formal absence acceptance and email delivery. |
| Dashboard Liste / Tableau / Calendrier | Filtered list, board and calendar, account/developer/client/product/type/status, deadline date presets, grouping, expand/collapse, saved per-workspace filters, CSV/XLSX. | Complete pipeline grouping and exports matching every PDF column, pagination for very large teams. |
| Carnet projet, briefing and production | Existing brief, estimates, explicit roles and assignment, one primary account, separate direct/agency gates, versioned job defaults. | Typed/custom brief templates and contractual amendments. |
| Carnet projet and User journey, preview and feedback | Sandboxed HTML preview, version sharing and moderation; matching-variant wipe comparison, hash diff, timezone-aware temporary date simulation, direct pins with optional simulation context, filtered feedback, adjustable visual safe-zone guide; approval locks preserved. | Formal product/platform safe-zone definitions, separate preview host, cross-browser/legacy time compatibility, automated phase-boundary scenarios and legacy browser coverage. |
| Carnet projet, QA and ACC | Versioned tenant QA profiles, automated static package/asset checks, local browser runs with screenshot evidence and configurable safe-zone warnings, manual ACC per target/language/format with immutable retests and approval gates. | Actual platform specifications, external integration, automated phase-boundary tests and hardened production browser worker. |
| Carnet projet, delivery | Frozen target-specific ZIP/folder plans and naming, upload or live-QA generated fallbacks, per-file/manifest/ZIP checksums, verified target/bundle download, export history and revocable end-client access. | External AEM/ad-server fixtures, approved target-specific adapters, background exports and legacy import. |
| Production planning and workload | Weekly/monthly workload, calendar and holidays, individual availability, versioned job forecast and risk flags, authorized reassignment, approved estimates versus actuals. | Resource booking/optimization, multiple developers per job, historical capacity reconstruction, large-team load tests. |
| Carnet projet, profitability and financial controlling | Lifetime job financials, client/campaign summaries, estimates vs all actual effort, rate snapshots, separate approved value, invoice state and forecast contribution, internal scoped CSV/XLSX. | Period-specific reporting, actual accounting/forfaits/adjustments, external accounting acceptance; labor only. |
| Automated creative generation (user priority; V8.3 R4) | Job-level preset and exact existing template generation, explicit localized format matrix, client assets, dated phases/countdowns, isolated preview and immutable provenance; normal QA/review retained. | Drawbreak, approved feed/fallback, recurring asset switches, general module SDK, durable batches and platform acceptance. |
| Carnet projet, alerts and reporting | In-app notifications, coverage redirection, approaching (two working days) and missed delivery deadline alerts, filtered spreadsheet job export. | Email/digest, configurable alert thresholds/times, cross-client realtime updates, monthly workload reporting and client-specific exports. |

The primary account remains responsible during temporary coverage and retains command rights. A substitute receives only jobs already readable under their current scoped grants. No new role grant is created. Coverage is inclusive, uses a saved timezone, and automatically ceases at period end or cancellation. Prior notifications and already-recorded approvals are not reassigned. New notifications are delivered in-app, with substitute attribution. Existing seeded databases do not automatically gain the new demo colleague. An administrator may create an eligible account without resetting existing data.

The job export follows server-side filters and authorization, and includes internal production financial measures only on manager-authorized rows. Logged billable time is uncapped and is not an invoice amount. Date presets are deadline-based. The XLSX file uses real Office Open XML, and CSV protects leading spreadsheet formula characters.

## Revised delivery priority

1. V8.3.3 creative review and feedback (implemented baseline).
2. V8.3.4 automated QA and ACC validation, including platform profiles and repeatable local browser evidence (implemented baseline).
3. V8.3.5 locked target-specific delivery/packaging and fallbacks (implemented baseline).
4. V8.3.6 workflow guidance and capacity forecasting (implemented baseline); V8.3.6.1 shareable page routes and navigation (routing patch).
5. V8.3.7 profitability and financial controlling (implemented baseline).
6. V8.3.8 automated creative generation (implemented baseline, priority moved ahead of remaining billing by user).
7. V8.3.9 proposed generation extensions: drawbreak and approved feed/fallback, recurring asset switches, reusable module composition and batch robustness. Confirm product rules and provider fixtures first.
8. Remaining period/client billing, custom reporting and invoicing; then collaboration/email and operations improvements.
9. **Creative editor last, nice-to-have**; retain the previously shipped draft editor without expansion. Release names are a proposed sequence, not full acceptance commitments.
