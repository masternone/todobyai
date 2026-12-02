# Clerk invitations for Collections

Checked 2026-12-02 against official Clerk documentation and the public pricing page. This is capability research, not an implementation or product decision. No live Clerk application, plan entitlements, or email delivery flow was tested.

## Answer

Clerk manages invitations, but the invitation's scope matters. Application invitations onboard people into Todo by AI. Organization invitations create membership in a Clerk Organization. Neither creates membership in an application-owned Collection automatically. The existing-User alternative is also feasible: an Owner submits one complete email address, the server resolves a matching verified Clerk email, and the application adds Collection membership using the stable Clerk User ID. This needs no user search or directory UI. Sources and qualifications follow.

## Repository constraints

Read `AGENTS.md`, `docs/agents/domain.md`, `CONTEXT.md`, ADR-0002, ADR-0004, and `.scratch/collections/PRD.md`. ADR-0004 and the PRD were updated during this research and reread before writing this note.

- ADR-0002 makes Clerk responsible for identity and sessions. The Clerk User ID is the External User Link; there is no requirement to mirror full User profiles locally.
- ADR-0004 makes Collection membership the Task access boundary. Each Task belongs to exactly one Collection. Existing Tasks migrate into their owning User's Private Collection, preserving privacy.
- The Owner manages membership. Every Member, including the Owner, can perform every Task action. Clerk's role names must not silently redefine these product rules.
- The PRD leaves invitation implementation, Private Collection lifecycle, and ownership/removal behavior open. The requested fallback requires a complete email address and an existing User, with no user search UI.
- `package.json` uses `@clerk/tanstack-react-start` with range `^1.7.20`. `src/server/currentUser.ts` reads the authenticated Clerk User ID, while `src/server/taskRepository.ts` still scopes stored Tasks by owning User. Collections require application data and authorization changes under every approach below.

## Three distinct capabilities

### Application invitations

