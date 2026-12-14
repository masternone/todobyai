# 11: Preserve Collections after an Owner identity is deleted

**What to build:** When Clerk reports an externally deleted Owner, the family keeps its shared Tasks and remaining Members' Task access. Owner-only actions pause pending manual recovery, and inaccessible Collections are retained for the future administrator cleanup work.

**Blocked by:** 07: Share a Collection by adding an existing User.

**Status:** done

- [x] Add a backend receiver for Clerk User deletion events with endpoint-specific signature verification. Reject unauthenticated or invalidly signed requests and keep the signing secret outside browser configuration.
- [x] Document the endpoint registration and required development and production values in the setup instructions. Do not claim that an asynchronous webhook can prevent or veto Clerk identity deletion.
- [x] Process repeated delivery safely and retain the deleted identity's stable Clerk User ID for lifecycle decisions. An event must not create a new User or Private Collection or automatically reassign ownership.
- [x] Preserve every owned Collection and its Tasks, including Private and Collections with no surviving Members. Do not treat identity deletion as permission to delete Task data.
- [x] Remaining Members keep their existing Task actions and live access. Suspend Owner-only membership, naming, transfer, and deletion actions until an authorized manual recovery occurs.
- [x] Once deletion has been processed, reject actions presented as the deleted identity, including through an older token. Do not expose the deleted User's Private Tasks to remaining Members or new Users with a matching email.
- [x] The deleted User's Private Collection and Collections with no surviving Members remain inaccessible. Owner information and management views handle the unavailable identity without breaking Task access for surviving Members.
- [x] Preserve the deferred administrator recovery and cleanup issue as follow-up. Do not add an administrator interface, automatic ownership reassignment, or automatic cleanup to this slice.
- [x] Tests cover signature rejection, repeated deletion events, an Owner with surviving Members, Private and memberless Collections, retained Task counts, and continued Member access with blocked Owner-only operations.

## Comments

2026-12-14: Convex records verified deletions by issuer and Clerk User ID. The development receiver is deployed. Register the Clerk endpoint and set its signing secret per [setup instructions](../../../docs/setup/convex.md#register-clerk-deletion-events) before relying on delivery. Issue 01 remains open for recovery and cleanup.
