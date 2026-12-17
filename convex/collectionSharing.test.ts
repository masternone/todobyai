// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { Webhook } from "standardwebhooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./_generated/*.js", "!./**/*.test.ts"]);
const pagination = { paginationOpts: { cursor: null, numItems: 20 } };
const bobEmail = "bob.chores+home@example.test";

async function setup() {
  const backend = convexTest(schema, modules);
  const issuer = "https://clerk.test";
  const alice = backend.withIdentity({ subject: "alice", issuer });
  const bob = backend.withIdentity({ subject: "bob", issuer });
  const stranger = backend.withIdentity({ subject: "stranger", issuer });
  const collectionId = await alice.mutation(api.collections.create, { name: "Groceries" });
  const addBob = (email = bobEmail) =>
    alice.action(api.collectionSharing.addMember, { collectionId, email });
  return { backend, issuer, alice, bob, stranger, collectionId, addBob };
}

function clerkUser(id: string, email: string, status = "verified") {
  return { id, email_addresses: [{ email_address: email, verification: { status } }] };
}

function mockLookup(users: ReturnType<typeof clerkUser>[] = [clerkUser("bob", bobEmail)]) {
  const fetchMock = vi.fn(async (_url: string) => Response.json(users));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fixture"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("lists owned and transferred Collections past the previous 100-Collection cap", async () => {
  const { alice, bob, collectionId } = await setup();
  for (let index = 0; index < 101; index++)
    await bob.mutation(api.collections.create, { name: "List " + index });
  await alice.mutation(internal.collectionSharing.grantMembership, {
    collectionId,
    clerkUserId: "bob",
    email: bobEmail,
  });
  const {
    page: [member],
  } = await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination });
  await alice.mutation(api.collectionSharing.transfer, { collectionId, memberId: member.id });
  const choices = await bob.query(api.collections.list, {});
  expect(choices).toHaveLength(103);
  expect(choices.every((choice) => choice.isOwner)).toBe(true);
  const taskId = await bob.mutation(api.privateTasks.create, {
    collectionId,
    title: "Transferred",
  });
  expect((await bob.query(api.privateTasks.list, pagination)).page.map((task) => task.id)).toEqual([
    taskId,
  ]);
});

