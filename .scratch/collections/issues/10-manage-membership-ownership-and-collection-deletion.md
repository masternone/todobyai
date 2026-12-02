# 10: Manage membership, ownership, and Collection deletion

**What to build:** Owners can remove Members, transfer ownership, and delete non-Private Collections with confirmation. Members can leave without deleting shared Tasks. Access changes reach open sessions and stop unauthorized actions.

**Blocked by:** 07: Share a Collection by adding an existing User.

**Status:** ready-for-agent

- [ ] Owners can remove Members at any time, and ordinary Members can leave through Collection management. Both operations preserve the Collection and its Tasks.
- [ ] An Owner must transfer ownership before leaving a Collection with other Members. Transfer to an eligible existing Member preserves exactly one Owner and leaves the previous Owner with ordinary Member access unless they leave.
- [ ] Preserve naming uniqueness for the receiving Owner during transfer. Explain a name conflict so it can be resolved before transfer; do not silently rename the Collection or grant multiple Owner roles.
- [ ] An Owner who is the only Member can delete the non-Private Collection instead of transferring ownership. Private cannot be shared, transferred to another User, renamed, left, or deleted through ordinary Collection actions.
- [ ] Collection deletion is Owner-only and requires confirmation identifying its name, Task count, and permanent deletion of all its Tasks. Handle changes during confirmation safely, requiring renewed confirmation when its material contents change.
- [ ] A confirmed deletion removes the Collection and its Tasks without leaving accessible orphaned records or permitting concurrent writes to recreate them. Failed deletion has a clear recoverable outcome.
- [ ] Check current authority when committing each operation. A Member removed before a Task command is ordered cannot complete that command using previously granted access.
- [ ] Removal, leaving, and deletion clear affected Task data and drafts from the cooperative client, stop subscriptions/actions, and remove the Collection from available choices. Already delivered information is not treated as remotely retractable.
- [ ] Tests use separate Member sessions to cover removal during editing, attempted post-removal writes, self-leaving, ownership transfer, duplicate-name transfer rejection, sole-Owner deletion, destructive confirmation, and all Private restrictions.
