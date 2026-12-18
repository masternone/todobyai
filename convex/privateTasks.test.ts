// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { describe, expect, it } from "vitest";
import type { TaskState } from "../src/domain/task";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./_generated/*.js", "!./**/*.test.ts"]);
const firstPage = { paginationOpts: { numItems: 50, cursor: null } };
const issuer = "https://clerk.example.test";

function setup() {
  const backend = convexTest(schema, modules);
  return {
    backend,
    alice: backend.withIdentity({ subject: "alice", issuer }),
    aliceOtherSession: backend.withIdentity({
      subject: "alice",
      issuer,
      name: "Alice on another device",
    }),
    bob: backend.withIdentity({ subject: "bob", issuer }),
  };
}

describe("Private Tasks", () => {
  it("captures an Active Task and normalizes the same fields as libSQL", async () => {
    const { alice, aliceOtherSession } = setup();
    const id = await alice.mutation(api.privateTasks.create, {
      title: " Buy apples  ",
      note: "  Six for the pie  ",
      dueDate: "2026-12-05",
    });
    const optionalFields = await alice.mutation(api.privateTasks.create, { title: "Buy flour" });

    const { page } = await aliceOtherSession.query(api.privateTasks.list, firstPage);
    expect(page.map((task) => task.id)).toEqual([optionalFields, id]);
    expect(page[0]).toMatchObject({ title: "Buy flour", note: null, dueDate: null });
    expect(page[1]).toMatchObject({
      title: "Buy apples",
      note: "Six for the pie",
      dueDate: "2026-12-05",
      taskState: "Active",
    });
    expect(new Date(page[1].createdDate).toISOString()).toBe(page[1].createdDate);
    expect(page[1].modifiedDate).toBe(page[1].createdDate);
  });

  it("rejects blank or malformed input without creating any records", async () => {
    const { alice, backend } = setup();
    await expect(alice.mutation(api.privateTasks.create, { title: "   " })).rejects.toThrow(
      "Title is required.",
    );
    await expect(
      alice.mutation(api.privateTasks.create, {
        // @ts-expect-error Callers outside TypeScript still need these validators.
        title: 42,
      }),
    ).rejects.toThrow();

    expect(await backend.run((ctx) => ctx.db.query("users").collect())).toEqual([]);
    expect(await backend.run((ctx) => ctx.db.query("collections").collect())).toEqual([]);
    expect(await backend.run((ctx) => ctx.db.query("tasks").collect())).toEqual([]);
  });

  it("provisions one Private Collection across retries, concurrent calls and capture", async () => {
    const { alice, aliceOtherSession, backend } = setup();
    await Promise.all([
      alice.mutation(api.privateTasks.provision, {}),
      aliceOtherSession.mutation(api.privateTasks.provision, {}),
      alice.mutation(api.privateTasks.create, { title: "Buy apples" }),
    ]);
    await alice.mutation(api.privateTasks.provision, {});

    const { users, collections, tasks } = await backend.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      collections: await ctx.db.query("collections").collect(),
      tasks: await ctx.db.query("tasks").collect(),
    }));
    expect(users).toHaveLength(1);
    expect(collections).toHaveLength(1);
    expect(collections[0]).toMatchObject({
      ownerUserId: users[0]._id,
      name: "Private",
      kind: "private",
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].collectionId).toBe(collections[0]._id);
  });

  it("paginates only the caller's Private Tasks and rejects client-supplied ownership", async () => {
    const { alice, bob, backend } = setup();
    const aliceFirst = await alice.mutation(api.privateTasks.create, { title: "Alice first" });
    const aliceNewest = await alice.mutation(api.privateTasks.create, { title: "Alice newest" });
    const bobTask = await bob.mutation(api.privateTasks.create, { title: "Bob private" });
    const { collectionId } = (await backend.run((ctx) => ctx.db.get("tasks", aliceFirst)))!;

    const first = await alice.query(api.privateTasks.list, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(first.page.map(({ id }) => id)).toEqual([aliceNewest]);
    const second = await alice.query(api.privateTasks.list, {
      paginationOpts: { numItems: 1, cursor: first.continueCursor },
    });
    expect(second.page.map(({ id }) => id)).toEqual([aliceFirst]);
    expect((await bob.query(api.privateTasks.list, firstPage)).page.map(({ id }) => id)).toEqual([
      bobTask,
    ]);

    await expect(
      bob.query(api.privateTasks.list, {
        ...firstPage,
        // @ts-expect-error The caller cannot select another Collection.
        collectionId,
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.privateTasks.create, {
        title: "Forged destination",
        // @ts-expect-error The caller cannot select another Collection.
        collectionId,
      }),
    ).rejects.toThrow();
    const aliceFromAnotherIssuer = backend.withIdentity({
      subject: "alice",
      issuer: "https://other.example.test",
    });
    expect((await aliceFromAnotherIssuer.query(api.privateTasks.list, firstPage)).page).toEqual([]);
  });

  it("rejects all signed-out operations", async () => {
    const { alice, backend } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
    await expect(backend.query(api.privateTasks.list, firstPage)).rejects.toThrow("Sign in");
    await expect(backend.mutation(api.privateTasks.provision, {})).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.create, { title: "Buy apples" }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.edit, { taskId, fields: { title: "Changed" } }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.move, { taskId, state: "Completed" }),
    ).rejects.toThrow("Sign in");
    await expect(backend.mutation(api.privateTasks.remove, { taskId })).rejects.toThrow("Sign in");
  });

  it.each([
    ["Active", "Completed"],
    ["Active", "Archived"],
    ["Completed", "Active"],
    ["Completed", "Archived"],
    ["Archived", "Active"],
  ] satisfies [TaskState, TaskState][])(
    "moves %s to %s and updates Modified Date",
    async (from, state) => {
      const { alice, backend } = setup();
      const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
      const modifiedDate = "2021-03-04T00:00:00.000Z";
      await backend.run((ctx) => ctx.db.patch("tasks", taskId, { taskState: from, modifiedDate }));
      const original = await backend.run((ctx) => ctx.db.get("tasks", taskId));
      await alice.mutation(api.privateTasks.move, { taskId, state });
      const { page } = await alice.query(api.privateTasks.list, { ...firstPage, state });
      expect(page[0]).toMatchObject({
        id: taskId,
        taskState: state,
        createdDate: original?.createdDate,
      });
      expect(page[0].modifiedDate).not.toBe(modifiedDate);
      await alice.mutation(api.privateTasks.move, { taskId, state });
      expect((await backend.run((ctx) => ctx.db.get("tasks", taskId)))?.modifiedDate).toBe(
        page[0].modifiedDate,
      );
    },
  );

  it("rejects Archived to Completed without changing the Task", async () => {
    const { alice } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
    await alice.mutation(api.privateTasks.move, { taskId, state: "Archived" });
    const args = { ...firstPage, state: "Archived" as const };
    const before = await alice.query(api.privateTasks.list, args);
    await expect(
      alice.mutation(api.privateTasks.move, { taskId, state: "Completed" }),
    ).rejects.toThrow("Cannot move Task");
    expect((await alice.query(api.privateTasks.list, args)).page).toEqual(before.page);
  });

  it.each(["Active", "Completed", "Archived"] as const)(
    "edits and deletes a Task in %s",
    async (state) => {
      const { alice, backend } = setup();
      const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
      const createdDate = "2021-03-04T00:00:00.000Z";
      await backend.run((ctx) =>
        ctx.db.patch("tasks", taskId, { taskState: state, createdDate, modifiedDate: createdDate }),
      );

      await expect(
        alice.mutation(api.privateTasks.edit, { taskId, fields: { title: " " } }),
      ).rejects.toThrow("Title is required.");
      await alice.mutation(api.privateTasks.edit, {
        taskId,
        fields: { title: " Edited ", note: " Note ", dueDate: "2026-12-05" },
      });
      const args = { ...firstPage, state };
      const { page } = await alice.query(api.privateTasks.list, args);
      expect(page[0]).toMatchObject({
        id: taskId,
        taskState: state,
        createdDate,
        title: "Edited",
        note: "Note",
        dueDate: "2026-12-05",
      });
      expect(page[0].modifiedDate).not.toBe(createdDate);
      await alice.mutation(api.privateTasks.remove, { taskId });
      expect((await alice.query(api.privateTasks.list, args)).page).toEqual([]);
    },
  );

  it("preserves both a field edit and a simultaneous state change", async () => {
    const { alice, aliceOtherSession } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
    await Promise.all([
      alice.mutation(api.privateTasks.edit, { taskId, fields: { title: "Edited" } }),
      aliceOtherSession.mutation(api.privateTasks.move, { taskId, state: "Archived" }),
    ]);
    expect(
      (await alice.query(api.privateTasks.list, { ...firstPage, state: "Archived" })).page[0],
    ).toMatchObject({ id: taskId, title: "Edited", taskState: "Archived" });
  });

  it("rejects commands that target another User's Task", async () => {
    const { alice, bob } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, { title: "Private" });
    await bob.mutation(api.privateTasks.provision, {});
    await expect(
      bob.mutation(api.privateTasks.edit, { taskId, fields: { title: "Changed" } }),
    ).rejects.toThrow("Task not found.");
    await expect(
      bob.mutation(api.privateTasks.move, { taskId, state: "Archived" }),
    ).rejects.toThrow("Task not found.");
    await expect(bob.mutation(api.privateTasks.remove, { taskId })).rejects.toThrow(
      "Task not found.",
    );
    expect((await alice.query(api.privateTasks.list, firstPage)).page[0]).toMatchObject({
      id: taskId,
      title: "Private",
      taskState: "Active",
    });
  });

  it("filters by local day and sorts in the requested order across pages", async () => {
    const { alice, backend } = setup();
    const today = "2026-12-03";
    const past = await alice.mutation(api.privateTasks.create, {
      title: "Past",
      dueDate: "2026-12-01",
    });
    const undated = await alice.mutation(api.privateTasks.create, { title: "No due date" });
    const dueToday = await alice.mutation(api.privateTasks.create, {
      title: "Today",
      dueDate: today,
    });
    const newestUndated = await alice.mutation(api.privateTasks.create, {
      title: "Newer, no due date",
    });
    await backend.run((ctx) =>
      ctx.db.patch("tasks", past, { modifiedDate: "2099-11-30T00:00:00.000Z" }),
    );

    const list = async (
      options: Omit<FunctionArgs<typeof api.privateTasks.list>, "paginationOpts">,
    ) =>
      (await alice.query(api.privateTasks.list, { ...firstPage, ...options })).page.map(
        ({ id }) => id,
      );
    expect(await list({ filter: "Past Due", today })).toEqual([past]);
    expect(await list({ filter: "Due Today", today, sort: "By Due Date" })).toEqual([dueToday]);
    expect(await list({ filter: "Past Due", today, sort: "By Due Date" })).toEqual([past]);
    expect(await list({ sort: "Newest" })).toEqual([newestUndated, dueToday, undated, past]);
    expect(await list({ sort: "Oldest" })).toEqual([past, undated, dueToday, newestUndated]);
    expect(await list({ sort: "Recently Modified" })).toEqual([
      past,
      newestUndated,
      dueToday,
      undated,
    ]);
    const datedFirst = await alice.query(api.privateTasks.list, {
      sort: "By Due Date",
      paginationOpts: { numItems: 1, cursor: null },
    });
    expect(datedFirst.page.map(({ id }) => id)).toEqual([past]);
    const datedSecond = await alice.query(api.privateTasks.list, {
      sort: "By Due Date",
      paginationOpts: { numItems: 1, cursor: datedFirst.continueCursor },
    });
    expect(datedSecond.page.map(({ id }) => id)).toEqual([dueToday]);
    expect(await list({ sort: "By Due Date", undated: true })).toEqual([newestUndated, undated]);

    await alice.mutation(api.privateTasks.move, { taskId: past, state: "Completed" });
    await alice.mutation(api.privateTasks.move, { taskId: dueToday, state: "Completed" });
    expect(await list({ state: "Completed", sort: "Oldest" })).toEqual([dueToday, past]);
    expect(await list({ state: "Completed", filter: "Past Due", today })).toEqual([past]);
  });
});
