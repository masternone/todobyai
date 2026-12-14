# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Register

product

## Users

Todo by AI is for individuals managing private Tasks and people working together in shared Collections. The initial shared workflow is a family grocery list.

The Convex workflow includes Collection management and sharing. The [Collections PRD](.scratch/collections/PRD.md) tracks the remaining work.

The primary job is to capture intended work, review what needs attention, and move Tasks through Active, Completed, and Archived states.

## Product Purpose

Todo by AI helps people decide, organize, and complete their intended work, individually or together. It is also an exercise in building software through AI-assisted coding. Success means useful everyday Task capture and review, with changes that remain easy to understand, test, and iterate.

## Operating context

The public Splash Page provides sign-in and sign-up. Signed-in Users manage Tasks across their accessible Collections in Tasks and Archive. Clerk provides User identity and sessions. The Convex workflow provides Task storage, operations, and live updates. [Clerk identity decision](docs/adr/0002-use-clerk-for-user-identity.md) · [Convex storage decision](docs/adr/0005-use-convex-for-task-storage-and-realtime.md)

## Capabilities and constraints

- A Task has a required Title and optional Note and Due Date. Created Date and Modified Date are maintained by the app.
- New Tasks are Active. Users can complete, reactivate, archive, and restore Tasks. Archived Tasks return to Active when restored.
- Tasks shows Active Tasks and an optional Completed Section. Archive holds Archived Tasks separately.
- Each Task belongs to exactly one Collection. Task creation requires a single Collection selection, defaulting to Private.
- Every User receives a permanently private Collection named Private, which cannot be shared, renamed, or deleted. Existing Tasks migrate there without losing data or privacy.
- Owners manage membership and Collection names. All Members can perform every Task action, and a Task has the same fields, behavior, and Task State for everyone.
- Owners add existing Users by entering a complete verified email address. Collection membership sends no invitation email and has no user search or acceptance step.
- Manage Collections is a signed-in page at `/collections`, immediately before Tasks in navigation. Creation controls sit above the list. Each shared Collection has a Members action. Owners can also rename it. The Members dialog shows the roster and lets Owners add or remove Members, transfer ownership, or delete the Collection.
- Creating or renaming a Collection and adding a Member use in-app confirmation toasts. Errors stay with the affected controls.
- Each Task displays a Collection badge with Owner information available on hover, keyboard focus, or touch.
- Task Filters include All, Past Due, and Due Today. A separate Collection Filter defaults to All Collections and can select one Collection in Tasks and Archive.
- Task Sort options include Newest, Oldest, Recently Modified, By Due Date, and By Collection. By Collection orders Collection names A–Z, then Newest within each Collection. The Completed Section uses Recently Modified, except that By Collection groups it by Collection name and then Recently Modified.
- Delete requires confirmation and permanently removes the Task from the User's accessible Tasks.
- Confirm removal, leaving, ownership transfer, and Collection deletion in the app. Leaving or removing a Member preserves Tasks. Transferring ownership keeps the previous Owner as a Member. Deleting a non-Private Collection permanently removes all its Tasks for everyone, even when the Owner is its only Member.
- [External identity deletion](docs/adr/0007-preserve-collections-after-owner-identity-deletion.md) preserves every Collection and Task. Once Convex processes Clerk's signed event, the deleted account loses access even with an older token. Remaining Members keep their Task access. Owner actions wait for manual recovery. Private and Collections without surviving Members remain inaccessible.
- Stale revisions are rejected for edits, Task State changes, moves, and deletion. Preserve unsaved drafts after remote changes or deletion; clear Task data when access is revoked.
- Changes require connectivity. During disconnection the last loaded list remains visible and is marked stale.

Use the terminology and definitions in `CONTEXT.md` when naming product concepts. For web controls, preserve accessible native behavior and prefer progressive enhancement, as required by `AGENTS.md`.

## Brand Personality

Practical, clear, experimental. The tone should feel like a capable personal tool with a visible maker spirit: direct labels, calm feedback, and enough character to acknowledge that the app is being built through AI collaboration.

## Anti-references

Do not make this feel like a dense power-user tool. Avoid command-center dashboards, crowded control surfaces, buried settings, excessive keyboard-centric affordances, and todo-app maximalism where every task becomes metadata.

## Design Principles

1. Keep the task visible: controls should support capture, review, completion, and archive without competing with the list.
2. Make AI collaboration legible: the product can acknowledge its AI-built nature through clear structure and thoughtful defaults, not novelty UI.
3. Prefer calm usefulness over density: add capability only when it preserves the feeling of a personal todo list.
4. Use familiar product patterns well: buttons, filters, edit states, and navigation should feel trustworthy before they feel inventive.
5. Leave room for iteration: the interface and code should stay easy to extend through future prompts.

## Accessibility & Inclusion

Target practical WCAG AA behavior: visible focus states, sufficient contrast, keyboard-reachable controls, readable labels, reduced-motion-friendly transitions, and no reliance on color alone for task state. Owner information shown by Collection badge tooltips must be available without hover.
