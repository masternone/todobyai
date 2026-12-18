# Use Convex for Task storage and realtime updates

Shared Collections need changes to reach other Members without a manual refresh. We will migrate authoritative Task storage and operations from libSQL to Convex, using its reactive queries and transactional mutations rather than retaining libSQL with polling or operating our own notification infrastructure. Clerk remains the identity service, Collection authorization remains application code, and migration must preserve existing Task data, dates, and privacy; the choice of Convex does not determine how stale edit drafts are resolved.
