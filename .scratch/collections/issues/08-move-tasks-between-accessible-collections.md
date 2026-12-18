# 08: Move Tasks between accessible Collections

**What to build:** A Member can move a Task, including a Private Task, into another Collection they can access. The same Task keeps its content and Task State, while visibility and permission follow its new Collection.

**Blocked by:** 07: Share a Collection by adding an existing User.

**Status:** done

- [x] Provide an accessible way to change the Collection of a Task in Tasks and Archive. Offer only eligible destinations the current User can access and distinguish duplicate Collection names by Owner identity.
- [x] Each successful move leaves the Task in exactly one Collection. Preserve its identity, existing fields, and Task State; do not implement movement as a copy that leaves a second Task behind.
- [x] In one atomic operation, check current access to both source and destination, verify the Task's current Collection and revision, and commit its new Collection and revision.
- [x] A stale move, deleted destination, revoked source access, or revoked destination access fails safely with a clear result and no partial movement.
- [x] Source Members without destination access stop receiving the moved Task. Destination Members see it through live queries. Former access to the source never authorizes a later edit to the moved Task.
- [x] Support moves to and from the User's own Private Collection. Another User's Private Collection cannot become a destination.
- [x] Update badges, counts, and currently visible sections from authoritative results. If a move removes the Task from a current view, explain its destination without changing personal display controls unexpectedly.
- [x] Tests cover every Task State, Private-to-shared and shared-to-Private movement, shared Collections with different memberships, stale revisions, concurrent access removal, and direct attempts to move into an inaccessible Collection.

## Comments

### 2026-12-10 completion

Tasks and Archive have a Move to Collection action. The native picker shows accessible destinations and identifies Owners when names repeat. A confirmation names the destination, and the live lists update the Task's badge, section count, and visibility. Convex commits the Collection and revision together after checking access and the expected source and revision. The Task keeps its identity, fields, dates, and Task State.

All 79 unit tests and 29 libSQL browser tests passed. The Convex browser workflow passed on a disposable local deployment with two Clerk development Users. It covered all three Task States, a concurrent edit, live visibility changes, and keyboard focus. The dialog was checked at 390px and desktop widths. Both TypeScript checks, lint, formatting, the build, and the UI detector passed.
