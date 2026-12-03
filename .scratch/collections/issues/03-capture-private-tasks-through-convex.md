# 03: Capture Private Tasks through Convex

**What to build:** A signed-in User receives a protected Private Collection and can create and view its Tasks through live Convex queries. Introduce this as an opt-in development path while the existing Task workflow remains usable until the approved cutover. Each Task has exactly one Collection; there are no dual writes between backends.

**Blocked by:** 02: Provide Convex access and Clerk development settings.

**Status:** done

- [x] Use the account and development configuration handed off in ticket 02. Install and initialize the Convex integration without replacing the existing application with a starter template or changing existing Clerk identities.
- [x] Clerk-authenticated browser subscriptions and server-rendered reads use the matching Convex authentication configuration. Unauthenticated requests cannot read or create Tasks; the existing test-auth shortcut is not trusted by Convex.
- [x] Provision exactly one Private Collection per User, including after concurrent requests or retries. It cannot be shared, renamed, or deleted.
- [x] A User can create an Active Task with a required Title and optional Note and Due Date, and see it in Tasks. Maintain Created Date and Modified Date and preserve existing validation rules.
- [x] Changes appear in another connected session for the same User without a manual refresh. Handle initial loading and failed reads without exposing another User's data.
- [x] Derive the actor from verified authentication. Authorize Task access through its actual Collection; client-supplied User or Task IDs cannot bypass access checks.
- [x] Sign-out or identity switching clears the previous User's Task data. Server-rendered data and caches remain isolated between requests and Users.
- [x] Keep the current libSQL workflow and its data intact until cutover. Make selection of the development path explicit at the backend integration boundary; never combine results or silently switch write targets.
- [x] Tests cover authenticated capture, invalid inputs, live updates, repeated Private provisioning, and cross-User isolation. Record which setup-guide steps were completed and whether the chosen query integration requires revisiting the existing client-state ADR.

## Comments

### 2026-12-02 completion

Setup guide steps 1 and 2 used the cloud development deployment `wary-sandpiper-65` and the existing Clerk development issuer from issue 02. Step 3 added the route loader, session-scoped live queries, and opt-in `VITE_TODO_BY_AI_TASK_BACKEND=convex`. The Convex CLI generated types and pushed the schema and functions to the cloud development deployment. Production setup belongs to the cutover issue.

The browser uses Convex's native paginated query hook. Server renders use a request-scoped Convex HTTP client with the Clerk token. [ADR 0001](../../../docs/adr/0001-defer-tanstack-query.md) still applies.

The Convex function suite covers validation, provisioning, access, and pagination. The browser test used real Clerk development sessions and a disposable local Convex database to verify live updates, SSR isolation, and signing out and back in as another User. The default libSQL browser suite also passed. See the [setup guide](../../../docs/setup/convex.md#verify-after-implementation) for both commands.