describe("Clerk identity deletion", () => {
  const secret = `whsec_${btoa("test-endpoint-secret")}`;
  const endpoint = "/clerk/webhook";

  beforeEach(() => {
    vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", "https://clerk.test");
    vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", secret);
  });

  function delivery(id: string, type = "user.deleted", key = secret) {
    const body = JSON.stringify({ type, data: { id } });
    const now = new Date();
    return {
      method: "POST",
      body,
      headers: {
        "svix-id": "msg_fixture",
        "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
        "svix-signature": new Webhook(key).sign("msg_fixture", now, body),
      },
    };
  }

  it("rejects missing, mismatched or tampered signatures and ignores other events", async () => {
    const { backend, alice } = await setup();
    const signed = delivery("alice");
    for (const invalid of [
      { ...signed, headers: {} },
      delivery("alice", "user.deleted", `whsec_${btoa("other-endpoint")}`),
      { ...signed, body: signed.body + " " },
      delivery(""),
    ])
      expect((await backend.fetch(endpoint, invalid)).status).toBe(400);
    expect((await backend.fetch(endpoint, delivery("alice", "user.updated"))).status).toBe(204);
    vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", undefined);
    expect((await backend.fetch(endpoint, signed)).status).toBe(503);
    expect(await alice.query(api.collections.list, {})).toHaveLength(2);
    expect(await backend.run((ctx) => ctx.db.query("deletedIdentities").first())).toBeNull();
  });

  it("records repeat deliveries once even before provisioning and blocks transfer to a deleted Member", async () => {
    const { backend, alice, bob, collectionId, issuer } = await setup();
    await alice.mutation(internal.collectionSharing.grantMembership, {
      collectionId,
      clerkUserId: "bob",
      email: bobEmail,
    });
    const memberId = (
      await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination })
    ).page[0].id;
    const signed = delivery("bob");
    for (let attempt = 0; attempt < 2; attempt++)
      expect((await backend.fetch(endpoint, signed)).status).toBe(204);
    await expect(bob.mutation(api.privateTasks.provision, {})).rejects.toThrow(
      "no longer available",
    );
    await expect(bob.query(api.privateTasks.list, pagination)).rejects.toThrow(
      "no longer available",
    );
    await expect(
      alice.mutation(api.collectionSharing.transfer, { collectionId, memberId }),
    ).rejects.toThrow("no longer available");
    await backend.run(async (ctx) => {
      expect(await ctx.db.query("deletedIdentities").collect()).toMatchObject([
        { issuer, clerkUserId: "bob" },
      ]);
      expect(await ctx.db.query("users").collect()).toHaveLength(1);
      expect(await ctx.db.query("collections").collect()).toHaveLength(2);
    });
  });

  it("retains all Tasks and ownership while only surviving Members can work on shared Tasks", async () => {
    const { backend, alice, bob, collectionId, issuer } = await setup();
    const email = "alice@example.test";
    await alice.mutation(internal.collections.saveOwnerEmail, { email });
    await alice.mutation(internal.collectionSharing.grantMembership, {
      collectionId,
      clerkUserId: "bob",
      email: bobEmail,
    });
    const solo = await alice.mutation(api.collections.create, { name: "Solo" });
    const owned = await alice.query(api.collections.list, {});
    const personal = owned.find((collection) => collection.kind === "private")!.id;
    const taskId = await alice.mutation(api.privateTasks.create, { collectionId, title: "Shared" });
    for (const id of [personal, solo])
      await alice.mutation(api.privateTasks.create, { collectionId: id, title: "Hidden" });
    const confirmed = await alice.action(api.collectionSharing.previewDeletion, { collectionId });
    const snapshot = () =>
      backend.run(async (ctx) => ({
        collections: await ctx.db.query("collections").collect(),
        tasks: await ctx.db.query("tasks").collect(),
      }));
    const before = await snapshot();
    expect(before.tasks).toHaveLength(3);
    expect((await bob.query(api.collections.list, {}))[0].ownerEmail).toBe(email);
    expect((await backend.fetch(endpoint, delivery("alice"))).status).toBe(204);
    expect(await snapshot()).toEqual(before);
    expect(await bob.query(api.collections.list, {})).toMatchObject([
      { id: collectionId, isOwner: false, ownerEmail: null },
    ]);
    expect((await bob.query(api.privateTasks.list, pagination)).page).toMatchObject([
      { id: taskId },
    ]);
    const replacement = backend.withIdentity({ issuer, subject: "replacement", email });
    expect((await replacement.query(api.privateTasks.list, pagination)).page).toEqual([]);
    for (const id of [personal, solo])
      await expect(
        bob.mutation(api.privateTasks.create, { collectionId: id, title: "Denied" }),
      ).rejects.toThrow("access denied");
    const memberId = (
      await bob.query(api.collectionSharing.listMembers, { collectionId, ...pagination })
    ).page[0].id;
    for (const actor of [alice, bob]) {
      const reason = actor === alice ? "no longer available" : "Only the Owner";
      await expect(
        actor.mutation(api.collections.rename, { collectionId, name: "New" }),
      ).rejects.toThrow(reason);
      await expect(
        actor.mutation(api.collectionSharing.transfer, { collectionId, memberId }),
      ).rejects.toThrow(reason);
      await expect(
        actor.mutation(api.collectionSharing.removeMember, { collectionId, memberId }),
      ).rejects.toThrow(reason);
      await expect(
        actor.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed }),
      ).rejects.toThrow(reason);
    }
    await expect(alice.action(api.collections.syncOwner, {})).rejects.toThrow(
      "no longer available",
    );
    await expect(
      alice.mutation(api.privateTasks.remove, { taskId, expectedRevision: 0 }),
    ).rejects.toThrow("no longer available");
    await bob.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { title: "Pears" },
    });
    expect((await bob.query(api.privateTasks.list, pagination)).page).toMatchObject([
      { title: "Pears" },
    ]);
  });
});

