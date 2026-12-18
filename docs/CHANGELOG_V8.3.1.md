# V8.3.1 — Tenant production defaults and member administration

Implementation increment against the same approved V8.3 specification, not a new business-rule baseline.

## Included
- Configurable platform creative-language catalog copied to new tenant policy v1.
- Immutable tenant policy history: catalog, default creative languages, IANA timezone, included revision rounds; audit before/after, optimistic version check, explicit input validation.
- Job policy snapshot, optional stale-policy check at creation, no default master assumption, validated regional creative tags, server and UI validation of required language and format choices. Existing approvals and locked release rules remain unchanged.
- Full tenant-admin UI and API for assigned license changes and predefined role assignment and revocation without replacing a membership; organization/client scope, incompatible grants, duplicate role and self-escalation checks.
- Preference updates preserve unrelated saved preferences.
- Ordered migration 005, native Windows upgrade instructions and regression tests.

## Deliberate limits
- Policy snapshots express only the supported typed production defaults. Workflow/approval policy overrides, export profile catalogs, typed custom forms, contract amendments and general policy resolution still require implementation.
- Existing legacy records receive a synthetic v1 policy baseline; their original saved fields remain authoritative. New duplicates/recurring occurrences validate against the current catalog and may block if legacy languages were removed.
- Grant administration supports existing full tenant admin and predefined role templates only. Independent grant authority, custom roles, invitation redemption/SMTP, replacement admin assignment and paid-seat quota contracts remain.
- The previous full workflow suites are retained; this increment is not a production or V8.3 acceptance certification.

## Recommended next increment
Typed, versioned job briefing forms (CFG-001), including data validation and field visibility, followed by authorized custom-field search/export (CFG-002).
