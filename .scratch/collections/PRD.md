# Shared Collections

Status: ready-for-agent

The User confirmed the Collection design on 2026-12-02. The numbered issues track implementation progress.

## Purpose

Support a family sharing a grocery list through a Collection of ordinary Tasks. Tasks retain the same fields, Task States, and actions in every Collection.

## Tasks and Private Collections

- Each Task belongs to exactly one Collection at a time and has one shared Task State for everyone with access.
- Every User automatically receives a Collection named Private. Only that User can access it; it cannot be shared, renamed, or deleted.
- Existing Tasks migrate into their owning User's Private Collection while preserving their fields, Created Date, Modified Date, Task State, and privacy.
- Task creation requires a single Collection selection, defaulting to Private. Only accessible Collections are selectable.
- A User can move a Task between Collections they can access. Preserve its fields and Task State; access follows the destination Collection.
- Grocery-specific fields, assigned shoppers, recurring grocery items, attribution displays, and activity-history UI are outside this feature.

## Membership and ownership

- Any User can create multiple Collections and becomes the Owner of the Collections they create.
- Every Collection has one Owner. The Owner controls membership, naming, ownership transfer, and Collection deletion.
- All Members, including the Owner, can create, edit, complete, reactivate, archive, restore, move, and permanently delete Tasks. There is no view-only role.
- Membership is application-owned and stored in Convex. Clerk remains responsible for identity and sessions.
- An Owner adds an existing User by entering a complete email address. Resolve the matching verified email on the server and grant access using the stable Clerk User ID.
- There is no user directory, partial user search, emailed Collection invitation, or recipient acceptance step. The recipient must register first; addition grants access immediately.
- Owners may remove Members at any time. Members may leave. Removing or leaving changes access and preserves the Collection's Tasks.
- An Owner must transfer ownership before leaving a Collection with other Members. An Owner who is the sole Member may delete the non-Private Collection instead.
- Only the Owner may delete a non-Private Collection. Confirmation must identify its name and number of Tasks, and explain that the Collection and all its Tasks will be permanently deleted. The same action is available when the Owner is its sole Member.

## Collection management and naming

- Manage Collections has its own signed-in route at `/collections`. Its link sits immediately before Tasks and uses the same active navigation state as Tasks and Archive.
- Use the Tasks layout as the model. Put creation controls above a list with one bordered row per Collection. Load and display a Collection's roster in a modal after the User selects Members on its row. The modal also contains the Owner's Add Member form.
- Show in-app toasts for confirmed Collection creation, renaming, and Member additions. Use an informational toast if the User is already a Member. Show these membership toasts above the dialog and keep validation and action errors inline.
- Management includes creating Collections, renaming owned non-Private Collections, viewing membership, adding and removing Members, leaving, transferring ownership, and deleting owned non-Private Collections.
- Names must be nonempty. Only the Owner can rename a Collection.
- Reserve Private for the automatically provided Private Collection. An Owner cannot own multiple Collections with the same name; preserve that invariant during creation, renaming, and ownership transfer.
- Different Owners may have Collections with the same name. Collection identity and authorization must use stable IDs rather than names.
- Each Task in Tasks and Archive displays its Collection as a badge. Hovering the badge shows a tooltip identifying the Owner by email. Owner information must also be available to keyboard and touch users.
- Select choices must distinguish identically named Collections, using their Owner identity where needed. Collection ownership is separate from Task attribution; no creator/editor history is displayed.

## Tasks, Archive, filters, and sorting

- Tasks and Archive show Tasks across all accessible Collections by default. Preserve existing Active, Completed, and Archived surface rules.
- Add a Collection Filter select to both surfaces. It offers All Collections by default or one accessible Collection.
- In Tasks, apply the Collection Filter together with the existing All, Past Due, or Due Today Task Filter. The Collection Filter also limits the Completed Section.
- Task creation still defaults to Private when another Collection is filtered. Keep the selected filter and clearly confirm the Collection receiving a newly saved Task, including when that Task falls outside the current filter.
- Add By Collection to the existing Task Sort options in Tasks and Archive.
- By Collection orders Collection names A-Z, then Newest within each Collection for Active and Archived Tasks.
- In the Completed Section, By Collection orders Collection names A-Z, then Recently Modified within each Collection. Other Task Sort choices leave Completed Tasks ordered by Recently Modified.
- Filter and sort choices are personal display controls, not changes to shared Task data.
- Preserve accessible native selects and progressively enhance them in line with AGENTS.md and ADR 0003.

## Realtime, conflicts, and connectivity

- Use Convex reactive queries for automatic updates in an open, connected app. No separate app-managed polling, SSE, or socket distribution service is selected.
- Keep current Collection membership checks, Task validation, revision checks, and changes within atomic Convex mutations. Authenticate the actor independently of client input.
- Reject an edit based on an old Task revision. Preserve the unsaved draft and show current data so the User can reconcile; do not silently overwrite or automatically merge fields.
- Apply stale-revision protection to Task State changes, moves between Collections, and deletion as well as field edits. Explain a rejection and what changed.
- Preserve typed drafts if another Member changes or deletes the Task, without automatically recreating a deleted Task.
- If Collection access is revoked, clear its Task data from the cooperative client and stop further actions. Already delivered information cannot be recalled.
- Require connectivity for changes. While disconnected, retain the last loaded list with a visible stale-data indicator. Durable offline editing and an offline command queue are outside this feature.

