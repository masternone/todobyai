// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./_generated/*.js", "!./**/*.test.ts"]);
const paginationOpts = { cursor: null, numItems: 20 };

async function setup() {
  const backend = convexTest(schema, modules);
  const issuer = "https://clerk.test";
  const alice = backend.withIdentity({ subject: "alice", issuer });
  const bob = backend.withIdentity({ subject: "bob", issuer });
  const casey = backend.withIdentity({ subject: "casey", issuer });
  const [source, destination] = await Promise.all([
    alice.mutation(api.collections.create, { name: "Groceries" }),
    bob.mutation(api.collections.create, { name: "Errands" }),
    casey.mutation(api.privateTasks.provision, {}),
  ]);
  const [sourceMembership, destinationMembership] = await backend.run((ctx) =>
    Promise.all(
      [source, destination].map((collectionId) =>
        ctx.db.insert("collectionMembers", {
          collectionId,
          issuer,
          clerkUserId: "casey",
          email: "casey@example.test",
        }),
      ),
    ),
  );
  const [caseyPrivate, alicePrivate] = await Promise.all(
    [casey, alice].map(async (user) => {
      const collections = await user.query(api.collections.list, {});
      return collections.find(({ kind }) => kind === "private")!.id;
    }),
  );

  return {
    backend,
    alice,
    bob,
    casey,
    source,
    destination,
    sourceMembership,
    destinationMembership,
    caseyPrivate,
    alicePrivate,
  };
}

describe("move a Task to another Collection", () => {
  it.each(["Active", "Completed", "Archived"] as const)(
    "keeps the same %s Task when moving between Private and shared Collections",
    async (state) => {
      const { backend, bob, casey, destination, caseyPrivate } = await setup();
      const taskId = await casey.mutation(api.privateTasks.create, {
        collectionId: caseyPrivate,
        title: "Buy apples",
        note: "Six for the pie",
        dueDate: "2026-12-13",
      });
      if (state === "Active") {
        // Records written before revisions were added start at zero.
        await backend.run((ctx) => ctx.db.patch("tasks", taskId, { revision: undefined }));
      } else {
        await casey.mutation(api.privateTasks.move, { taskId, expectedRevision: 0, state });
      }
      const original = (await casey.query(api.privateTasks.get, { taskId }))!;

      expect((await bob.query(api.privateTasks.list, { paginationOpts, state })).page).toEqual([]);
      expect(
        await casey.mutation(api.privateTasks.moveToCollection, {
          taskId,
          sourceCollectionId: caseyPrivate,
          destinationCollectionId: destination,
          expectedRevision: original.revision,
        }),
      ).toBe("Errands");
      expect((await bob.query(api.privateTasks.list, { paginationOpts, state })).page).toEqual([
        { ...original, collectionId: destination, revision: original.revision + 1 },
      ]);

      await casey.mutation(api.privateTasks.moveToCollection, {
        taskId,
        sourceCollectionId: destination,
        destinationCollectionId: caseyPrivate,
        expectedRevision: original.revision + 1,
      });
      expect((await bob.query(api.privateTasks.list, { paginationOpts, state })).page).toEqual([]);
      expect((await casey.query(api.privateTasks.list, { paginationOpts, state })).page).toEqual([
        { ...original, revision: original.revision + 2 },
      ]);
      expect(await backend.run((ctx) => ctx.db.query("tasks").take(2))).toHaveLength(1);
    },
  );

  it("moves visibility between shared Collections and rejects later edits from the source Owner", async () => {
    const { alice, bob, casey, source, destination } = await setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: source,
      title: "Pears",
    });
    await casey.mutation(api.privateTasks.moveToCollection, {
      taskId,
      sourceCollectionId: source,
      destinationCollectionId: destination,
      expectedRevision: 0,
    });
    expect((await alice.query(api.privateTasks.list, { paginationOpts })).page).toEqual([]);
    expect((await bob.query(api.privateTasks.list, { paginationOpts })).page).toMatchObject([
      { id: taskId, title: "Pears", collectionId: destination, revision: 1 },
    ]);
    await expect(alice.query(api.privateTasks.get, { taskId })).rejects.toThrow("access denied");
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 1,
        fields: { title: "Stale edit" },
      }),
    ).rejects.toThrow("access denied");
  });

  it("rejects a stale revision or a stale source even when the caller can access every Collection", async () => {
    const { alice, casey, source, destination, caseyPrivate } = await setup();
    const taskId = await alice.mutation(api.privateTasks.create, {
      collectionId: source,
      title: "Pears",
    });
    const move = {
      taskId,
      sourceCollectionId: source,
      destinationCollectionId: destination,
      expectedRevision: 0,
    };
    await alice.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { note: "Ripe" },
    });
    await expect(casey.mutation(api.privateTasks.moveToCollection, move)).rejects.toThrow(
      "Task changed.",
    );
    await casey.mutation(api.privateTasks.moveToCollection, { ...move, expectedRevision: 1 });
    await expect(
      casey.mutation(api.privateTasks.moveToCollection, {
        ...move,
        expectedRevision: 2,
        destinationCollectionId: caseyPrivate,
      }),
    ).rejects.toThrow("It is now in a different Collection.");
    expect(await casey.query(api.privateTasks.get, { taskId })).toMatchObject({
      collectionId: destination,
      revision: 2,
      note: "Ripe",
    });
  });

  it("rejects direct attempts to use another User's Private Collection, a deleted destination, or the current Collection", async () => {
    const { backend, casey, source, alicePrivate, destination } = await setup();
    const taskId = await casey.mutation(api.privateTasks.create, {
      collectionId: source,
      title: "Pears",
    });
    await backend.run((ctx) => ctx.db.delete("collections", destination));
    const move = (destinationCollectionId: typeof source) =>
      casey.mutation(api.privateTasks.moveToCollection, {
        taskId,
        sourceCollectionId: source,
        destinationCollectionId,
        expectedRevision: 0,
      });
    await expect(move(alicePrivate)).rejects.toThrow(
      "destination Collection is no longer available",
    );
    await expect(move(destination)).rejects.toThrow(
      "destination Collection is no longer available",
    );
    await expect(move(source)).rejects.toThrow("Choose a different Collection");
    expect(await casey.query(api.privateTasks.get, { taskId })).toMatchObject({
      collectionId: source,
      revision: 0,
    });
  });

  it.each(["source", "destination"] as const)(
    "rechecks %s membership during a concurrent removal",
    async (revoked) => {
      const {
        backend,
        alice,
        casey,
        source,
        destination,
        sourceMembership,
        destinationMembership,
      } = await setup();
      const taskId = await alice.mutation(api.privateTasks.create, {
        collectionId: source,
        title: "Pears",
      });
      const removal = backend.run((ctx) =>
        ctx.db.delete(
          "collectionMembers",
          revoked === "source" ? sourceMembership : destinationMembership,
        ),
      );
      const move = casey.mutation(api.privateTasks.moveToCollection, {
        taskId,
        sourceCollectionId: source,
        destinationCollectionId: destination,
        expectedRevision: 0,
      });
      await Promise.all([
        removal,
        expect(move).rejects.toThrow(
          revoked === "source"
            ? "Task is no longer accessible"
            : "destination Collection is no longer available",
        ),
      ]);
      expect(await alice.query(api.privateTasks.get, { taskId })).toMatchObject({
        collectionId: source,
        revision: 0,
      });
    },
  );
});
