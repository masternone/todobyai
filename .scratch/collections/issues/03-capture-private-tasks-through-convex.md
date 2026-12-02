# 03: Capture Private Tasks through Convex

**What to build:** A signed-in User receives a protected Private Collection and can create and view its Tasks through live Convex queries. Introduce this as an opt-in development path while the existing Task workflow remains usable until the approved cutover. Each Task has exactly one Collection; there are no dual writes between backends.

**Blocked by:** 02: Provide Convex access and Clerk development settings.

**Status:** ready-for-agent

- [ ] Use the account and development configuration handed off in ticket 02. Install and initialize the Convex integration without replacing the existing application with a starter template or changing existing Clerk identities.
- [ ] Clerk-authenticated browser subscriptions and server-rendered reads use the matching Convex authentication configuration. Unauthenticated requests cannot read or create Tasks; the existing test-auth shortcut is not trusted by Convex.
- [ ] Provision exactly one Private Collection per User, including after concurrent requests or retries. It cannot be shared, renamed, or deleted.
- [ ] A User can create an Active Task with a required Title and optional Note and Due Date, and see it in Tasks. Maintain Created Date and Modified Date and preserve existing validation rules.
- [ ] Changes appear in another connected session for the same User without a manual refresh. Handle initial loading and failed reads without exposing another User's data.
- [ ] Derive the actor from verified authentication. Authorize Task access through its actual Collection; client-supplied User or Task IDs cannot bypass access checks.
- [ ] Sign-out or identity switching clears the previous User's Task data. Server-rendered data and caches remain isolated between requests and Users.
- [ ] Keep the current libSQL workflow and its data intact until cutover. Make selection of the development path explicit at the backend integration boundary; never combine results or silently switch write targets.
- [ ] Tests cover authenticated capture, invalid inputs, live updates, repeated Private provisioning, and cross-User isolation. Record which setup-guide steps were completed and whether the chosen query integration requires revisiting the existing client-state ADR.
