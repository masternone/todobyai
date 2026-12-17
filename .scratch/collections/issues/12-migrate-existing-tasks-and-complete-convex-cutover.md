# 12: Migrate existing Tasks and complete the Convex cutover

**What to build:** Existing Users retain all their Tasks in their own protected Private Collection, and the complete app uses Convex as its sole authoritative backend. Complete the migration with a verified cutover so existing data and newly shared work cannot diverge between stores.

**Blocked by:** 08: Move Tasks between accessible Collections; 09: Filter and sort Tasks by Collection; 10: Manage membership, ownership, and Collection deletion; 11: Preserve Collections after an Owner identity is deleted.

**Status:** ready-for-human

- [x] Provide a repeatable migration and rehearse it on a copy of existing data before changing authoritative writes. Retain a recoverable source backup and document the target deployment and cutover procedure.
- [x] Map each existing owning Clerk User ID to exactly one separate Private Collection, reusing an already provisioned Private Collection when appropriate. Never merge Users because their emails or Collection names match.
- [x] Preserve Task identity or an explicit stable identity mapping, Title, Note, Due Date, Created Date, Modified Date, and Task State. Convex-generated creation metadata must not replace historical Created Dates.
- [x] Verify per-User Task counts, Task States, field values, and privacy before cutover. Migration retries do not duplicate Tasks, create extra Private Collections, or overwrite newer Convex changes silently.
- [ ] Prevent the old and new stores from accepting divergent authoritative writes during migration and cutover. Switch the complete Task workflow and all callers to Convex only after verification succeeds.
- [x] Remove active SQL-backed Task reads and writes and temporary development-backend selection after all callers migrate. Keep any source-reading tooling needed for controlled migration or recovery clearly separate from the live app.
- [ ] Configure and validate the matching production Clerk instance, Convex issuer, frontend build URL, server secrets, and any Clerk deletion webhook. Update setup documentation to reflect the implemented configuration and required human handoffs without exposing secrets.
- [x] Verify the full family workflow with separate Users: Private isolation, complete Task actions, exact-email sharing, live updates, destination selection, movement, badges/tooltips, filtering/sorting, membership lifecycle, and deleted-Owner preservation.
- [x] Verify stale-action rejection and draft preservation under concurrent sessions, access removal during editing, and disconnection/reconnection. Complete the repository's relevant automated checks and record outcomes.
- [x] Check resource usage for representative sessions against the Free plan and document operational recovery. Recovery must not silently direct Users to a stale legacy database after Convex has accepted new writes.
- [x] Demonstrate that the ordinary app no longer depends on the legacy database for successful reads or writes, and that the preserved migration source remains protected.

## Comments

2026-12-17: Rehearsed twice on a disposable local Convex backend at `http://127.0.0.1:3210` using a protected SQLite backup. Verified three Active Tasks for one Clerk owner and retained five pre-Clerk rows only in the backup. The retry preserved IDs. Two-owner tests cover all states, historical fields, isolation, rollback and conflicts after edits and deletions.

The app now uses Convex exclusively. Both TypeScript checks, lint, formatting, build, 82 automated tests and 17 Chromium tests passed. Browser tests used temporary Clerk development identities and an unusable SQL path. Signed webhook tests covered deleted Owners. The [runbook](../../../docs/setup/cutover.md) records usage and recovery.

Production remains pending. Confirm the production source and matching Clerk instance, select the target, register and verify signed webhook delivery, freeze legacy writers, repeat verification on the final snapshot and release the verified build. The configured cloud deployment is development. No hosted Task data was imported.
