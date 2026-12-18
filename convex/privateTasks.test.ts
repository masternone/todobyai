// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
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

async function privateId(client: ReturnType<typeof setup>["alice"]) {
  await client.mutation(api.privateTasks.provision, {});
  return (await client.query(api.collections.list, {})).find(
    (collection) => collection.kind === "private",
  )!.id;
}

describe("Private Tasks", () => {
  it("pages through 50 large Notes within transaction limits", async () => {
    const backend = convexTest({ schema, modules, transactionLimits: true });
    const alice = backend.withIdentity({ issuer, subject: "alice" });
    const collectionId = await privateId(alice);
    const note = "a".repeat(500 * 1024);
    const ids = new Set<string>();
    for (let index = 0; index < 50; index++) {
      ids.add(
        await alice.mutation(api.privateTasks.create, { collectionId, title: String(index), note }),
      );
    }
    let cursor: string | null = null;
    for (let i = 0; i < 50; i++) {
      const result: FunctionReturnType<typeof api.privateTasks.list> = await alice.query(
        api.privateTasks.list,
        {
          paginationOpts: { numItems: 50, cursor },
        },
      );
      for (const task of result.page) {
        expect(ids.delete(task.id)).toBe(true);
        expect(task.note).toBe(note);
      }
      if (result.isDone) break;
      expect(result.continueCursor).not.toBe(cursor);
      cursor = result.continueCursor;
    }
    expect(ids.size).toBe(0);
    const small = await alice.query(api.privateTasks.list, {
      paginationOpts: { numItems: 50, cursor: null, maximumBytesRead: 1000 },
    });
    expect(small.page).toHaveLength(1);
  });

  it("honors caller read limits and continues from a short page", async () => {
    const { alice } = setup();
    const collectionId = await privateId(alice);
    for (const title of ["A", "B", "C"])
      await alice.mutation(api.privateTasks.create, { collectionId, title });
    const first = await alice.query(api.privateTasks.list, {
      paginationOpts: { numItems: 50, cursor: null, maximumRowsRead: 1, id: 10 },
    });
    expect(first.page).toHaveLength(1);
    expect(first.isDone).toBe(false);
    const rest = await alice.query(api.privateTasks.list, {
      paginationOpts: { numItems: 50, cursor: first.continueCursor, id: 10 },
    });
    expect([...first.page, ...rest.page].map((t) => t.title).sort()).toEqual(["A", "B", "C"]);
  });

  it("paginates by Collection and keeps duplicate names and Task States distinct", async () => {
    const { alice, bob, backend } = setup();
    const alicePrivate = await privateId(alice);
    await privateId(bob);
    const aliceShared = await alice.mutation(api.collections.create, { name: "Supplies" });
    const bobShared = await bob.mutation(api.collections.create, { name: "Supplies" });
    const today = "2026-12-11";
    const yesterday = "2026-12-10";
    const member = await backend.run((ctx) =>
      ctx.db.insert("collectionMembers", {
        collectionId: bobShared,
        issuer,
        clerkUserId: "alice",
        email: "alice@example.test",
      }),
    );
    const sortedGroups = [aliceShared, bobShared].sort((a, b) => a.localeCompare(b, "en"));
    const list = (
      options: Omit<FunctionArgs<typeof api.privateTasks.list>, "paginationOpts">,
      cursor: string | null = null,
      numItems = 50,
    ) => alice.query(api.privateTasks.list, { ...options, paginationOpts: { numItems, cursor } });

    for (const state of ["Active", "Completed", "Archived"] as const) {
      const taskIds = await backend.run(async (ctx) =>
        Promise.all(
          [alicePrivate, ...sortedGroups].map(async (collectionId) => {
            const base = { collectionId, taskState: state, note: null };
            const older = await ctx.db.insert("tasks", {
              ...base,
              title: "Older",
              createdDate: "2026-11-01T00:00:00.000Z",
              modifiedDate: "2026-12-11T00:00:00.000Z",
              dueDate: today,
            });
            const newer = await ctx.db.insert("tasks", {
              ...base,
              title: "Newer",
              createdDate: "2026-12-01T00:00:00.000Z",
              modifiedDate: "2026-12-01T00:00:00.000Z",
              dueDate: yesterday,
            });
            return { older, newer };
          }),
        ),
      );
      const options = { state, sort: "By Collection" } as const;
      const expected = taskIds.flatMap(({ older, newer }) =>
        state === "Completed" ? [older, newer] : [newer, older],
      );
      const first = await list(options, null, 1);
      const second = await list(options, first.continueCursor, 2);
      const last = await list(options, second.continueCursor);
      expect([...first.page, ...second.page, ...last.page].map(({ id }) => id)).toEqual(expected);
      expect(last.isDone).toBe(true);
      if (state !== "Archived") {
        for (const [filter, key] of [
          ["Past Due", "newer"],
          ["Due Today", "older"],
        ] as const) {
          const filtered = await list({ ...options, collectionId: sortedGroups[0], filter, today });
          expect(filtered.page.map(({ id }) => id)).toEqual([taskIds[1][key]]);
        }
      }
      const scoped = await list({ ...options, collectionId: sortedGroups[1] });
      expect(scoped.page.map(({ id }) => id)).toEqual(expected.slice(-2));
    }

    // Other Completed sorts still interleave Collections by Modified Date.
    const completed = await list({ state: "Completed", sort: "Oldest" });
    expect(completed.page.map(({ title }) => title)).toEqual([
      "Older",
      "Older",
      "Older",
      "Newer",
      "Newer",
      "Newer",
    ]);
    const byCollection = { sort: "By Collection" } as const;
    const originalFirstPage = await list(byCollection, null, 3);
    await bob.mutation(api.collections.rename, { collectionId: bobShared, name: "Aisle" });
    const refreshedFirstPage = await alice.query(api.privateTasks.list, {
      ...byCollection,
      paginationOpts: { numItems: 3, cursor: null, endCursor: originalFirstPage.continueCursor },
    });
    const refreshedSecondPage = await list(byCollection, originalFirstPage.continueCursor);
    expect(
      [...refreshedFirstPage.page, ...refreshedSecondPage.page].map(
        ({ collectionId }) => collectionId,
      ),
    ).toEqual([bobShared, bobShared, alicePrivate, alicePrivate, aliceShared, aliceShared]);

    await backend.run((ctx) => ctx.db.delete("collectionMembers", member));
    expect((await list({ collectionId: bobShared })).page).toEqual([]);
    expect(
      (await list({ sort: "By Collection" })).page.map(({ collectionId }) => collectionId),
    ).toEqual([alicePrivate, alicePrivate, aliceShared, aliceShared]);
  });

  it("captures an Active Task and normalizes the same fields as libSQL", async () => {
    const { alice, aliceOtherSession } = setup();
    const id = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: " Buy apples  ",
      note: "  Six for the pie  ",
      dueDate: "2026-12-05",
    });
    const optionalFields = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Buy flour",
    });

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
    await expect(
      alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "   ",
      }),
    ).rejects.toThrow("Title is required.");
    await expect(
      alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        // @ts-expect-error Callers outside TypeScript still need these validators.
        title: 42,
      }),
    ).rejects.toThrow();

    expect(await backend.run((ctx) => ctx.db.query("users").collect())).toHaveLength(1);
    expect(await backend.run((ctx) => ctx.db.query("collections").collect())).toHaveLength(1);
    expect(await backend.run((ctx) => ctx.db.query("tasks").collect())).toEqual([]);
  });

  it("provisions one Private Collection across retries, concurrent calls and capture", async () => {
    const { alice, aliceOtherSession, backend } = setup();
    await Promise.all([
      alice.mutation(api.privateTasks.provision, {}),
      aliceOtherSession.mutation(api.privateTasks.provision, {}),
      alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "Buy apples",
      }),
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

  it("paginates only the caller's Private Tasks and ignores inaccessible Collection filters", async () => {
    const { alice, bob, backend } = setup();
    const aliceFirst = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Alice first",
    });
    const aliceNewest = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Alice newest",
    });
    const bobTask = await bob.mutation(api.privateTasks.create, {
      collectionId: await privateId(bob),
      title: "Bob private",
    });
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

    expect((await bob.query(api.privateTasks.list, { ...firstPage, collectionId })).page).toEqual(
      [],
    );
    await expect(
      bob.mutation(api.privateTasks.create, {
        title: "Forged destination",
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
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Private",
    });
    await expect(backend.query(api.privateTasks.list, firstPage)).rejects.toThrow("Sign in");
    await expect(backend.mutation(api.privateTasks.provision, {})).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "Buy apples",
      }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.edit, {
        expectedRevision: 0,
        taskId,
        fields: { title: "Changed" },
      }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.move, { expectedRevision: 0, taskId, state: "Completed" }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.privateTasks.remove, { expectedRevision: 0, taskId }),
    ).rejects.toThrow("Sign in");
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
      const taskId = await alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "Private",
      });
      const modifiedDate = "2021-03-04T00:00:00.000Z";
      await backend.run((ctx) => ctx.db.patch("tasks", taskId, { taskState: from, modifiedDate }));
      const original = await backend.run((ctx) => ctx.db.get("tasks", taskId));
      await alice.mutation(api.privateTasks.move, { expectedRevision: 0, taskId, state });
      const { page } = await alice.query(api.privateTasks.list, { ...firstPage, state });
      expect(page[0]).toMatchObject({
        id: taskId,
        taskState: state,
        createdDate: original?.createdDate,
      });
      expect(page[0].modifiedDate).not.toBe(modifiedDate);
      await alice.mutation(api.privateTasks.move, { expectedRevision: 1, taskId, state });
      expect((await backend.run((ctx) => ctx.db.get("tasks", taskId)))?.modifiedDate).toBe(
        page[0].modifiedDate,
      );
    },
  );

  it("rejects Archived to Completed without changing the Task", async () => {
    const { alice } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Private",
    });
    await alice.mutation(api.privateTasks.move, { expectedRevision: 0, taskId, state: "Archived" });
    const args = { ...firstPage, state: "Archived" as const };
    const before = await alice.query(api.privateTasks.list, args);
    await expect(
      alice.mutation(api.privateTasks.move, { expectedRevision: 1, taskId, state: "Completed" }),
    ).rejects.toThrow("Cannot move Task");
    expect((await alice.query(api.privateTasks.list, args)).page).toEqual(before.page);
  });

  it.each(["Active", "Completed", "Archived"] as const)(
    "edits and deletes a Task in %s",
    async (state) => {
      const { alice, backend } = setup();
      const taskId = await alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "Private",
      });
      const createdDate = "2021-03-04T00:00:00.000Z";
      await backend.run((ctx) =>
        ctx.db.patch("tasks", taskId, { taskState: state, createdDate, modifiedDate: createdDate }),
      );

      await expect(
        alice.mutation(api.privateTasks.edit, {
          expectedRevision: 0,
          taskId,
          fields: { title: " " },
        }),
      ).rejects.toThrow("Title is required.");
      await alice.mutation(api.privateTasks.edit, {
        expectedRevision: 0,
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
      await alice.mutation(api.privateTasks.remove, { expectedRevision: 1, taskId });
      expect((await alice.query(api.privateTasks.list, args)).page).toEqual([]);
    },
  );

  it("rejects a second session's stale edit without merging or changing newer data", async () => {
    const { alice, aliceOtherSession } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Private",
    });
    const original = await alice.query(api.privateTasks.get, { taskId });
    await aliceOtherSession.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: original!.revision,
      fields: { note: "New note" },
    });
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: original!.revision,
        fields: { title: "Stale title" },
      }),
    ).rejects.toThrow("Task changed.");
    const current = await alice.query(api.privateTasks.get, { taskId });
    expect(current).toMatchObject({ title: "Private", note: "New note", revision: 1 });
    await alice.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: current!.revision,
      fields: { title: "Reviewed title" },
    });
    expect(await alice.query(api.privateTasks.get, { taskId })).toMatchObject({
      title: "Reviewed title",
      note: "New note",
      revision: 2,
    });
  });

  it("accepts only one of two simultaneous commands based on the same revision", async () => {
    const { alice, aliceOtherSession } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Original",
    });
    const results = await Promise.allSettled([
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 0,
        fields: { title: "Edited" },
      }),
      aliceOtherSession.mutation(api.privateTasks.move, {
        taskId,
        expectedRevision: 0,
        state: "Archived",
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.reason.message).toContain("Task changed.");
    const current = (await alice.query(api.privateTasks.get, { taskId }))!;
    expect(current.revision).toBe(1);
    expect([
      ["Edited", "Active"],
      ["Original", "Archived"],
    ]).toContainEqual([current.title, current.taskState]);
  });

  it.each(["Completed", "Archived", "Active"] as const)(
    "rejects stale %s and deletion actions",
    async (state) => {
      const { alice, aliceOtherSession, backend } = setup();
      const taskId = await alice.mutation(api.privateTasks.create, {
        collectionId: await privateId(alice),
        title: "Original",
      });
      if (state === "Active")
        await backend.run((ctx) => ctx.db.patch("tasks", taskId, { taskState: "Archived" }));
      await aliceOtherSession.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 0,
        fields: { title: "Newer" },
      });
      const before = await alice.query(api.privateTasks.get, { taskId });
      const stale = alice.mutation(api.privateTasks.move, { taskId, expectedRevision: 0, state });
      await expect(stale).rejects.toThrow("Task changed.");
      await expect(stale).rejects.not.toThrow("Newer");
      await expect(
        alice.mutation(api.privateTasks.remove, { taskId, expectedRevision: 0 }),
      ).rejects.toThrow("Task changed.");
      expect(await alice.query(api.privateTasks.get, { taskId })).toEqual(before);
    },
  );

  it("rejects edits after a remote state change or deletion", async () => {
    const { alice, aliceOtherSession } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Original",
    });
    await aliceOtherSession.mutation(api.privateTasks.move, {
      taskId,
      expectedRevision: 0,
      state: "Archived",
    });
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 0,
        fields: { title: "Draft" },
      }),
    ).rejects.toThrow("Task changed.");
    await aliceOtherSession.mutation(api.privateTasks.remove, { taskId, expectedRevision: 1 });
    expect(await alice.query(api.privateTasks.get, { taskId })).toBeNull();
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 1,
        fields: { title: "Draft" },
      }),
    ).rejects.toThrow("Task not found.");
    expect((await alice.query(api.privateTasks.list, firstPage)).page).toEqual([]);
  });

  it("versions legacy records independently of identical Modified Dates", async () => {
    const { alice, aliceOtherSession, backend } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Original",
    });
    await backend.run((ctx) => ctx.db.patch("tasks", taskId, { revision: undefined }));
    const original = await alice.query(api.privateTasks.get, { taskId });
    expect(original!.revision).toBe(0);
    await aliceOtherSession.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { title: "Newer" },
    });
    await backend.run((ctx) =>
      ctx.db.patch("tasks", taskId, { modifiedDate: original!.modifiedDate }),
    );
    await expect(
      alice.mutation(api.privateTasks.remove, { taskId, expectedRevision: 0 }),
    ).rejects.toThrow("Task changed.");
    for (const expectedRevision of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(
        alice.mutation(api.privateTasks.edit, {
          taskId,
          expectedRevision,
          fields: { title: "Invalid" },
        }),
      ).rejects.toThrow("Invalid Task revision.");
    }
    const missingRevision = { taskId, fields: { title: "No revision" } };
    // @ts-expect-error Older clients must reload, never bypass revision checking.
    const oldClientRequest = alice.mutation(api.privateTasks.edit, missingRevision);
    await expect(oldClientRequest).rejects.toThrow();
  });

  it("rejects commands that target another User's Task", async () => {
    const { alice, bob } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Private",
    });
    await bob.mutation(api.privateTasks.provision, {});
    await expect(bob.query(api.privateTasks.get, { taskId })).rejects.toThrow(
      "Task access denied.",
    );
    await expect(
      bob.mutation(api.privateTasks.edit, {
        expectedRevision: 0,
        taskId,
        fields: { title: "Changed" },
      }),
    ).rejects.toThrow("Task access denied.");
    await expect(
      bob.mutation(api.privateTasks.move, { expectedRevision: 0, taskId, state: "Archived" }),
    ).rejects.toThrow("Task access denied.");
    await expect(
      bob.mutation(api.privateTasks.remove, { expectedRevision: 0, taskId }),
    ).rejects.toThrow("Task access denied.");
    expect((await alice.query(api.privateTasks.list, firstPage)).page[0]).toMatchObject({
      id: taskId,
      title: "Private",
      taskState: "Active",
    });
  });

  it("checks current access before revision conflicts and clears revoked reads", async () => {
    const { alice, bob, backend } = setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Protected",
    });
    await bob.mutation(api.privateTasks.provision, {});
    await backend.run(async (ctx) => {
      const task = (await ctx.db.get("tasks", taskId))!;
      const users = await ctx.db
        .query("users")
        .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", issuer + "|bob"))
        .unique();
      await ctx.db.patch("collections", task.collectionId, { ownerUserId: users!._id });
    });
    expect((await alice.query(api.privateTasks.list, firstPage)).page).toEqual([]);
    await expect(alice.query(api.privateTasks.get, { taskId })).rejects.toThrow(
      "Task access denied.",
    );
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: -1,
        fields: { title: "Unauthorized" },
      }),
    ).rejects.toThrow("Task access denied.");
  });

  it("filters by local day and sorts in the requested order across pages", async () => {
    const { alice, backend } = setup();
    const today = "2026-12-03";
    const past = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Past",
      dueDate: "2026-12-01",
    });
    const undated = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "No due date",
    });
    const dueToday = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
      title: "Today",
      dueDate: today,
    });
    const newestUndated = await alice.mutation(api.privateTasks.create, {
      collectionId: await privateId(alice),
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

    await alice.mutation(api.privateTasks.move, {
      expectedRevision: 0,
      taskId: past,
      state: "Completed",
    });
    await alice.mutation(api.privateTasks.move, {
      expectedRevision: 0,
      taskId: dueToday,
      state: "Completed",
    });
    expect(await list({ state: "Completed", sort: "Oldest" })).toEqual([dueToday, past]);
    expect(await list({ state: "Completed", filter: "Past Due", today })).toEqual([past]);
  });
});
