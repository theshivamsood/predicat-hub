# Workflow states — V8.2 (binding; complements WORKFLOW_V8.md)

Restores the stored-state table that V8.0 left in historical/specs/WORKFLOW_V7.md, and adds the Direct family (BR-17), board drag rules (BR-20) and revision accounting (BR-18/BR-19).

## 1. Stored states and ThreeParty transitions
Use ten stored JobStatus values: Brief, InProgress, Preview, CustomerApproval, EndClientApproval, AccTest, FinalApproval, Locked, Delivered, Closed. Estimate status, dispatch status, lock operation and package operation are separate state, not independent mutable job-status shortcuts. A failed lock remains FinalApproval with pending/failed lock operation; never exportable. A new approved master starts localization in AccTest, final candidate submission moves to FinalApproval. Direct customer with no separate end-customer org holds explicit dual role grants: creative and ACC approvals remain separate; no bypass. Proposed direct-customer UI may collapse unnecessary sharing mechanics but must preserve separate recorded decisions.

| Action | From | Actor | Preconditions and outcome |
|---|---|---|---|
| Start | Brief | Studio | Assigned developer and exact approved estimate; InProgress. No force. |
| Publish master | InProgress | Studio | Processed immutable master; required QA pass; Preview. |
| Share master with ordering customer | Preview | Studio | Passing current QA; CustomerApproval. |
| Agency approves | CustomerApproval | Ordering customer | Exact master approval; remains until explicit final-customer share. |
| Agency requests changes | CustomerApproval | Ordering customer | Dispatch authorized batch; InProgress or awaiting supplement approval if required. |
| Share final customer | CustomerApproval | Ordering customer | Exact agency approval and grant; EndClientApproval. |
| Moderate | EndClientApproval | Ordering customer | Exact comment revision; accepted/rejected, audited. No direct task. |
| Dispatch | EndClientApproval | Ordering customer | No pending moderation; accepted batch; contract policy; revision round once; InProgress when authorized. |
| Approve master | EndClientApproval | End customer | Exact shared master, no pending moderation/unresolved accepted work; AccTest. |
| Publish variants | AccTest | Studio | Master fingerprint unchanged; required QA; remain AccTest. |
| Submit ACC candidate | AccTest | Studio | All required format/language pairs, QA and ACC evidence; FinalApproval. |
| ACC reject | FinalApproval | End customer | Classify correction and apply contract; variant-only -> AccTest; changed master -> InProgress then Preview and agency review. |
| ACC approve | FinalApproval | End customer | Exact candidate, QA/ACC evidence and approved unchanged master; persist approval+lock intent in SQL. |
| Verify lock | FinalApproval | System | Verify protected manifest/objects; Locked; retry idempotently if partial failure. |
| Deliver | Locked | Studio | Every required target package succeeded and verified; Delivered. |
| Close | Delivered | Studio | Record close and agreed closure fields; Closed; preserve download grants. |
| Reopen correction | Delivered/Closed | Authorized studio | Audited reason; new candidate and new required approvals; prior release remains immutable. |

| Board column | Stored statuses |
|---|---|
| In progress | Brief, InProgress |
| Preview tool | Preview, CustomerApproval, EndClientApproval |
| AEM testing | AccTest, FinalApproval |
| Package delivery | Locked |
| Delivered | Delivered, Closed (closed hidden unless requested) |

NextAction is derived from state and outstanding obligations: Brief with submitted estimate -> EstimateToApprove, otherwise ToBeDefined; InProgress -> FeedbackInProgress if authorized unresolved work, otherwise InProduction; Preview -> InProduction; CustomerApproval -> ToReview; EndClientApproval -> ToTriage if Pending otherwise ToReview; AccTest -> InProduction; FinalApproval -> ToApprove (or lock pending/failed once approval recorded); Locked -> ToDeliver; Delivered -> Approved; Closed -> Done. Waiting for you is viewer-specific and uses effective grants, assigned job/account/substitute and outstanding actions, including pending estimate/supplement decisions. Dashboard counters and drag/drop use same guards; no raw status write.


## 2. Direct family (no separate end customer; BR-17)
Same states; EndClientApproval is never used. Differences:
| Action | From | Actor | Outcome |
|---|---|---|---|
| Ordering customer approves master | CustomerApproval | OrderingCustomer (master.approve) | AccTest (this is the master approval) |
| Ordering customer requests changes | CustomerApproval | OrderingCustomer | Dispatch batch, InProgress; counted per BR-18/19 |
| ACC approve / reject | FinalApproval | User holding acc.approve for the job (same org allowed) | as ThreeParty |
Share-to-end-customer, moderation and dispatch-after-moderation endpoints return 409 job.guard_failed not_three_party. A contract may add an extra agency gate; none may remove estimate, master or ACC approval.

## 3. Board drag-and-drop (BR-20)
Operational cross-column drag: InProgress→Preview = publishMaster (QA pass). Brief→InProgress uses explicit Start Production within the same column. Everything else (estimate, share, approvals, ACC, deliver, close) uses explicit buttons. Final ACC approval triggers lock automatically; Locked is never a drop target. Drops call the same transition API with If-Match; on refusal the card returns to its column with the error.

## 4. Revision accounting (BR-18, BR-19)
RevisionAllowanceMode from the job snapshot: Shared (one counter for both loops), Separate (customer loop and end-customer loop counters), Unlimited. Operational round numbering is independent of allowance use. A dispatched batch consumes allowance only if at least one item is contract-eligible (CustomerChange, ScopeExtension or NewCreativeDirection); ProductionDefect-only batches never count and are never billed. Above the allowance, BR-02 applies (supplement; contract says whether work waits). Classification and reclassification store reason, actor, old/new class, timestamp and financial impact.
