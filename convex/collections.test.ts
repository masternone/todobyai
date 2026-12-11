// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import type { FunctionReturnType } from "convex/server";
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./_generated/*.js", "!./**/*.test.ts"]);
const firstPage = { paginationOpts: { numItems: 50, cursor: null } };
function setup() {
  const backend = convexTest(schema, modules);
  return {
    backend,
    alice: backend.withIdentity({ subject: "alice", issuer: "https://clerk.test" }),
    bob: backend.withIdentity({ subject: "bob", issuer: "https://clerk.test" }),
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("owned Collections", () => {
  it("creates multiple owned Collections and scopes names to each Owner", async () => {
    const { alice, bob } = setup();
    const groceries = await alice.mutation(api.collections.create, { name: " Groceries " });
    await alice.mutation(api.collections.create, { name: "House" });
    const other = await bob.mutation(api.collections.create, { name: "Groceries" });
    expect(other).not.toBe(groceries);
    const choices = await alice.query(api.collections.list, {});
    expect(choices.map((c) => c.name).sort()).toEqual(["Groceries", "House", "Private"]);
    expect(choices.every((c) => c.isOwner && c.ownerId === choices[0].ownerId)).toBe(true);
    expect((await bob.query(api.collections.list, {})).map((c) => c.id)).not.toContain(groceries);
  });

  it("rejects blank, reserved and duplicate names on create and rename", async () => {
    const { alice } = setup();
    const id = await alice.mutation(api.collections.create, { name: "Groceries" });
    for (const name of [" ", "Private", " private ", "PRIVATE", "x".repeat(101)]) {
      await expect(alice.mutation(api.collections.create, { name })).rejects.toThrow();
      await expect(
        alice.mutation(api.collections.rename, { collectionId: id, name }),
      ).rejects.toThrow();
    }
    await expect(alice.mutation(api.collections.create, { name: " Groceries " })).rejects.toThrow(
      "already own",
    );
    const other = await alice.mutation(api.collections.create, { name: "House" });
    await expect(
      alice.mutation(api.collections.rename, { collectionId: other, name: "Groceries" }),
    ).rejects.toThrow("already own");
    await alice.mutation(api.collections.rename, { collectionId: id, name: "Groceries" });
  });

  it("serializes competing creation, renaming, and create versus rename", async () => {
    const { alice } = setup();
    const results = await Promise.allSettled(
      [1, 2].map(() => alice.mutation(api.collections.create, { name: "Groceries" })),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const ids = await Promise.all(
      ["One", "Two"].map((name) => alice.mutation(api.collections.create, { name })),
    );
    const renames = await Promise.allSettled(
      ids.map((collectionId) =>
        alice.mutation(api.collections.rename, { collectionId, name: "House" }),
      ),
    );
    expect(renames.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const mixed = await Promise.allSettled([
      alice.mutation(api.collections.create, { name: "Family" }),
      alice.mutation(api.collections.rename, { collectionId: ids[0], name: "Family" }),
    ]);
    expect(mixed.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("enforces Owner-only rename and protects Private on the server", async () => {
    const { alice, bob, backend } = setup();
    const collectionId = await alice.mutation(api.collections.create, { name: "Groceries" });
    const privateId = (await alice.query(api.collections.list, {})).find(
      (c) => c.kind === "private",
    )!.id;
    await expect(
      bob.mutation(api.collections.rename, { collectionId, name: "Stolen" }),
    ).rejects.toThrow("access denied");
    await expect(
      alice.mutation(api.collections.rename, { collectionId: privateId, name: "Mine" }),
    ).rejects.toThrow("Private cannot");
    await expect(backend.query(api.collections.list, {})).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.collections.create, { name: "Unauthenticated" }),
    ).rejects.toThrow("Sign in");
    await expect(
      backend.mutation(api.collections.rename, { collectionId, name: "Unauthenticated" }),
    ).rejects.toThrow("Sign in");
  });

  it("requires an accessible destination and retains Task identity, fields and revision on rename", async () => {
    const { alice, bob, backend } = setup();
    const collectionId = await alice.mutation(api.collections.create, { name: "Groceries" });
    await expect(
      // @ts-expect-error Requests from older or forged clients must select a destination.
      alice.mutation(api.privateTasks.create, { title: "No destination" }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.privateTasks.create, { title: "Forged", collectionId }),
    ).rejects.toThrow("access denied");
    const taskId = await alice.mutation(api.privateTasks.create, {
      title: "Apples",
      note: "Six",
      collectionId,
    });
    const before = await backend.run((ctx) => ctx.db.get("tasks", taskId));
    await alice.mutation(api.collections.rename, { collectionId, name: "Food" });
    expect(await backend.run((ctx) => ctx.db.get("tasks", taskId))).toEqual(before);
    expect((await alice.query(api.privateTasks.list, firstPage)).page[0]).toMatchObject({
      id: taskId,
      collectionId,
    });
    await alice.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { note: "Seven" },
    });
    await alice.mutation(api.privateTasks.move, { taskId, expectedRevision: 1, state: "Archived" });
    expect(
      (await alice.query(api.privateTasks.list, { ...firstPage, state: "Archived" })).page[0].id,
    ).toBe(taskId);
    for (const call of [
      () => bob.query(api.privateTasks.get, { taskId }),
      () =>
        bob.mutation(api.privateTasks.edit, {
          taskId,
          expectedRevision: 2,
          fields: { title: "Stolen" },
        }),
      () => bob.mutation(api.privateTasks.move, { taskId, expectedRevision: 2, state: "Active" }),
      () => bob.mutation(api.privateTasks.remove, { taskId, expectedRevision: 2 }),
    ])
      await expect(call()).rejects.toThrow("access denied");
    expect(
      (await bob.query(api.privateTasks.list, { ...firstPage, state: "Archived" })).page,
    ).toEqual([]);
  });

  it("merges indexed Task pages across Collections without gaps or duplication", async () => {
    const { alice, backend } = setup();
    const ids = await Promise.all(
      ["Groceries", "House"].map((name) => alice.mutation(api.collections.create, { name })),
    );
    const tasks = [];
    for (let n = 0; n < 6; n++) {
      const id = await alice.mutation(api.privateTasks.create, {
        title: String(n),
        collectionId: ids[n % 2],
        dueDate: n % 3 === 0 ? null : `2026-12-0${n}`,
      });
      await backend.run((ctx) =>
        ctx.db.patch("tasks", id, {
          createdDate: "2026-12-01T00:00:00.000Z",
          modifiedDate: `2026-12-0${n + 1}T00:00:00.000Z`,
        }),
      );
      tasks.push(id);
    }
    for (const sort of ["Newest", "Oldest", "Recently Modified", "By Due Date"] as const) {
      let cursor: string | null = null;
      const found: string[] = [];
      for (let n = 0; n < 10; n++) {
        const page: FunctionReturnType<typeof api.privateTasks.list> = await alice.query(
          api.privateTasks.list,
          { sort, paginationOpts: { numItems: 1, cursor } },
        );
        found.push(...page.page.map((t) => t.id));
        cursor = page.continueCursor;
        if (page.isDone) break;
      }
      expect(new Set(found).size).toBe(found.length);
      if (sort === "By Due Date") expect(found).toEqual([tasks[1], tasks[2], tasks[4], tasks[5]]);
      else expect(found).toEqual(sort === "Oldest" ? tasks : [...tasks].reverse());
    }
    expect(
      (
        await alice.query(api.privateTasks.list, {
          ...firstPage,
          filter: "Past Due",
          today: "2026-12-04",
        })
      ).page.map((t) => t.id),
    ).toEqual([tasks[2], tasks[1]]);
  });

  it("loads Owner email from Clerk and keeps the write internal", async () => {
    const { alice, backend } = setup();
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fixture");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "alice",
          primary_email_address_id: "email_1",
          email_addresses: [
            {
              id: "email_1",
              email_address: "alice@example.test",
              verification: { status: "verified" },
            },
          ],
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await alice.action(api.collections.syncOwner, {});
    expect((await alice.query(api.collections.list, {}))[0].ownerEmail).toBe("alice@example.test");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.clerk.com/v1/users/alice");
    await expect(backend.action(api.collections.syncOwner, {})).rejects.toThrow("Sign in");
    await alice.mutation(internal.collections.saveOwnerEmail, { email: null });
    expect((await alice.query(api.collections.list, {}))[0].ownerEmail).toBeNull();
  });
});