Clerk sends an email link that enters a sign-up flow and verifies the invited email when used. Prebuilt authentication components and Account Portal pages handle this flow. An application invitation does not restrict all application access unless invite-only access is separately configured. These are account-onboarding capabilities, not Collection access rules. [Invite users to your application](https://clerk.com/docs/guides/users/inviting)

`clerkClient.invitations.createInvitation()` supports an email address, redirect URL, expiration, notification control, and public metadata. By default, it errors if the email already exists in the application or already has an invitation. `ignoreExisting: true` permits creating an invitation despite either condition. The documentation describes public metadata arriving on the User after sign-up. That does not establish a complete existing-account Collection invitation workflow, and bypassing the duplicate error does not grant Collection membership. Do not present `ignoreExisting` as equivalent to Organization invitations. [createInvitation](https://clerk.com/docs/reference/backend/invitations/create-invitation)

An application invitation could accompany a locally managed Collection invitation, but Todo by AI would still own the pending Collection grant, recipient binding, acceptance, cancellation, and membership write. Public metadata or a redirect parameter alone must not authorize that write. This is an architectural inference from the separate invitation and membership models above.

### Organization invitations

Clerk explicitly supports sending an Organization invitation to either an existing application User or a new person. New people sign up before accepting. Invitations can be revoked before the recipient joins. [Create and manage Organization invitations](https://clerk.com/docs/guides/development/custom-flows/organizations/manage-organization-invitations)

Clerk provides email delivery and prebuilt or hosted invitation management. Email authentication must be enabled. Server-side creation can supply a redirect URL; client-side `inviteMember()` cannot customize that redirect. [Organization invitations](https://clerk.com/docs/guides/organizations/add-members/invitations)

The backend invitation method takes `organizationId`, `emailAddress`, and a role, with optional inviter identity and metadata. It documents a default 30-day expiration. [createOrganizationInvitation](https://clerk.com/docs/reference/backend/organization/create-organization-invitation)

For a custom acceptance route, Clerk documents ticket outcomes for an existing signed-out User, a new User, and an existing signed-in User whose flow is complete. The route must handle authentication and ticket processing; setting a custom redirect is not enough. Hosted/prebuilt flows avoid much of that work. [Accept Organization invitation links](https://clerk.com/docs/guides/development/custom-flows/organizations/accept-organization-invitations)

### Direct membership after sign-up

Clerk also supports adding an existing User directly to an Organization without an invitation through `createOrganizationMembership({ organizationId, userId, role })`. It requires the User ID, so an account must already exist. This is immediate membership creation, without recipient acceptance. [createOrganizationMembership](https://clerk.com/docs/reference/backend/organization/create-organization-membership)

For application-owned Collections, the equivalent final step is a local membership insert keyed by Collection ID and Clerk User ID. Clerk supplies identity resolution; Todo by AI owns the Collection grant.

## Does Organizations mean one Organization per Collection?

Clerk does not mandate a Collection model. An Organization is a group of Users with membership and roles. Users can belong to multiple Organizations. The application stores its own resource data and associates it with Organization IDs. Filtering resources by Organization does not itself authorize access. [Organizations overview](https://clerk.com/docs/guides/organizations/overview)

Clerk also documents Personal Accounts alongside Organizations and a shared User pool across Organizations. The following Collection mappings are architectural inferences from that model. [Multi-tenant architecture](https://clerk.com/docs/guides/organizations/multi-tenant-architecture)

- If Clerk membership is the source of access for each independently shared Collection, one Organization per shared Collection is the direct mapping. Store its Clerk Organization ID on the local Collection; keep each Task attached to exactly one local Collection.
- One Organization for an entire family with several Collections works only if those Collections share access, or if Todo by AI still implements separate per-Collection membership. An invitation to that family Organization would not specify which locally restricted Collection someone joins.
- Private can remain an application-owned Collection keyed to its owning User. There is no technical need to create an Organization for every Private Collection. Its eventual sharing and lifecycle rules remain open.
- One Organization per Collection multiplies Organization records and membership operations as Users create Collections. A household using several shared Collections can represent several billable retained Organizations, rather than one household.

## Roles, limits, and integration consequences

Clerk's default roles are `org:admin` and `org:member`. The creator normally receives `org:admin`; admins can manage Organization membership. Default members can read membership information but cannot manage it. These are Clerk Organization capabilities, not definitions of permitted Task actions. The app must grant every Collection Member every Task action. [Roles and permissions](https://clerk.com/docs/guides/organizations/control-access/roles-and-permissions)

Mapping the Collection Owner to `org:admin` and Members to `org:member` is possible, but Clerk does not thereby enforce exactly one product Owner. The app must preserve that invariant and govern role changes or transfers. Prebuilt Organization management also exposes Organization concepts and capabilities that need review against Collection rules. A local Owner field plus app-controlled membership management can make that boundary explicit. These are design implications, not Clerk guarantees.

Clerk's System Permissions power its frontend membership-management APIs and components; they are absent from session claims. Server authorization should check the appropriate role or app-defined Custom Permissions rather than expect System Permission claims. Custom roles require the B2B Authentication add-on in production. [Roles and permissions](https://clerk.com/docs/guides/organizations/control-access/roles-and-permissions)

The checked pricing page includes invitations, Admin/Member roles, custom permissions, up to 20 members per Organization, and 100 Monthly Retained Organizations per application in the included B2B tier. The Enhanced add-on lists unlimited Organization members, Custom Roles/Role Sets, and Verified Domains/automatic invitations. Dollar prices are deliberately omitted; budget against the current page and actual Dashboard entitlement before committing. [Clerk pricing](https://clerk.com/pricing)

Configuration docs distinguish the default Organization membership limit of 5 from the maximum allowed limit of 20 without the paid add-on. Limits can be changed globally or per Organization. The docs state there is no limit on the number of Organizations a User can join. They also distinguish optional membership from required membership, which can force Users to choose/create an Organization after authentication. For the proposed Private Collection model, optional membership/Personal Accounts is the natural configuration to evaluate. [Configure Organizations](https://clerk.com/docs/guides/organizations/configure)

An MRO has at least two members and at least one Monthly Retained User. Clerk's Active Organization also determines the Organization context in session claims. Multiple tabs can have different active contexts, while the shared session cookie reflects the active tab; Clerk recommends passing a token from `getToken()` for background multi-tenant requests. A combined view across Collections would need explicit membership authorization rather than assume one active Organization describes every accessible Collection. [Organizations overview](https://clerk.com/docs/guides/organizations/overview)

If membership is copied locally, choose which system owns it and how changes reconcile. Avoid accepting both stale local membership and Clerk membership independently. Clerk refreshes session tokens every 60 seconds, so claims can lag underlying changes. The revocation guarantee must account for that delay or use current server-side membership checks. [Customize session tokens](https://clerk.com/docs/guides/sessions/customize-session-tokens)

Invitation sending has API and email-volume limits. Organization email budgets count senders and recipients; some email-limit failures return `429` without `Retry-After`. Repeated immediate retries are inappropriate. These limits apply separately from membership capacity and should inform error handling. [Clerk system limits](https://clerk.com/docs/guides/how-clerk-works/system-limits)

## Exact verified email add without directory exposure

The existing SDK supports backend calls from TanStack Start server functions/routes through `auth()` and `clerkClient()` imported from `@clerk/tanstack-react-start/server`. The secret-key client stays on the server. This fits the current session boundary without requiring a local profile directory. [Read user data in TanStack React Start](https://clerk.com/docs/tanstack-react-start/guides/users/reading)

`users.getUserList({ emailAddress: [submittedEmail] })` filters by specified email addresses. Use that field rather than `query`, which explicitly supports partial matches across several identity fields. The documentation does not fully specify email case/normalization behavior. Regardless of the filter, enforce full-address equality against the returned email record before any grant. Do not depend on a search result's presence alone. [getUserList](https://clerk.com/docs/reference/backend/user/get-user-list)

The Backend EmailAddress object supplies both the address and its verification object. Require the matching email's `verification?.status === 'verified'`; an existing User or a verified different address is insufficient. The status enum also contains nonverified states. [Backend EmailAddress](https://clerk.com/docs/reference/backend/types/backend-email-address), [Backend Verification](https://clerk.com/docs/reference/backend/types/backend-verification)

A viable application flow, proposed rather than implemented:

1. Show one email input and an Add action. Require a complete syntactically valid address. Submit only on the Owner's explicit action; offer no name search, typeahead, suggested Users, prefix queries, or directory endpoint.
2. Authenticate the caller and verify they own the requested Collection before resolving an email. Validate and rate-limit requests on the server.
3. Resolve through the backend email filter, compare the complete submitted address with returned email records, and require verification on the matching record. Define conservative normalization and confirm it against Clerk before implementation. Do not strip plus tags or dots to manufacture equivalence.
4. Add only when one unambiguous eligible User matches. Fail closed on no match, an unverified matching address, or ambiguity. Establish consistent handling for disabled/banned/deleted identities and duplicate membership.
5. Insert local Collection membership using the resolved Clerk User ID, or call the direct Organization membership method if Organizations owns membership. Recheck Owner authorization when committing the grant and make retries idempotent.
6. Return the membership outcome, not Clerk User objects, unrelated addresses, names, or candidate lists. Store the stable External User Link, so changing email later does not silently transfer access.

This avoids exposing a searchable directory. Successful adds still reveal that a submitted address corresponds to an eligible User, and existing-User errors may reveal account existence. Rate limits and limited responses reduce enumeration but cannot make that inference disappear while preserving immediate exact-email add feedback. Recipient consent is a separate product choice; the fallback as requested grants access immediately after the Owner submits the address.

## Viable approaches to take back to the design interview

| Approach                                            | What Clerk manages                                               | What Todo by AI manages                                                                               | Fit and cost of adoption                                                                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One Organization per shared Collection              | Invitations, acceptance, Organization membership and roles       | Collection/Task records, Owner invariant, all Task authorization, Private Collections, app navigation | Viable when managed invitation acceptance is worth the Organization model, limits, and integration work.                                                          |
| Local membership with existing-User exact-email add | Sign-up, identity, verified email records, sessions              | Exact-email add endpoint, membership, Owner rules and all Task authorization                          | Directly matches the requested fallback and keeps Collection membership independent of Organization plans. Recipient signs up first.                              |
| Local membership with app-owned invitations         | Identity and sign-up; optionally application invitation delivery | Collection invitation lifecycle and secure acceptance, local membership and authorization             | Viable if invitations are desired but Organizations is unsuitable. More application code than the fallback; Clerk application invitations alone do not finish it. |

The first two are concrete options for the stated requirements. The third is an extension to consider only if invitation acceptance is wanted. No option has been selected here.

## Remaining checks before implementation

- Confirm the actual Clerk instance's Organization settings, paid entitlements, membership capacity, and current pricing. Public documentation does not establish this application's subscription.
- Exercise exact-email resolution with mixed case, secondary verified addresses, unverified addresses, nonexistent Users, and disabled identities in a development instance. The documented API and installed SDK types support the proposed lookup; live normalization behavior was not tested.
- For Organizations, verify the chosen prebuilt or custom flow with new, existing signed-out, and existing signed-in recipients, including a different signed-in account, expired/revoked links, and changed recipient emails. Official docs establish the supported account categories, not every application's configured edge case.
- Decide the Owner invariant, transfer/removal behavior, Private Collection lifecycle, whether direct adds need acceptance, and the required revocation timing. These remain product decisions; this research does not resolve them.
