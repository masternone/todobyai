# 05: Protect Task changes from conflicts and disconnection

**What to build:** Users cannot silently replace newer Task changes by saving an older draft or acting from an older view. Their typed work survives remote updates or deletion, and disconnected Users can read the last loaded list without making offline changes.

**Blocked by:** 04: Complete the Private Task workflow on Convex.

**Status:** ready-for-agent

- [ ] Every edit, Task State change, and Task deletion carries the version the User acted on. Check it against current data and advance the revision atomically with an accepted change; a separate read followed by an unconditional write is insufficient.
- [ ] Reject stale actions with an explanation of what changed. Do not automatically merge fields, silently overwrite newer changes, or use Modified Date as an assumed unique revision.
- [ ] Preserve unsaved Title, Note, and Due Date drafts when live query results change. Show the current Task alongside a recovery path so the User can reconcile before resubmitting.
- [ ] If another session deletes the edited Task or changes its Task State so it leaves the current surface, preserve typed text and explain the situation without automatically recreating the Task.
- [ ] Rejected or failed commands do not look successful and do not roll back unrelated newer data. Keep loading, pending, and error states distinguishable.
- [ ] Disable changes when disconnected and retain the last loaded list with a visible stale-data indicator. Do not introduce durable offline editing or an offline command queue.
- [ ] On reconnect, obtain current authorized data without discarding a draft. Distinguish an in-flight operation with an unknown result from a confirmed saved change.
- [ ] Sign-out or an authorization denial clears protected Task data and stops further actions, rather than treating revoked access as an ordinary edit conflict.
- [ ] Two-session tests exercise stale field edits, completion, archiving, restoration, and deletion, plus remote deletion during editing and disconnection/reconnection. The same version-checking contract must be reusable by subsequent Task movement.
