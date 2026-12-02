# 02: Provide Convex access and Clerk development settings

**What to build:** Make the selected Convex account and development project available to the implementation agent, with the matching Clerk development settings. The User handles account ownership, interactive sign-in, and dashboard choices. The agent can then install dependencies, initialize the backend, and implement Private Task capture without waiting for account access.

**Blocked by:** None (can start immediately).

**Status:** ready-for-human

- [ ] Use the Convex setup guide linked from the README to create or select the intended account, team, and project on the Free plan.
- [ ] Complete interactive Convex CLI sign-in on the machine where implementation will run. Confirm that the authenticated CLI can access the selected team and project; do not substitute a browser-only session for CLI access.
- [ ] Choose cloud development for the managed-backend path. If the development deployment already exists, identify it and its client URL. Otherwise provide access for the agent to initialize it in the first implementation ticket.
- [ ] In the existing Clerk application's development instance, activate the Convex integration and record its Frontend API issuer URL. Keep this aligned with the app's existing Clerk development keys.
- [ ] Ensure the matching VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY are available in the app's ignored local configuration, preserving existing values. Keep secrets out of issue text and comments.
- [ ] Provide the public issuer value for CLERK_JWT_ISSUER_DOMAIN. Set it on the selected Convex development deployment if that deployment already exists; otherwise the agent sets it after initialization.
- [ ] If initialization has already run, preserve the generated CONVEX_DEPLOYMENT and VITE_CONVEX_URL values. VITE_CONVEX_URL must be the client API URL, not the HTTP-action URL.
- [ ] Record completion and identify the selected account/team/project and whether backend initialization remains for the agent. Do not mark this done while another interactive sign-in or unavailable Clerk secret still blocks implementation.
- [ ] Production hosting, production credentials, CI deploy keys, dependency installation, authentication wiring, schema changes, and Task migration are not completion requirements for this human prerequisite. The implementation tickets handle code and backend initialization; production configuration belongs to the final cutover.

The proposed implementation ticket 03, Capture Private Tasks through Convex, is blocked by this ticket. Implementation remains with the agent; this issue captures only the User's access and configuration handoff.