describe("Collection sharing", () => {
  it("checks the current Owner and protects Private before calling Clerk", async () => {
    const { backend, alice, bob, collectionId, addBob } = await setup();
    const fetchMock = mockLookup();
    const privateId = (await alice.query(api.collections.list, {})).find(
      (c) => c.kind === "private",
    )!.id;
    await expect(
      backend.action(api.collectionSharing.addMember, { collectionId, email: bobEmail }),
    ).rejects.toThrow("Sign in");
    await expect(
      bob.action(api.collectionSharing.addMember, { collectionId, email: bobEmail }),
    ).rejects.toThrow("Only the Owner");
    await expect(
      alice.action(api.collectionSharing.addMember, { collectionId: privateId, email: bobEmail }),
    ).rejects.toThrow("Private cannot be shared");
    for (const email of [
      "bob",
      "bob@example",
      "bob..chores@example.test",
      "bob@example.test,another@example.test",
    ]) {
      await expect(addBob(email)).rejects.toThrow("complete email address");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the full address and its own verification status, without exposing candidates", async () => {
    const { alice, bob, collectionId, addBob } = await setup();
    const eligible = clerkUser("bob", bobEmail);
    const unverified = clerkUser("bob", bobEmail, "unverified");
    unverified.email_addresses.push(...clerkUser("bob", "different@example.test").email_addresses);
    for (const [results, email] of [
      [[], bobEmail],
      [[unverified], bobEmail],
      [[eligible], "bobchores+home@example.test"],
      [[eligible], "bob.chores@example.test"],
      [[eligible, clerkUser("other", bobEmail)], bobEmail],
    ] as const) {
      mockLookup([...results]);
      await expect(addBob(email)).rejects.toThrow("register and verify this email");
    }
    expect(await bob.query(api.collections.list, {})).toEqual([]);
    expect(
      (await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination })).page,
    ).toEqual([]);

    const fetchMock = mockLookup([clerkUser("bob", bobEmail.toUpperCase())]);
    expect(await addBob(`  ${bobEmail.toUpperCase()} `)).toBe("added");
    const [[request]] = fetchMock.mock.calls;
    const url = new URL(request);
    expect(url.origin + url.pathname).toBe("https://api.clerk.com/v1/users");
    expect(url.searchParams.get("email_address")).toBe(bobEmail);
    expect(url.searchParams.has("query")).toBe(false);
    expect(
      (await bob.query(api.collections.list, {})).map(({ id, isOwner }) => ({ id, isOwner })),
    ).toEqual([{ id: collectionId, isOwner: false }]);
  });

  it("reports lookup failures without granting access", async () => {
    const { addBob, bob } = await setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("upstream details", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ unexpected: true }))
      .mockRejectedValueOnce(new Error("network details"));
    vi.stubGlobal("fetch", fetchMock);
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(addBob()).rejects.toThrow("Could not check that email with Clerk");
    }
    expect(await bob.query(api.collections.list, {})).toEqual([]);
  });

  it("serializes concurrent grants, including grants through different verified addresses", async () => {
    const { alice, bob, collectionId, addBob } = await setup();
    const alias = "other-bob@example.test";
    vi.stubGlobal("fetch", (url: string) => {
      const email = new URL(url).searchParams.get("email_address")!;
      return Response.json([clerkUser(email === "alice@example.test" ? "alice" : "bob", email)]);
    });
    expect((await Promise.all([addBob(), addBob(alias)])).sort()).toEqual([
      "added",
      "already-member",
    ]);
    expect(await addBob()).toBe("already-member");
    expect(await addBob("alice@example.test")).toBe("already-member");
    const { page } = await bob.query(api.collectionSharing.listMembers, {
      collectionId,
      ...pagination,
    });
    expect(page).toHaveLength(1);
    expect([bobEmail, alias]).toContain(page[0].email);
    expect(Object.keys(page[0]).sort()).toEqual(["email", "id"]);
    await expect(
      bob.action(api.collectionSharing.addMember, { collectionId, email: alias }),
    ).rejects.toThrow("Only the Owner");
    await expect(
      bob.mutation(api.collections.rename, { collectionId, name: "Stolen" }),
    ).rejects.toThrow("Only the Owner");
    expect(await alice.query(api.collections.list, {})).toContainEqual(
      expect.objectContaining({ id: collectionId, isOwner: true }),
    );
  });

  it("rechecks ownership after the lookup, before any grant is written", async () => {
    const { backend, bob, collectionId, addBob } = await setup();
    await bob.mutation(api.privateTasks.provision, {});
    const bobId = (await bob.query(api.collections.list, {}))[0].ownerId;
    vi.stubGlobal("fetch", async () => {
      await backend.run((ctx) => ctx.db.patch("collections", collectionId, { ownerUserId: bobId }));
      return Response.json([clerkUser("stranger", bobEmail)]);
    });
    await expect(addBob()).rejects.toThrow("Only the Owner");
    expect(
      (await bob.query(api.collectionSharing.listMembers, { collectionId, ...pagination })).page,
    ).toEqual([]);
  });

  it("shares the full Task workflow and rejects direct calls after access is lost", async () => {
    const { backend, issuer, alice, bob, stranger, collectionId, addBob } = await setup();
    mockLookup();
    const other = await alice.mutation(api.collections.create, { name: "Unshared" });
    const privateId = (await alice.query(api.collections.list, {})).find(
      (c) => c.kind === "private",
    )!.id;
    const [unsharedTask, privateTask, aliceTask] = await Promise.all(
      [other, privateId, collectionId].map((id) =>
        alice.mutation(api.privateTasks.create, { collectionId: id, title: "Alice's Task" }),
      ),
    );
    await addBob();
    const taskId = await bob.mutation(api.privateTasks.create, { collectionId, title: "Apples" });
    expect(
      (await bob.query(api.privateTasks.list, pagination)).page.map((task) => task.id).sort(),
    ).toEqual([aliceTask, taskId].sort());
    for (const id of [unsharedTask, privateTask]) {
      await expect(bob.query(api.privateTasks.get, { taskId: id })).rejects.toThrow(
        "access denied",
      );
    }
    const wrongIssuer = backend.withIdentity({
      subject: "bob",
      issuer: "https://another-clerk.test",
    });
    await expect(wrongIssuer.query(api.privateTasks.get, { taskId })).rejects.toThrow(
      "access denied",
    );
    await expect(stranger.query(api.privateTasks.get, { taskId })).rejects.toThrow("access denied");
    await expect(
      stranger.query(api.collectionSharing.listMembers, { collectionId, ...pagination }),
    ).rejects.toThrow("access denied");
    await expect(
      stranger.mutation(api.privateTasks.create, { collectionId, title: "Stolen" }),
    ).rejects.toThrow("access denied");
    await expect(
      stranger.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 0,
        fields: { title: "Stolen" },
      }),
    ).rejects.toThrow("access denied");
    await expect(
      stranger.mutation(api.privateTasks.move, { taskId, expectedRevision: 0, state: "Completed" }),
    ).rejects.toThrow("access denied");
    await expect(
      stranger.mutation(api.privateTasks.remove, { taskId, expectedRevision: 0 }),
    ).rejects.toThrow("access denied");
    expect((await stranger.query(api.privateTasks.list, pagination)).page).toEqual([]);

    await bob.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { title: "Pears" },
    });
    await expect(
      alice.mutation(api.privateTasks.edit, {
        taskId,
        expectedRevision: 0,
        fields: { title: "Stale" },
      }),
    ).rejects.toThrow("changed");
    for (const [revision, state] of (
      ["Completed", "Active", "Archived", "Active"] as const
    ).entries()) {
      await bob.mutation(api.privateTasks.move, { taskId, expectedRevision: revision + 1, state });
      expect(await alice.query(api.privateTasks.get, { taskId })).toMatchObject({
        title: "Pears",
        taskState: state,
      });
    }
    await bob.mutation(api.privateTasks.remove, { taskId, expectedRevision: 5 });
    expect(await alice.query(api.privateTasks.get, { taskId })).toBeNull();

    const {
      page: [member],
    } = await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination });
    expect(await backend.run((ctx) => ctx.db.get("collectionMembers", member.id))).toMatchObject({
      issuer,
      clerkUserId: "bob",
    });
    await alice.mutation(api.collectionSharing.removeMember, { collectionId, memberId: member.id });
    await expect(
      bob.mutation(api.privateTasks.edit, {
        taskId: aliceTask,
        expectedRevision: 0,
        fields: { title: "Late edit" },
      }),
    ).rejects.toThrow("access denied");
    await expect(bob.query(api.privateTasks.get, { taskId: aliceTask })).rejects.toThrow(
      "access denied",
    );
    expect((await bob.query(api.privateTasks.list, pagination)).page).toEqual([]);
  });

  it("transfers only to a current Member and preserves Tasks when the old Owner leaves", async () => {
    const { alice, bob, collectionId, addBob } = await setup();
    mockLookup();
    await addBob();
    const {
      page: [member],
    } = await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination });
    const target = { collectionId, memberId: member.id };
    const taskId = await alice.mutation(api.privateTasks.create, { collectionId, title: "Milk" });
    await expect(alice.mutation(api.collectionSharing.leave, { collectionId })).rejects.toThrow(
      "Transfer ownership",
    );
    await expect(bob.mutation(api.collectionSharing.removeMember, target)).rejects.toThrow(
      "Only the Owner",
    );
    await expect(bob.mutation(api.collectionSharing.transfer, target)).rejects.toThrow(
      "Only the Owner",
    );
    const duplicate = await bob.mutation(api.collections.create, { name: "Groceries" });
    await expect(alice.mutation(api.collectionSharing.transfer, target)).rejects.toThrow(
      "Rename one",
    );
    await bob.mutation(api.collections.rename, { collectionId: duplicate, name: "Mine" });
    await alice.mutation(api.collectionSharing.transfer, target);
    const formerOwner = await bob.query(api.collectionSharing.listMembers, {
      collectionId,
      ...pagination,
    });
    expect(formerOwner.page).toEqual([{ id: expect.any(String), email: null }]);
    for (const [session, isOwner] of [
      [alice, false],
      [bob, true],
    ] as const) {
      const choices = await session.query(api.collections.list, {});
      expect(choices.find((choice) => choice.id === collectionId)?.isOwner).toBe(isOwner);
    }
    await expect(alice.mutation(api.collectionSharing.removeMember, target)).rejects.toThrow(
      "Only the Owner",
    );
    await expect(bob.mutation(api.collectionSharing.transfer, target)).rejects.toThrow("no longer");
    await alice.mutation(api.privateTasks.edit, {
      taskId,
      expectedRevision: 0,
      fields: { title: "Oats" },
    });
    await alice.mutation(api.collectionSharing.leave, { collectionId });
    await expect(alice.query(api.privateTasks.get, { taskId })).rejects.toThrow("access denied");
    expect(await bob.query(api.privateTasks.get, { taskId })).toMatchObject({ title: "Oats" });
  });

  it("requires a current Owner confirmation even when edits leave the count unchanged", async () => {
    const { alice, bob, collectionId, addBob, backend } = await setup();
    mockLookup();
    await addBob();
    const taskId = await bob.mutation(api.privateTasks.create, { collectionId, title: "Milk" });
    const preview = () => alice.action(api.collectionSharing.previewDeletion, { collectionId });
    const confirmed = await preview();
    expect(confirmed).toMatchObject({ name: "Groceries", taskCount: 1 });
    await expect(
      bob.action(api.collectionSharing.previewDeletion, { collectionId }),
    ).rejects.toThrow("Only the Owner");
    await expect(
      bob.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed }),
    ).rejects.toThrow("Only the Owner");
    await bob.mutation(api.privateTasks.move, { taskId, expectedRevision: 0, state: "Archived" });
    await expect(
      alice.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed }),
    ).rejects.toThrow("changed");
    const updated = await preview();
    expect(updated.taskCount).toBe(1);
    await alice.mutation(api.collectionSharing.deleteCollection, {
      collectionId,
      confirmed: updated,
    });
    expect(await bob.query(api.collections.list, {})).toEqual([]);
    expect(await backend.run((ctx) => ctx.db.get("tasks", taskId))).toBeNull();
    expect(await backend.run((ctx) => ctx.db.query("collectionMembers").first())).toBeNull();
    await expect(
      alice.mutation(api.privateTasks.create, { collectionId, title: "Too late" }),
    ).rejects.toThrow("access denied");
  });

  it("counts moved Tasks on both sides and invalidates confirmation when membership changes", async () => {
    const { alice, collectionId, addBob } = await setup();
    const destinationCollectionId = await alice.mutation(api.collections.create, {
      name: "Shopping",
    });
    const taskId = await alice.mutation(api.privateTasks.create, { collectionId, title: "Milk" });
    await alice.mutation(api.privateTasks.moveToCollection, {
      taskId,
      sourceCollectionId: collectionId,
      destinationCollectionId,
      expectedRevision: 0,
    });
    const confirmed = await alice.action(api.collectionSharing.previewDeletion, { collectionId });
    expect(confirmed.taskCount).toBe(0);
    const destination = await alice.action(api.collectionSharing.previewDeletion, {
      collectionId: destinationCollectionId,
    });
    expect(destination.taskCount).toBe(1);
    mockLookup();
    await addBob();
    await expect(
      alice.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed }),
    ).rejects.toThrow("changed");
  });

  it("counts legacy Tasks across pages and revokes access before cleanup finishes", async () => {
    const { backend, alice, bob, collectionId, addBob } = await setup();
    mockLookup();
    await addBob();
    await backend.run(async (ctx) => {
      await ctx.db.patch("collections", collectionId, { taskCount: undefined });
      for (let i = 0; i < 260; i++) {
        await ctx.db.insert("tasks", {
          collectionId,
          title: `Task ${i}`,
          taskState: "Active",
          note: null,
          dueDate: null,
          createdDate: "2026-12-01",
          modifiedDate: "2026-12-01",
        });
      }
    });
    const confirmed = await alice.action(api.collectionSharing.previewDeletion, { collectionId });
    expect(confirmed.taskCount).toBe(260);
    vi.useFakeTimers();
    try {
      await alice.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed });
      const remaining = await backend.run((ctx) => ctx.db.query("tasks").first());
      expect(remaining).toBeTruthy();
      await expect(bob.query(api.privateTasks.get, { taskId: remaining!._id })).rejects.toThrow(
        "access denied",
      );
      expect(await bob.query(api.collections.list, {})).toEqual([]);
      await backend.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect(await backend.run((ctx) => ctx.db.query("tasks").first())).toBeNull();
      expect(await backend.run((ctx) => ctx.db.query("collectionMembers").first())).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets a sole Owner delete a shared Collection but protects Private", async () => {
    const { alice, collectionId, addBob } = await setup();
    mockLookup();
    await addBob();
    const {
      page: [member],
    } = await alice.query(api.collectionSharing.listMembers, { collectionId, ...pagination });
    const privateId = (await alice.query(api.collections.list, {})).find(
      (choice) => choice.kind === "private",
    )!.id;
    const target = { collectionId: privateId, memberId: member.id };
    await expect(alice.mutation(api.collectionSharing.removeMember, target)).rejects.toThrow(
      "Private",
    );
    await expect(alice.mutation(api.collectionSharing.transfer, target)).rejects.toThrow("Private");
    await expect(
      alice.mutation(api.collectionSharing.leave, { collectionId: privateId }),
    ).rejects.toThrow("Private");
    await expect(
      alice.action(api.collectionSharing.previewDeletion, { collectionId: privateId }),
    ).rejects.toThrow("Private");
    await alice.mutation(api.collectionSharing.removeMember, { collectionId, memberId: member.id });
    const confirmed = await alice.action(api.collectionSharing.previewDeletion, { collectionId });
    await expect(
      alice.mutation(api.collectionSharing.deleteCollection, {
        collectionId: privateId,
        confirmed,
      }),
    ).rejects.toThrow("Private");
    await alice.mutation(api.collectionSharing.deleteCollection, { collectionId, confirmed });
    expect((await alice.query(api.collections.list, {})).map((choice) => choice.id)).toEqual([
      privateId,
    ]);
  });

  it("keeps same-named Collections and their Owner emails distinct", async () => {
    const { alice, bob, stranger, collectionId, addBob } = await setup();
    mockLookup();
    const second = await stranger.mutation(api.collections.create, { name: "Groceries" });
    await Promise.all([
      alice.mutation(internal.collections.saveOwnerEmail, { email: "alice@example.test" }),
      stranger.mutation(internal.collections.saveOwnerEmail, { email: "stranger@example.test" }),
      addBob(),
      stranger.action(api.collectionSharing.addMember, { collectionId: second, email: bobEmail }),
    ]);
    expect(await bob.query(api.collections.list, {})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: collectionId,
          name: "Groceries",
          ownerEmail: "alice@example.test",
          isOwner: false,
        }),
        expect.objectContaining({
          id: second,
          name: "Groceries",
          ownerEmail: "stranger@example.test",
          isOwner: false,
        }),
      ]),
    );
  });
});
