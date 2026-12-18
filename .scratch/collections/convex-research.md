# Convex for shared Collections

Checked 2026-12-02 against official Convex and Clerk documentation and this repository. Research only. No backend, hosting, membership, freshness, offline, or concurrent-change decision is accepted by this note.

## Assessment

Convex is a credible managed backend for the family grocery Collection workflow. It combines an authoritative database, reactive queries, transactional server functions, and a browser subscription client. The documented TanStack Start and Clerk integrations fit the app's current framework and identity choice. It would replace the Task persistence and command implementation, with changes to client loading and authentication integration. This is a larger architectural change than adding notifications to libSQL. Sources: [Convex FAQ](https://www.convex.dev/faq), [TanStack Start integration](https://docs.convex.dev/client/tanstack/tanstack-start), [Clerk integration](https://docs.convex.dev/auth/clerk).

Free is a reasonable plan to evaluate for this small personal application, provided actual usage stays under its shared resource caps and service interruption at those caps is acceptable. That is an engineering assessment, not a measured capacity claim or a promise of zero cost indefinitely. The current Free plan and paid Starter plan are distinct. Sources: [pricing](https://www.convex.dev/pricing), [pricing FAQ](https://www.convex.dev/pricing/faq).

## Existing design and implementation

The [PRD](./PRD.md), [domain vocabulary](../../CONTEXT.md), and [ADR 0004](../../docs/adr/0004-use-collections-as-task-access-boundary.md) require one Collection per Task, shared Task State, Owner-managed membership, and every Task action for every Member. Existing Tasks must migrate to their owning User's Private Collection without exposing them. The invitation model, access removal, offline behavior, freshness expectation, and stale-save policy remain open.

Today, [taskRepository.ts](../../src/server/taskRepository.ts) uses `@libsql/client`, defaults to `file:todo-by-ai.db`, and authorizes each Task by `owner_user_id`. [Task read handlers](../../src/server/taskFunctions.ts) and [commands](../../src/server/taskCommands.ts) obtain Clerk identity through [currentUser.ts](../../src/server/currentUser.ts). [taskClient.ts](../../src/client/taskClient.ts) exposes TanStack Start GET/POST server functions. There are no Collection or membership tables yet.

The [Task workflow](../../src/taskSurface.tsx#L156) holds query results in React state and reloads after its own writes. Installing a Convex package alone would not make this state subscribe to changes. The earlier [automatic update research](./live-updates-research.md) remains applicable to the alternative of retaining libSQL.

## Database and reactive queries, rather than a libSQL pubsub add-on

Convex queries execute against Convex data. Convex tracks their dependencies and updates subscribed query results when those dependencies change. Its React client maintains a WebSocket to Convex and reconnects automatically. The app would receive authorized query results, rather than implementing a "Collection changed" notification followed by a separate libSQL refetch. Sources: [realtime](https://docs.convex.dev/realtime), [React client](https://docs.convex.dev/client/react/overview).

Queries cannot fetch external APIs. Actions can contact external services, but do not supply the same transactional or reactive guarantees. Consequently, wrapping an existing libSQL HTTP read in an action does not make it a reactive query. Keeping libSQL authoritative while mirroring data or change markers into Convex is possible application architecture, but introduces publication reliability, reconciliation, and two-store consistency work. No reviewed official source establishes automatic subscriptions to this repository's libSQL database. Sources: [query determinism](https://docs.convex.dev/functions/query-functions#caching--reactivity--consistency), [actions](https://docs.convex.dev/functions/actions). The hybrid-system tradeoff is an architectural inference.

Moving Tasks and membership into Convex removes this app's need to operate an SSE/socket notification server or distribute Task events across its own instances. TanStack Start frontend and SSR hosting still need a deployment choice; Convex backend hosting does not itself host the existing complete Start application. Sources: [React transport](https://docs.convex.dev/client/react/overview#under-the-hood), [frontend hosting](https://docs.convex.dev/production/hosting).

## Clerk compatibility and Collection authorization

Clerk can remain the identity and session service, consistent with [ADR 0002](../../docs/adr/0002-use-clerk-for-user-identity.md). The current official setup activates Clerk's Convex integration, configures the Clerk issuer and `applicationID: "convex"` in Convex authentication configuration, and nests `ConvexProviderWithClerk` inside `ClerkProvider`, passing Clerk's `useAuth`. Older instructions involving a custom JWT template should not be assumed to describe the current integration. Source: [Clerk's integration guide](https://clerk.com/docs/guides/development/integrations/databases/convex).

Convex verifies the token and exposes identity through `ctx.auth.getUserIdentity()`. Clerk's User ID is available as `identity.subject`, so existing External User Links can be retained. A local profile table is optional; authenticating with Clerk does not require copying User names and email addresses into Convex. Sources: [identity fields](https://docs.convex.dev/auth/functions-auth), [storing Users](https://docs.convex.dev/auth/database-auth).

The current [Clerk adapter](../../src/clerkAuth.tsx) exposes Clerk sign-in readiness. Convex calls also need Convex authentication readiness, using `useConvexAuth` or equivalent authenticated gating, since Clerk being signed in can precede token validation by Convex. Dev and prod deployments must trust the appropriate Clerk instance. Source: [Convex Clerk setup and environment configuration](https://docs.convex.dev/auth/clerk).

Authentication does not implement this app's Collection permissions. Convex documents manual authorization in queries and mutations. A possible application-owned model has Collections, membership records keyed by Collection and Clerk User ID, and Tasks referencing their Collection. This is a model to evaluate, not a selection over Clerk Organizations. Sources: [authorization status](https://docs.convex.dev/production/state#authorization), [document references](https://docs.convex.dev/database/document-ids), [PRD](./PRD.md).

For such a model, the following are implementation requirements inferred from the agreed permissions and Convex's query/transaction model:

- Every public query and mutation must derive the caller from verified identity and check current Collection access. A Collection or Task ID from the client is an input to authorize, never proof of permission.
- A Task command must load its Task, determine its actual Collection, check membership, validate the current Task State, and write in the same mutation. Membership commands must check Owner authority there too.
- Each reactive Task query must read the membership or Owner record it depends on. Removing access then invalidates that query, which must return an access-denied result or error without returning Tasks. A check performed only when the browser first joins a connection would miss this dependency.
- A removal racing a Task command is resolved through serializable transaction ordering. A command ordered before removal can succeed; one ordered after removal must fail its membership check. This requires both operations to use the same authoritative Convex records and authorization logic.
- The cooperative client should clear Collection data and stop displaying it on denial or sign-out. Information already delivered to a device cannot be recalled. Reactive invalidation is not a documented wall-clock revocation SLA, so an access-removal time bound remains a product and verification question.

Sources for the mechanisms: [reactive dependencies](https://docs.convex.dev/realtime), [authenticated functions](https://docs.convex.dev/auth/functions-auth), [serializability](https://docs.convex.dev/database/advanced/occ).

Clerk Organization membership remains an alternative requiring the Collection-to-Organization mapping and synchronization decisions already identified in the PRD. Organization claims in a token or an asynchronously copied membership must not be treated as a freshly read Collection membership row. If the existing-User email-entry approach is selected, server-side Clerk lookup would belong in a Start server function or Convex action; the final membership mutation must still recheck Owner authority. Queries cannot perform that external lookup. This is an architectural implication, not an invitation-flow decision. Sources: [actions](https://docs.convex.dev/functions/actions), [PRD](./PRD.md).

## What must change if Convex becomes authoritative

| Area                      | Required work                                                                                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data                      | Move authoritative Tasks from libSQL; add Collections and membership according to the eventual membership choice. Preserve Title, Note, Due Date, Created Date, Modified Date, and Task State. Map each existing owning Clerk User to a separate Private Collection and verify privacy and row counts.   |
| IDs and dates             | Choose an explicit mapping between existing Task IDs and generated Convex document IDs, retaining legacy IDs if needed. Preserve domain dates explicitly; Convex's `_creationTime` must not silently replace an existing Task's Created Date during migration.                                           |
| Server reads and commands | Replace SQL-backed repository operations with authorized Convex queries/mutations. Move the whole read/check/validate/write sequence into mutations. Existing Start server functions may remain authenticated adapters, but separate read and write calls through them would not form one transaction.   |
| Domain logic              | Reuse pure validation, Task State transitions, filtering, and sorting where practical. Update the owning-User Task shape to the Collection access model. Preserve the domain behavior rather than introducing grocery-only fields.                                                                       |
| Client data               | Replace or adapt promise-based reads and manual refresh state to live queries. Change command calls to mutations and handle pending/error results. Keep draft state separate from subscribed server data.                                                                                                |
| Authentication and SSR    | Add Convex client/provider/configuration. Pass Clerk tokens for server-side loader calls and refresh them on the client. Prevent authenticated response/cache state from leaking between requests, Users, or Collections.                                                                                |
| Tooling and checks        | Add schema, indexes, generated API/types, backend deployment configuration, and dev/prod environment values. Adapt repository and boundary tests to exercise membership, privacy migration, concurrent commands, and revocation. The existing test cookie is not a trusted Convex authentication method. |

Repository evidence: [repository](../../src/server/taskRepository.ts), [domain](../../src/domain/task.ts), [app state](../../src/taskAppState.ts), [client](../../src/client/taskClient.ts), [current User](../../src/server/currentUser.ts), [router](../../src/router.tsx), [request middleware](../../src/start.ts). Convex mechanisms: [document IDs](https://docs.convex.dev/database/document-ids), [mutations](https://docs.convex.dev/functions/mutation-functions), [Start with Clerk](https://docs.convex.dev/client/tanstack/tanstack-start/clerk).

The recommended Start integration uses Convex's React Query adapter and authenticated SSR loaders. Standard Convex React hooks also work in Start without TanStack Query. Adopting the recommended adapter means revisiting [ADR 0001](../../docs/adr/0001-defer-tanstack-query.md), which explicitly allows reconsideration when multiple readers and cache complexity arrive. Convex does not force an unrecorded reversal of that ADR. Sources: [Start integration](https://docs.convex.dev/client/tanstack/tanstack-start), [Start quickstart](https://docs.convex.dev/quickstart/tanstack-start), [SSR authentication](https://docs.convex.dev/client/tanstack/tanstack-start/clerk).

Convex documents CSV/JSON/JSONL import, including production targeting, but migration still needs conversion and a controlled cutover that prevents old libSQL writers diverging from the new store. The import tool is marked beta. The [status page](https://docs.convex.dev/production/state#beta-features) says beta features can be used in production, while [terms section 2.3](https://www.convex.dev/legal/documents/tos.html) says beta features are for evaluation rather than production. That source conflict should be resolved before depending on beta import tooling for a production cutover; a controlled migration through backend mutations is another method to assess. Source: [data import](https://docs.convex.dev/database/import-export/import). No migration was run.

## Transactions solve server races; draft policy remains open

Convex mutation database changes are atomic, with true serializability. Its optimistic concurrency control checks the records read by a transaction and reruns deterministic transactions after conflicts. This supports atomic membership checks and Task transitions together. It can fix the current repository's separate read followed by full replacement write when those operations move into one mutation. Sources: [OCC and atomicity](https://docs.convex.dev/database/advanced/occ), [current replacement write](../../src/server/taskRepository.ts#L148).

The guarantee covers Convex database transactions. An action's separate `runQuery` and `runMutation` calls are separate transactions, and external API side effects are outside the database transaction. Source: [action transaction boundaries](https://docs.convex.dev/functions/actions#avoid-await-ctxrunmutation--await-ctxrunquery).

A draft opened earlier is a different problem. The current [row editor](../../src/taskSurface.tsx#L915) sends Title, Note, and Due Date together. Suppose one Member changes the Note while another keeps an older Title draft open. A later mutation can be perfectly serializable and still overwrite the newer Note with the old Note supplied by that draft. Automatic retry does not infer which human changes should win.

After choosing the update strategy, the product still needs to choose whether to accept later submitted field values, reject old revisions, or merge independent changes and resolve same-field conflicts. A selected revision policy would require a revision argument checked and incremented inside the mutation; field merging would require original values or equivalent metadata. Neither live queries, a mutation retry, nor Modified Date by itself selects that behavior. These are design options, as in the [existing concurrency research](./live-updates-research.md).

The UI must also decide how to preserve an unsaved draft when a remote Delete, Archive, or completion removes the row from its current query. Resetting draft inputs on every live result risks losing the User's work. No policy is selected here.

## Current Free plan facts

The official limits page distinguishes Free's hard caps from Starter's metered overages. The following are the current standard allocations, without referral bonuses or negotiated terms. Limits apply per team unless stated otherwise; development usage does not receive an independent free allowance. Sources: [limits](https://docs.convex.dev/production/state/limits), [team aggregation FAQ](https://www.convex.dev/pricing/faq).

| Resource                   | Free allocation                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Developers                 | 1-6 developer seats, not application Users or Collection Members                          |
| Deployments                | 40 per team                                                                               |
| Function calls             | 1,000,000 per month                                                                       |
| Database storage           | 0.5 GB total, including indexes                                                           |
| Database I/O               | 1 GB per month                                                                            |
| Query/mutation compute     | No separate compute charge on this serverless tier                                        |
| Action compute             | 20 GB-hours per month                                                                     |
| File storage               | 1 GB total, including backups                                                             |
| Data egress                | 1 GB per month                                                                            |
| Search storage and queries | 0.5 GB and 3,000 query-GBs per month                                                      |
| Deployment class           | S16, with 1,000 concurrent sessions and 16 concurrent queries or mutations per deployment |

Source: [current limits and resource definitions](https://docs.convex.dev/production/state/limits). Database I/O is document/index traffic between functions and the database, not a Task count. Subscription updates count as function calls. Session limits are not a monthly User allowance. No reliable family-size-to-capacity conversion follows from these figures without measuring query shape, fanout, stored data, and development activity.

Both production and development deployments are available. A project normally has a shared production deployment plus each developer's own development deployment. They count within the team's deployment and resource limits. Preview deployments are also listed in Free/Starter, but they are separate from durable production/development environments and expire by default. Sources: [multiple deployments](https://docs.convex.dev/production/multiple-deployments), [pricing](https://www.convex.dev/pricing).

The Free plan is usable for a deployed personal app. The pricing description targets personal projects and prototypes; this does not make its deployments development-only. For commercial availability, the current service terms section 4.4 expressly permit application builders to embed the software in customer-facing products on designated serverless instance types. Free uses S16 serverless, and the reviewed terms/pricing do not state a Free-specific noncommercial-only restriction. This supports commercial use within the plan's limits and general terms; it is not a claim of an SLA or paid-plan support. Sources: [terms, section 4.4](https://www.convex.dev/legal/documents/tos.html), [deployment classes](https://docs.convex.dev/production/state/limits#deployment-classes), [pricing](https://www.convex.dev/pricing).

On approaching Free resource limits, Convex says it sends notification emails. Extended excess can cause function calls to return HTTP errors; the limits page also says new inserting/updating mutations may fail after caps are hit. Do not promise an exact grace period, uninterrupted writes, or automatic paid overages on Free. The FAQ says successfully committed records are not deleted because of exceeding a plan's resources. Paid Starter permits usage-based overages. Source: [pricing FAQ](https://www.convex.dev/pricing/faq), [limits](https://docs.convex.dev/production/state/limits).

Separately, configurable per-deployment usage limits can disable a deployment for the rest of a UTC daily or monthly window. Those user-configured guardrails have documented reset behavior; that behavior must not be mistaken for a documented grace/reset rule for every Free plan cap. Source: [usage limits](https://docs.convex.dev/production/usage-limits).

Free is plausible for the initial family workflow, but capacity is unmeasured. Check actual usage after realistic development and shared shopping sessions. Frequent full-Collection scans, unnecessary subscriptions, large Notes, many indexes, and test activity can consume the allowance despite a small number of Members. This is an engineering inference from the resource definitions. A Task document also has a 1 MiB maximum, so existing data must be checked rather than assuming unlimited Notes fit. Source: [limits](https://docs.convex.dev/production/state/limits).

## Remaining decisions

Convex supplies managed subscription delivery, reconnect handling, and transaction machinery. Its React client retries pending mutations and deduplicates those retries, but that is not evidence of a durable offline edit queue surviving browser termination. Sources: [React retries](https://docs.convex.dev/client/react/overview#retries), [reconnection](https://docs.convex.dev/client/react/overview#under-the-hood).

The unresolved choices remain the desired foreground freshness, the backend migration tradeoff, Clerk Organizations versus application-owned membership, removal timing, stale drafts and Delete ordering, Private Collection lifecycle, and whether offline editing is required. None follows automatically from selecting Convex. There is no verified per-update latency guarantee in the reviewed sources. No implementation or deployment was performed.
