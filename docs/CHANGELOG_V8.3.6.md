# V8.3.6 — workflow guidance and production planning

## Workflow usability
- Job progress rail and contextual next action identify the actor who must continue, including the Production Manager's explicit start after estimate approval and developer assignment.
- Studio users see required creative slots and a dedicated upload button/drop target in Creative preview, including localization from the approved master. Existing previews, QA, immutable versions and approval gates are retained.
- Clear assignment names and milestone chronology validation.

## Production planning
- Production Managers have weekly and monthly developer workload views, calendar/holiday handling, individual weekly availability and date-specific overrides.
- Forecast approved total effort (plus supplements) or a documented independent plan override, subtract actual time already logged, and allocate future effort proportionally by available minutes.
- Show overloaded days, missing deadlines/assignment/estimate, invalid windows, overdue delivery and unallocated work. Planning is not automatic booking; no eligible slot means remaining effort stays unallocated.
- Adjust planning dates and budget, reassign using existing permission checks and adjust delivery deadlines with reason. Historical actuals remain attributed to original staff. Capacity/plan histories are append-only and edits are version-checked.
- Full workspace manager can manage availability; scoped managers see only authorized client demand.
- Migration 010 adds only planning history tables and immutable triggers; no reset required.
- Current calendar and latest availability are used, not as-of historical profiles; one current assigned developer per job; forecast range up to 366 days. No automatic optimization or multi-developer scheduling.

Native Windows/Node/SQLite setup remains unchanged; no new dependencies. The existing draft editor is unchanged. Next proposed increment: profitability, financial reconciliation and client-specific reporting/export, followed by notifications/collaboration.
