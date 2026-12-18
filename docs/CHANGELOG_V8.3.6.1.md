# V8.3.6.1 — shareable page routes and browser history

A navigation-only patch on V8.3.6. No database schema changes, new packages or modifications to the creative approval flow.

- Browser addresses contain the active workspace and page, using stable resource UUIDs.
- Dashboard List/Board/Calendar and calendar month; job detail tabs (brief/estimate, creative preview, feedback, ACC/delivery, activity); selected preview version and language/format; feedback version/pair/status; planning week/month/date; timesheet month; saved Studio templates. All main sidebar pages and SaaS administration have distinct paths.
- Browser Back/Forward and refresh restore the selected route. Updating content in place does not add duplicate history entries.
- Top bar Copy link uses the clipboard when available; otherwise a selectable URL dialog is displayed.
- Direct access prompts for sign-in and restores the requested route after successful demo authentication. External OIDC return uses same-tab sessionStorage for a validated internal path; provider testing remains outstanding.
- Workspace membership, role, job and version access checks remain in force. A hidden or unshared creative version must not be substituted as though it were the requested version; the URL grants no access.
- Express sends the HTML shell for recognized navigation paths only; API, asset, preview and health routes retain existing semantics.
- Navigation state is distinct from filters/search text (existing personal preference), comparison/simulation, modal inputs and unsaved template edits. Reloading a saved template opens the last server-saved version.
- Intended for native Windows with Node.js 24 and SQLite; no Docker. Running on loopback is not a remote share service. Use the same accessible environment/host and port when sharing with colleagues.