## Deleted Owner identity and deferred administrator work

- The app currently has no account-deletion UI. A Clerk administrator can delete a User directly; Clerk deletion webhooks are asynchronous and cannot veto deletion.
- If an Owner's Clerk identity is deleted externally, preserve their Collections and Tasks.
- Remaining Members retain their existing Task access. Owner-only actions pause until ownership is manually reassigned.
- The deleted User's Private Collection and Collections with no surviving Members remain inaccessible pending manual cleanup.
- Do not automatically reassign ownership or delete records after identity deletion.
- When administrator actions are expanded, include orphaned-Collection recovery and cleanup. This follow-up is recorded in [the deferred administrator issue](./issues/01-admin-recovery-and-cleanup.md); a new administrator interface is outside this feature.

## Backend migration

- Migrate authoritative Task storage and operations from libSQL to Convex. Keep Clerk for sign-in and sessions.
- Start with the Convex Free plan considered in the interview. Usage is unmeasured; Free resource caps and paid Starter overages are distinct.
- Preserve existing Task data and privacy and plan the cutover so the old and new stores cannot accept divergent writes.
- Convex supplies reactive delivery and transaction machinery. The app still owns Collection authorization, revision-conflict behavior, draft handling, and the frontend hosting decision.
- Hosting setup, environment configuration, schema/index design, migration execution, and validation belong to implementation. No deployment or account setup has been performed during the interview.

## Acceptance criteria

- Migrated Users see all their previous Tasks in their own Private Collection and cannot access another User's Private Tasks.
- Owners can manage shared Collections and add existing Users by complete verified email without a directory or invitation email.
- Members see shared Task changes through live queries and can perform every authorized Task action, including moving Tasks only between accessible Collections.
- Tasks and Archive show Collection badges, accessible Owner information, the Collection Filter, and By Collection sorting with the defined Completed Section exception.
- Creation defaults to Private and remains understandable when the new Task is outside the current Collection Filter.
- Stale edits, state changes, moves, and deletions fail without losing unsaved drafts or replacing newer data.
- Removal of membership blocks further authorized access; removing a Member or losing an Owner identity does not delete the family's Tasks.
- Collection deletion is Owner-only, explicitly confirmed, and unavailable for Private.
- Disconnection shows stale data and does not present offline changes as saved.

## Design tree

All branches below are settled and confirmed. The decision frontier is empty.

- Family grocery workflow.
  - Collection is the canonical group; every Task belongs to one Collection.
    - Automatic, protected Private Collection and private-data migration.
    - Multiple owned Collections; membership-based Task movement.
    - Management button, required single selection, badges, and Owner tooltips.
      - Combined views, All Collections default, and intersecting filters.
      - By Collection ordering and the Completed Section exception.
      - Owner-only naming and uniqueness per Owner.
  - Owner manages membership; all Members have every Task action.
    - Exact-email addition of existing Users, no invitation emails.
    - Leaving, immediate removal, ownership transfer, confirmed deletion.
    - Preserve Collections after Owner identity deletion; future administrator cleanup note.
  - Tasks have unchanged domain behavior and one shared Task State.
    - No grocery-specific data or attribution history.
    - Convex storage, operations, and reactive updates.
      - Reject stale revisions for every Task-changing action and preserve drafts.
      - Online changes only; visibly stale list during disconnection.

## Decisions and research

- [Collection access boundary](../../docs/adr/0004-use-collections-as-task-access-boundary.md)
- [Convex backend and realtime](../../docs/adr/0005-use-convex-for-task-storage-and-realtime.md)
- [Application-owned membership](../../docs/adr/0006-manage-collection-membership-in-the-app.md)
- [Deleted Owner preservation](../../docs/adr/0007-preserve-collections-after-owner-identity-deletion.md)
- [Clerk invitation research](./clerk-invitations-research.md)
- [Update transport alternatives](./live-updates-research.md)
- [Convex fit, migration, and Free limits](./convex-research.md)
- [Convex setup and required values](../../docs/setup/convex.md)

## Implementation status

The opt-in Convex workflow supports shared Collections, live Task updates, conflict protection, and membership management. The [design guide](../../DESIGN.md#collection-management) covers row actions and confirmations. Handling deleted Clerk identities requires [webhook registration](../../docs/setup/convex.md#register-clerk-deletion-events) for each deployment.

libSQL remains the default until [migration and cutover](./issues/12-migrate-existing-tasks-and-complete-convex-cutover.md). [Administrator recovery and cleanup](./issues/01-admin-recovery-and-cleanup.md) remain separate follow-up work.
