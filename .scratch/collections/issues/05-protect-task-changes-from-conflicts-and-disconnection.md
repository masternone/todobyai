# 05: Protect Task changes from conflicts and disconnection

**What to build:** Users cannot silently replace newer Task changes by saving an older draft or acting from an older view. Their typed work survives remote updates or deletion, and disconnected Users can read the last loaded list without making offline changes.

**Blocked by:** 04: Complete the Private Task workflow on Convex.

**Status:** done

- [x] Every edit, Task State change, and Task deletion carries the version the User acted on. Check it against current data and advance the revision atomically with an accepted change; a separate read followed by an unconditional write is insufficient.
- [x] Reject stale actions with an explanation of what changed. Do not automatically merge fields, silently overwrite newer changes, or use Modified Date as an assumed unique revision.
- [x] Preserve unsaved Title, Note, and Due Date drafts when live query results change. Show the current Task alongside a recovery path so the User can reconcile before resubmitting.
- [x] If another session deletes the edited Task or changes its Task State so it leaves the current surface, preserve typed text and explain the situation without automatically recreating the Task.
- [x] Rejected or failed commands do not look successful and do not roll back unrelated newer data. Keep loading, pending, and error states distinguishable.
- [x] Disable changes when disconnected and retain the last loaded list with a visible stale-data indicator. Do not introduce durable offline editing or an offline command queue.
- [x] On reconnect, obtain current authorized data without discarding a draft. Distinguish an in-flight operation with an unknown result from a confirmed saved change.
- [x] Sign-out or an authorization denial clears protected Task data and stops further actions, rather than treating revoked access as an ordinary edit conflict.
- [x] Two-session tests exercise stale field edits, completion, archiving, restoration, and deletion, plus remote deletion during editing and disconnection/reconnection. The same version-checking contract must be reusable by subsequent Task movement.

## Comments

### 2026-12-03 completion

Convex Task edits, Task State changes, and deletion require the revision shown to the User. Authorization and revision checks run inside the mutation that changes the Task. Existing records begin at revision zero without a backfill. The shared revision helper is available for subsequent movement between Collections.

The native Edit Task dialog owns its draft independently of list rows. A live authorized read shows the current Task after remote changes, including changes that remove it from the current surface. The User must review the current values before resubmitting a preserved draft. Remote deletion retains the draft for copying and disables Save.

Disconnected sessions retain their last loaded list, disable changes, and show a stale-data message inside open dialogs too. Reconnection refreshes subscriptions before changes resume. Commands already in flight remain unconfirmed until their result arrives. Sign-out and authorization denial remove protected data and controls.

Validation passed with 56 unit tests, the 29-test libSQL browser suite, and the two-session Convex browser test using real Clerk development sessions against a disposable local deployment. Coverage includes stale field and Task State actions, stale deletion, simultaneous commands, legacy revisions, authorization denial, draft recovery after remote deletion, disconnection and reconnection, and an interrupted create response without duplication. Type checks, lint, formatting, and the production build passed. Backend functions synced to the development deployment wary-sandpiper-65.
