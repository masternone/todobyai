# 04: Complete the Private Task workflow on Convex

**What to build:** Users of the Convex development path can perform the complete existing Task workflow in Private, including editing, completion, Archive, and permanent deletion. This slice preserves the app's current behavior before shared Collections are introduced.

**Blocked by:** 03: Capture Private Tasks through Convex.

**Status:** ready-for-agent

- [ ] Edit Title, Note, and Due Date in every Task State. Created Date stays fixed, and Modified Date follows existing change semantics.
- [ ] Support Active to Completed or Archived, Completed to Active or Archived, and Archived to Active. Reject unsupported transitions, including Archived directly to Completed.
- [ ] Tasks prominently shows Active Tasks and optionally its Completed Section. Archive separately shows Archived Tasks and supports restoring them to Active.
- [ ] Preserve All, Past Due, and Due Today Task Filters and the existing Newest, Oldest, Recently Modified, and By Due Date sorts. Completed Tasks remain ordered by Recently Modified.
- [ ] Permanent Task deletion requires confirmation and works in every Task State. A failed action is shown clearly and is not presented as saved.
- [ ] Each mutation checks current access and validates and changes the Task atomically. Editing Task fields cannot accidentally reverse a concurrent Task State change through replacement of unrelated fields.
- [ ] Successful changes update connected views without manual refresh while preserving current empty, loading, pending, and error behavior.
- [ ] Automated coverage exercises every allowed and forbidden Task State transition, edits, confirmed deletion, date-sensitive filtering, ordering, and unauthorized reads and mutations.
- [ ] The existing backend remains usable until cutover, without sharing authoritative writes with the Convex path.
