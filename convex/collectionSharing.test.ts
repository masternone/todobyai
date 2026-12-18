// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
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
    await backend.run((ctx) => ctx.db.delete("collectionMembers", member.id));
    await expect(bob.query(api.privateTasks.get, { taskId: aliceTask })).rejects.toThrow(
      "access denied",
    );
    expect((await bob.query(api.privateTasks.list, pagination)).page).toEqual([]);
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
