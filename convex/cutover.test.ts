// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./_generated/*.js", "!./**/*.test.ts"]);
const issuer = "https://clerk.test";
const fields = {
  title: "Original",
  note: "  keep whitespace  ",
  dueDate: "2024-12-01",
  createdDate: "2020-04-01T00:00:00.000Z",
  modifiedDate: "2024-10-02T00:00:00.000Z",
};
const rows = [
  { ...fields, legacyId: "1", clerkUserId: "user_A", taskState: "Completed" },
  { ...fields, legacyId: "2", clerkUserId: "user_B", taskState: "Archived", note: null },
  { ...fields, legacyId: "3", clerkUserId: "user_A", taskState: "Active", dueDate: null },
] as const;
const input = { issuer, rows: [...rows] };
const migrate = internal.cutover.importTasks;
beforeEach(() => {
  vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", issuer);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("reuses Private and preserves history and isolation across retries", async () => {
  const t = convexTest(schema, modules);
  const alice = t.withIdentity({ issuer, subject: "user_A", email: "same@example.org" });
  const bob = t.withIdentity({ issuer, subject: "user_B", email: "same@example.org" });
  await alice.mutation(api.privateTasks.provision, {});
  const before = await alice.query(api.collections.list, {});
  expect(await t.mutation(migrate, input)).toEqual({ owners: 2, verified: 3, replay: false });
  expect((await t.mutation(migrate, input)).replay).toBe(true);
  expect(await alice.query(api.collections.list, {})).toEqual(before);
  expect(await bob.query(api.collections.list, {})).toHaveLength(1);
  for (const { legacyId, clerkUserId, ...task } of rows) {
    const args = {
      state: task.taskState,
      sort: "Newest" as const,
      paginationOpts: { numItems: 10, cursor: null },
    };
    const [owner, stranger] = clerkUserId === "user_A" ? [alice, bob] : [bob, alice];
    const { page } = await owner.query(api.privateTasks.list, args);
    expect(page).toEqual([expect.objectContaining(task)]);
    expect((await stranger.query(api.privateTasks.list, args)).page).toEqual([]);
    const receipt = await t.run((ctx) => ctx.db.query("legacyTaskImports").unique());
    expect(receipt?.mapping).toContainEqual({ legacyId, taskId: page[0].id });
  }
});

it.each(["edit", "remove"] as const)("never reverses a later %s", async (operation) => {
  const t = convexTest(schema, modules);
  await t.mutation(migrate, input);
  const alice = t.withIdentity({ issuer, subject: "user_A" });
  const task = await t.run((ctx) => ctx.db.query("tasks").first());
  const args = { taskId: task!._id, expectedRevision: 0 };
  if (operation === "edit")
    await alice.mutation(api.privateTasks.edit, { ...args, fields: { title: "Newer" } });
  else await alice.mutation(api.privateTasks.remove, args);
  await expect(t.mutation(migrate, input)).rejects.toThrow(/changed/);
  const current = await t.run((ctx) => ctx.db.get("tasks", args.taskId));
  if (operation === "edit") expect(current?.title).toBe("Newer");
  else expect(current).toBeNull();
});

it("rolls back invalid owners, duplicate IDs and mismatched issuers", async () => {
  const t = convexTest(schema, modules);
  await expect(t.mutation(migrate, { ...input, issuer: "https://other.test" })).rejects.toThrow(
    /Issuer/,
  );
  await expect(t.mutation(migrate, { issuer, rows: [rows[0], rows[0]] })).rejects.toThrow(
    /distinct/,
  );
  await expect(
    t.mutation(migrate, { issuer, rows: [rows[0], { ...rows[1], clerkUserId: "local-user" }] }),
  ).rejects.toThrow(/owner/);
  expect(await t.run((ctx) => ctx.db.query("tasks").first())).toBeNull();
  expect(await t.run((ctx) => ctx.db.query("collections").first())).toBeNull();
});
