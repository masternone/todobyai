# 08: Move Tasks between accessible Collections

**What to build:** A Member can move a Task, including a Private Task, into another Collection they can access. The same Task keeps its content and Task State, while visibility and permission follow its new Collection.

**Blocked by:** 07: Share a Collection by adding an existing User.

**Status:** ready-for-agent

- [ ] Provide an accessible way to change the Collection of a Task in Tasks and Archive. Offer only eligible destinations the current User can access and distinguish duplicate Collection names by Owner identity.
- [ ] Each successful move leaves the Task in exactly one Collection. Preserve its identity, existing fields, and Task State; do not implement movement as a copy that leaves a second Task behind.
- [ ] In one atomic operation, check current access to both source and destination, verify the Task's current Collection and revision, and commit its new Collection and revision.
- [ ] A stale move, deleted destination, revoked source access, or revoked destination access fails safely with a clear result and no partial movement.
- [ ] Source Members without destination access stop receiving the moved Task. Destination Members see it through live queries. Former access to the source never authorizes a later edit to the moved Task.
- [ ] Support moves to and from the User's own Private Collection. Another User's Private Collection cannot become a destination.
- [ ] Update badges, counts, and currently visible sections from authoritative results. If a move removes the Task from a current view, explain its destination without changing personal display controls unexpectedly.
- [ ] Tests cover every Task State, Private-to-shared and shared-to-Private movement, shared Collections with different memberships, stale revisions, concurrent access removal, and direct attempts to move into an inaccessible Collection.
