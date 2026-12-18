# Production workflow — V8.2

Job snapshot fixes production contract, workflow family, required languages/formats/targets, revision policy and estimate version. Master explicitly selected from configured required languages (FR/NL/DE/EN examples). UI locale independent.

| Stage | Required action and guard |
|---|---|
| Brief | Scoped customer request, studio on behalf, or internal job; structured brief, assignees, deadlines, quote |
| Estimate | Authorized ordering role approves exact revision; no force or admin bypass |
| Production | Assigned permitted studio uploads immutable candidate; quarantine and QA |
| Preview | QA passed, explicit version-scoped sharing |
| Agency review | Three-party only by default: ordering customer approves for sharing, moderates final feedback and dispatches accepted batches; corrected master returns through agency |
| Master approval | Authorized final/ordering reviewer approves exact master; pending moderation (where applicable) and unresolved accepted work block |
| Localization | Complete required language/format variants, preserve approved master hash; single language skips translation only |
| ACC | Required target/environment test evidence, final candidate complete and QA passed; authorized final ACC approval distinct from master |
| Lock | SQL approval and intent, verify/protect Blob, then Locked; retry failed intent; no manual lock bypass |
| Delivery | Verified target ZIPs and fallbacks from locked version only; HUB source of truth; explicit scoped sharing |
| Closure | Record delivery and hours; correction creates new version/release, never overwrites approved history |

Direct workflow excludes artificial intermediary gates by default. Three-party requires agency review and moderation. Contract may require additional agency gates, never skip estimate/master/ACC. Master-changing corrections restart applicable creative gates; variant-only repeats QA/ACC. Comments anchored to version/format/language with independent visibility, moderation, dispatch and resolution. Studio can read pending end-client feedback but cannot act until accepted/dispatched. Studio chooses internal, studio+ordering, all authorized; ordering chooses studio+ordering or all authorized; end client all authorized. Rejected feedback stays historical. Group dispatched eligible customer changes into contractual rounds; production defects never counted/charged. Supplement preapproval configurable; invoice approved billable amounts only. Reclassification audited. Operational Kanban drag calls same server command; all approvals/delivery/closure explicit; lock automatic. Stale state rejects without side effects.


Stored states, transitions, Direct family, drag rules and revision accounting: WORKFLOW_STATES_V8_2.md (binding).


## V8.2 additions

BR-36..43: mandatory estimate SoD per policy; approved prospective amendments never rewrite history; calendar and production SLA are independent of go-live; recurrence creates independent Brief. See POLICIES_V8_2.md.
