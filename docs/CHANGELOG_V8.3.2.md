# V8.3.2 — Product owner workflow increment

- Account-specific personal/team dashboard and read-only peer access.
- Permanent handover with reason, optimistic concurrency and immutable history.
- Planned absence with eligible substitute selection, date-bound access, cancellation, notification attribution and automatic expiration without a scheduler.
- List, board and calendar filters: deadline presets, client/product, account, developer (studio), type/status, grouping; filtered CSV and XLSX.
- New creative/feedback indicator and per-user read state, deadline alerts running once per minute while the Node server is up.
- Additive migration 006. Existing jobs, approval and release records are preserved; historic assignment rows are seeded as initial migrated assignments, not reconstructed past transitions.
- Fresh demo includes Esther Laurent (`agency2@demo.test`) with shared eligible ordering-client scope.
- Native Node.js 24 and SQLite remain the local deployment model; no Docker and no new npm dependencies.
- Login/API failures show HTTP status and message where available.
- See PO_PRIORITY_MATRIX.md for remaining workflow gaps.
