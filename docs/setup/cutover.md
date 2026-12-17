# Move an existing Task database to Convex

The importer reads a protected snapshot containing one or more Clerk-owned Tasks. It sends up to 100 Tasks per transaction and starts a new batch before the encoded rows exceed 2 MiB. Use Node 24 or later. The target may have provisioned Users and Private Collections. It must have no Tasks before the first import. Stop if the target already contains work, an individual Task exceeds Convex document limits, or the source belongs to another Clerk instance. Never clear a deployment to make this check pass.

## Rehearse

1. Identify the database the old host actually opens. For an external libSQL service, export a consistent SQLite snapshot using the provider's backup facility. Run the following command on that file or on the local database. The destination directory must be new and outside the checkout, on encrypted storage.

   ```sh
   node scripts/cutover.mjs backup /path/to/source.db "$HOME/todo-rehearsal"
   ```

   The SQLite backup includes committed WAL changes. The script opens the source read-only and creates a private directory with a read-only snapshot. Keep the original database and a second protected copy. Do not upload either to source control or paste Task contents in logs.

2. Use an isolated local Convex deployment bound to loopback with the same Clerk issuer as the source. Deploy the functions to it. Supply its admin key as `CUTOVER_ADMIN_KEY` and the exact issuer as `CLERK_JWT_ISSUER_DOMAIN` through the operator environment. Neither value needs a browser prefix. Run twice.

   ```sh
   node scripts/cutover.mjs import "$HOME/todo-rehearsal/tasks.db" http://127.0.0.1:3210
   ```

3. Require a successful verification followed by `replay: true`. Match the owner count and each owner's Active, Completed and Archived counts to the snapshot, in first Task ID order. The console omits identities. The mutation checks every field, historical date, revision and Private destination against the source. It rejects a Private Collection with Members. It records the SQL to Convex ID mapping in `legacyTaskImports`. Each batch commits its mapping and Tasks together. A SHA-256 digest of the ordered source rows binds batches to one snapshot. The script also counts the target Tasks in bounded pages. If interrupted, keep both apps offline and rerun the same command with the identical snapshot. It verifies completed batches without rewriting them and resumes at the first missing batch. A partial import is never ready to publish. A change or deletion stops the retry. Investigate any failure before proceeding.

   The [Clerk ownership decision](../../.scratch/multi-user-clerk/issues/04-clerk-user-ownership-in-server-functions.md) leaves pre-Clerk `local-user` rows in the backup only. Other unknown owner formats abort the import. Never assign an owner by name or email.

## Release gate

1. Record the approved production deployment name and both dashboard URLs in the release log. Confirm the original Clerk instance issued the source IDs. Development Clerk IDs cannot be assumed to identify production accounts. Follow [production setup](convex.md#4-configure-production-separately). Check the token issuer and Convex audience, production publishable key, Start and Convex server keys, frontend build URL, and signed deletion delivery to the matching site URL. Keep the new target isolated from clients until verified. Deploy backend code separately and hold publication of the frontend.
2. Put the old host in maintenance mode. Stop every writer, drain in-flight requests and revoke SQL write access or unmount the database from the app hosts. Verify old clients cannot save. Take a final protected backup using a fresh directory. Repeat the local rehearsal on that snapshot with an empty disposable target. Keep both apps offline if verification fails.
3. Load the production deployment key into `CUTOVER_ADMIN_KEY` only for the operator process. Confirm the exact target and issuer again. Run this command twice with the same final snapshot and the approved cloud API URL.

   ```sh
   node scripts/cutover.mjs import "$HOME/todo-final/tasks.db" "$VITE_CONVEX_URL"
   ```

4. Require the same counts and successful replay as in rehearsal. Remove the operator key from the environment. Build against that exact API URL and publish the Start app without database credentials. Verify separate Users see their own Private history, can share by verified email and receive live changes. Verify access removal, stale saves, reconnect, and the deletion webhook with disposable identities. Record results and take a Convex backup. Keep SQL sealed.

## Recovery and usage

Before any new Convex writes, an aborted release can return to SQL only after isolating the Convex target and confirming the source is current. After any new writes, keep Convex authoritative. Stop traffic, preserve a fresh Convex export and restore a known backup to an isolated deployment. Reconcile later changes and verify membership, deletion records and Task revisions before reopening. Roll back app code only to a Convex-compatible version. Never rerun the SQL import as a restore.

On 2026-12-17 the local multi-session browser workflow logged 494 function completions, 537,421 database bytes read and 34,646 written during the sampled run. At 30 such runs a month that would be about 14,820 completions and 17 MB of database I/O. The [Free plan reference](../../.scratch/collections/convex-research.md) lists 1,000,000 calls and 1 GB of database I/O monthly. Local logs do not establish hosted billing or capacity. Check the project's Usage dashboard after release for subscription updates, database I/O, storage including indexes and backups, action compute and egress across deployments. If usage approaches a cap, investigate expensive subscriptions and pause nonessential tests before considering a plan change.
