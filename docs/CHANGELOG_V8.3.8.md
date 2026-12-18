# V8.3.8 — Automated creative generation

User priority: generation before remaining billing; the Editor remains last.

## First integrated generation release

- A job-level **Generate creatives** tab and action after estimate approval, developer assignment and production start.
- Two responsive HTML5 presets (Offer / Image-led), explicit localized copy, brand colors and client-scoped logo/hero assets. Dated phases switch copy and optionally visuals; countdowns use a UTC target and localized expiration message. Choose an exact saved Studio template revision for each required format if one already exists; no new Editor development.
- Preview a required format/language and a simulated UTC date before committing. Preview is draft-only, short-lived, authenticated, isolated, not a workflow version. Generated artifacts enter the existing QA, master review, localization, final review, ACC and delivery workflow.
- Generate all required master formats first. After master approval, generate all required non-master formats/languages and copy the approved master bytes unchanged into the candidate. A generated candidate is not an approval.
- Immutable generation run records (migration 012): schema/version, normalized configuration, source template revision per variant, exact inputs, asset SHA-256 and artifact hash, actor and timestamp. Clone an earlier configuration from this job or another authorized job of the same client without copying approvals. Generation usage and asset storage accounted for.
- Pro license, enabled Studio module, workspace creative-upload and studio permissions on the same scoped studio role, valid assignment and optimistic concurrency. No new role grants.
- Bounded synchronous batch: 30 generated variants, 8 MiB each, 32 MiB generated total; combined version 64 MiB maximum. Smaller brand assets recommended. No network calls or automatic translation.

## Remaining scope

No original legacy meta-generator code was provided. The built-in modules are native deterministic code, not a verified compatibility layer or general module SDK. Dated asset phases can represent explicitly configured monthly switches; recurring calendar rules remain pending. Feed/fallback, drawbreak, interactive/contextual/personalized display, optimization, independent provider approval, large async batches, automatic translation and additional output formats remain future work. Static image generation is not included; existing static upload remains available. No change to Editor scope.

See the tracker and the QA/ACC release gates. Local demo remains native Node.js + SQLite; no Docker requirement. Back up the database before upgrading.
