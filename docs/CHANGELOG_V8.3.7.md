# V8.3.7 — Implementation-aligned backlog and production profitability

- Preserves the 219 original ticket IDs and historical requirements; current workbook adds a native-platform ticket tracker, technical acceptance direction, delivery roadmap and calculated coverage summary.
- Production Manager → Profitability: lifetime financials by job, summarized by client or campaign; client/campaign/status filters and shareable URLs; direct job drilldown; filtered CSV and numeric XLSX exports.
- Approved commercial value is the current approved estimate plus approved supplements, not booked revenue. Actual labor cost uses all work including nonbillable time, with immutable logged cost-rate snapshots. Logged billable value (uncapped), draft invoice and approved/closed invoice snapshots are separate.
- Remaining effort comes from the current planning override or approved minutes less actuals, floored at zero. Future labor cost uses the currently effective cost rate for the assigned eligible developer. Forecast contribution = approved value minus projected labor cost. Margin is contribution divided by approved value; zero value, cancelled/unapproved scope, completed estimated work with no actual time, or unknown cost produces an unavailable margin, never a false 100%.
- Group totals show unavailable forecast contribution when any job is not forecastable; issues identify missing budget/rate or effort overrun. Invoice value less recorded cost is an internal comparison, not recognized accounting profit.
- Access is limited to Production Manager grants within the workspace finance capability, tenant and client scope. Rate card listing/creation requires a workspace-wide Production Manager finance grant; scoped managers can still see the scoped job report.
- No database schema change or reset. No Docker requirement. Creative Studio/Editor unchanged.

## Next
V8.3.8 period-based and custom client financial exports, commercial adjustments/forfait rules, production billing reconciliation and closure. Then collaboration/email, operational hardening and provider integrations. Editor expansion last.
