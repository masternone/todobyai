# 04: Complete the Private Task workflow on Convex

**What to build:** Users of the Convex development path can perform the complete existing Task workflow in Private, including editing, completion, Archive, and permanent deletion. This slice preserves the app's current behavior before shared Collections are introduced.

**Blocked by:** 03: Capture Private Tasks through Convex.

**Status:** done

- [x] Edit Title, Note, and Due Date in every Task State. Created Date stays fixed, and Modified Date follows existing change semantics.
- [x] Support Active to Completed or Archived, Completed to Active or Archived, and Archived to Active. Reject unsupported transitions, including Archived directly to Completed.
- [x] Tasks prominently shows Active Tasks and optionally its Completed Section. Archive separately shows Archived Tasks and supports restoring them to Active.
- [x] Preserve All, Past Due, and Due Today Task Filters and the existing Newest, Oldest, Recently Modified, and By Due Date sorts. Completed Tasks remain ordered by Recently Modified.
- [x] Permanent Task deletion requires confirmation and works in every Task State. A failed action is shown clearly and is not presented as saved.
- [x] Each mutation checks current access and validates and changes the Task atomically. Editing Task fields cannot accidentally reverse a concurrent Task State change through replacement of unrelated fields.
- [x] Successful changes update connected views without manual refresh while preserving current empty, loading, pending, and error behavior.
- [x] Automated coverage exercises every allowed and forbidden Task State transition, edits, confirmed deletion, date-sensitive filtering, ordering, and unauthorized reads and mutations.
- [x] The existing backend remains usable until cutover, without sharing authoritative writes with the Convex path.

## Comments

### 2026-12-03 completion

Tasks and Archive share the same controls in both backend modes. Convex updates appear in connected sessions, and its mutations authorize each Task through its Private Collection. The schema now accepts all three Task States and keeps the existing Task records.

The Convex functions synced to `wary-sandpiper-65`. The browser test passed with real Clerk development sessions and an isolated local Convex deployment. It covers the restored controls, cross-session updates, SSR isolation, and the error shown when another session deletes a Task first. The libSQL browser suite also passed.
