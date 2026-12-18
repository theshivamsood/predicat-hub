# V8.3.4 — Automated QA and ACC validation
Application version 1.0.4. No new dependencies, no Docker required. Editor development remains deferred.

## Product-owner workflow
- Tenant administrators configure versioned QA target profiles in Workspace settings. A new job selects one to five targets and freezes their exact configurations. Editing a target does not rewrite existing jobs.
- Automatic upload QA checks local package references, expanded weight, dimensions and HTML metadata, configured click identifiers, classic JS syntax, fallback dimensions and safety rules. Hardcoded dates and layout heuristics are warnings, not certifications.
- Optional browser QA executes the immutable variant in a standalone local Chromium context with intercepted synthetic-origin requests, sandbox and restricted resources. It records errors, image decoding, overflow, safe-zone warnings and initial/final PNG evidence. View or rerun the report without touching source bytes. Set a simulated UTC time for exploratory runs; these do not replace the required live run.
- Each candidate requires individual ACC evidence for every selected target, language and format (including the master-language creative). Studio staff record actual external test links and outcomes. Latest failure blocks progress until retested successfully. Final approval atomically verifies the latest evidence, QA readiness, exact hash and release lock.
- Legacy jobs preserve the prior aggregate ACC path until variant evidence exists. Existing artifacts, approvals and releases are unaffected by migration 008. Newly created and duplicated jobs require a complete matrix.

## Limits
HUB is a baseline internal profile. Enter verified external specifications yourselves. Size limits are expanded bytes, not compressed transfer weights; safe-zone warnings are heuristic and not a visual compliance guarantee. Browser QA is on demand, not a phase-boundary automation suite. It runs only in local development/demo with approved Chrome or Edge, and production execution remains disabled pending hardened separate infrastructure. No external ACC service is called automatically; users record evidence. Windows corporate policy and installation were not tested.

## Next
V8.3.5: versioned delivery profiles, target-specific release packaging and fallbacks. Editor stays last.
