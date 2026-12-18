# 02: Provide Convex access and Clerk development settings

**What to build:** Make the selected Convex account and development project available to the implementation agent, with the matching Clerk development settings. The User handles account ownership, interactive sign-in, and dashboard choices. The agent can then install dependencies, initialize the backend, and implement Private Task capture without waiting for account access.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] Use the Convex setup guide linked from the README to create or select the intended account, team, and project on the Free plan.
- [x] Complete interactive Convex CLI sign-in on the machine where implementation will run. Confirm that the authenticated CLI can access the selected team and project; do not substitute a browser-only session for CLI access.
- [x] Choose cloud development for the managed-backend path. If the development deployment already exists, identify it and its client URL. Otherwise provide access for the agent to initialize it in the first implementation ticket.
- [x] In the existing Clerk application's development instance, activate the Convex integration and record its Frontend API issuer URL. Keep this aligned with the app's existing Clerk development keys.
- [x] Ensure the matching VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY are available in the app's ignored local configuration, preserving existing values. Keep secrets out of issue text and comments.
- [x] Provide the public issuer value for CLERK_JWT_ISSUER_DOMAIN. Set it on the selected Convex development deployment if that deployment already exists; otherwise the agent sets it after initialization.
- [x] If initialization has already run, preserve the generated CONVEX_DEPLOYMENT and VITE_CONVEX_URL values. VITE_CONVEX_URL must be the client API URL, not the HTTP-action URL.
- [x] Record completion and identify the selected account/team/project and whether backend initialization remains for the agent. Do not mark this done while another interactive sign-in or unavailable Clerk secret still blocks implementation.
- [x] Production hosting, production credentials, CI deploy keys, dependency installation, authentication wiring, schema changes, and Task migration are not completion requirements for this human prerequisite. The implementation tickets handle code and backend initialization; production configuration belongs to the final cutover.

The prerequisite for implementation ticket 03, Capture Private Tasks through Convex, is satisfied. Implementation remains with the agent; this issue captures only the User's access and configuration handoff.

## Comments

### 2026-12-02: Configuration and access verification

- Account access: the machine's existing Convex CLI login is valid. `convex login status` lists access to `egrant1010`'s team. An authenticated account request confirms access to team `egrant1010`, project `todobyai`.
- Cloud development deployment: `wary-sandpiper-65`, selected with `CONVEX_DEPLOYMENT=dev:wary-sandpiper-65`. Its client API URL is `https://wary-sandpiper-65.convex.cloud`; the separate HTTP-action URL is `https://wary-sandpiper-65.convex.site`.
- Verified account-based deployment access by reading `CLERK_JWT_ISSUER_DOMAIN` with a temporary selection-only env file and deploy-key environment overrides removed. This check succeeds without the local deploy key.
- Clerk's Backend API accepts the configured secret key as a development-instance key. Its domain list matches the configured publishable key's host, `grateful-octopus-5.clerk.accounts.dev`.
- The hosted issuer is `https://grateful-octopus-5.clerk.accounts.dev`. Both local env files contain the same issuer, are ignored by Git, and are untracked. No credential values are recorded here.
- Initialization has started: the `convex` dependency and generated backend scaffolding are present. Authentication configuration, schema, and application integration remain for ticket 03; they do not block this prerequisite.
- Pending dashboard confirmation: the selected Convex team is on the Free plan, and the Convex integration is activated in the matching Clerk development instance. The available API checks do not establish those settings. No legacy `convex` JWT template is present, which is not a failure for the current integration.
- Keep this issue open until those confirmations arrive and the completion handoff is recorded. No interactive sign-in or unavailable Clerk secret currently blocks implementation.

### 2026-12-02: User confirmation and completion

The User confirmed both dashboard settings: team `egrant1010` is on the Convex Free plan, and the Convex integration is activated in the matching Clerk development instance. These confirmations resolve the pending items above.

The handoff is complete using the verified CLI account access, team `egrant1010`, project `todobyai`, and cloud development deployment `wary-sandpiper-65`. The existing deployment, installed dependency, and generated scaffolding are available to the agent. Authentication configuration, schema, and application integration remain for ticket 03. No further interactive sign-in or missing Clerk secret blocks implementation.
