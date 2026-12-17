import { DatabaseSync, backup } from "node:sqlite";
import { chmodSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ConvexHttpClient } from "convex/browser";
import { internal } from "../convex/_generated/api.js";

const [mode, source, destination] = process.argv.slice(2);
if (mode === "backup" && source && destination) {
  process.umask(0o077);
  mkdirSync(destination, { mode: 0o700 });
  const path = join(destination, "tasks.db");
  const db = new DatabaseSync(source, { readOnly: true });
  await backup(db, path);
  db.close();
  chmodSync(path, 0o400);
  console.log("Protected snapshot created at", path);
} else if (mode === "import" && source && destination) {
  const { CUTOVER_ADMIN_KEY: key, CLERK_JWT_ISSUER_DOMAIN: issuer } = process.env;
  if (
    !issuer ||
    !key ||
    !/^(http:\/\/127\.0\.0\.1:3210|https:\/\/[a-z0-9-]+\.convex\.cloud)$/.test(destination)
  )
    throw new Error("Specify the exact Convex target, issuer and deployment key.");
  if (statSync(source).mode & 0o377) throw new Error("Use a protected read-only snapshot.");
  const db = new DatabaseSync(source, { readOnly: true });
  if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw new Error("Corrupt snapshot.");
  const sourceRows = db
    .prepare(`SELECT id AS legacyId, owner_user_id AS clerkUserId,
    title, note, due_date AS dueDate, created_date AS createdDate,
    modified_date AS modifiedDate, task_state AS taskState FROM tasks ORDER BY id`)
    .all();
  db.close();
  // Pre-Clerk local data has no verified owner. Keep it only in the backup.
  const rows = sourceRows
    .filter((row) => row.clerkUserId !== "local-user")
    .map((row) => ({ ...row }));
  const states = new Map();
  for (const { clerkUserId, taskState } of rows) {
    const counts = states.get(clerkUserId) ?? { Active: 0, Completed: 0, Archived: 0 };
    counts[taskState]++;
    states.set(clerkUserId, counts);
  }
  const client = new ConvexHttpClient(destination, { logger: false });
  client.setAdminAuth(key);
  try {
    const result = await client.mutation(internal.cutover.importTasks, { issuer, rows });
    if (result.verified !== rows.length || result.owners !== states.size) throw new Error();
    console.log(destination, result, { backupOnly: sourceRows.length - rows.length });
    console.table([...states.values()]);
  } catch {
    throw new Error(
      "Import unconfirmed. Check target, issuer, access, source and target conflicts before retrying the same snapshot.",
    );
  }
} else {
  throw new Error("Use backup SOURCE_DB NEW_DIRECTORY or import SNAPSHOT CONVEX_URL");
}
