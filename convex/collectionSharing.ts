import type { UserIdentity } from "convex/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  env,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  findMembership,
  ownedCollections,
  recordCollectionChange,
  requireCollectionAccess,
  requireCollectionOwner,
} from "./model/collectionAccess";
import {
  ensurePrivateCollection,
  findUser,
  requireActiveIdentity,
  requireIdentity,
} from "./model/privateCollection";

const addResult = v.union(v.literal("added"), v.literal("already-member"));
const lookupError = "Could not check that email with Clerk. Try again later.";

export const listMembers = query({
  args: { collectionId: v.id("collections"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({ id: v.id("collectionMembers"), email: v.union(v.string(), v.null()) }),
  ),
  handler: async (ctx, { collectionId, paginationOpts }) => {
    await requireCollectionAccess(ctx, await requireIdentity(ctx), collectionId);
    const result = await ctx.db
      .query("collectionMembers")
      .withIndex("by_collectionId_and_issuer_and_clerkUserId", (q) =>
        q.eq("collectionId", collectionId),
      )
      .paginate(paginationOpts);
    return {
      ...result,
      page: result.page.map(({ _id, email }) => ({ id: _id, email: email ?? null })),
    };
  },
});

export const addMember = action({
  args: { collectionId: v.id("collections"), email: v.string() },
  returns: addResult,
  handler: async (ctx, { collectionId, email: input }): Promise<Infer<typeof addResult>> => {
    await ctx.runQuery(internal.collectionSharing.checkOwner, { collectionId });
    const email = input.trim().toLowerCase();
    if (!isCompleteEmail(email)) throw new ConvexError("Enter a complete email address.");

    const clerkUserId = await lookupVerifiedUser(email);
    if (!clerkUserId) {
      throw new ConvexError(
        "Ask the recipient to register and verify this email in Todo by AI, then try again.",
      );
    }
    return await ctx.runMutation(internal.collectionSharing.grantMembership, {
      collectionId,
      clerkUserId,
      email,
    });
  },
});

export const checkOwner = internalQuery({
  args: { collectionId: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, { collectionId }) => {
    await requireShareableCollectionOwner(ctx, await requireIdentity(ctx), collectionId);
    return null;
  },
});

export const grantMembership = internalMutation({
  args: { collectionId: v.id("collections"), clerkUserId: v.string(), email: v.string() },
  returns: addResult,
  handler: async (ctx, { collectionId, clerkUserId, email }) => {
    const identity = await requireIdentity(ctx);
    const collection = await requireShareableCollectionOwner(ctx, identity, collectionId);
    await requireActiveIdentity(ctx, identity.issuer, clerkUserId);
    if (
      identity.subject === clerkUserId ||
      (await findMembership(ctx, collectionId, identity.issuer, clerkUserId))
    ) {
      return "already-member";
    }
    await recordCollectionChange(ctx, collection);
    await ctx.db.insert("collectionMembers", {
      collectionId,
      issuer: identity.issuer,
      clerkUserId,
      email,
    });
    return "added";
  },
});

async function requireShareableCollectionOwner(
  ctx: QueryCtx,
  identity: UserIdentity,
  collectionId: Id<"collections">,
) {
  const collection = await requireCollectionOwner(ctx, identity, collectionId);
  if (collection.kind === "private") throw new ConvexError("Private cannot be shared.");
  return collection;
}

const memberArgs = { collectionId: v.id("collections"), memberId: v.id("collectionMembers") };

async function managedMember(
  ctx: QueryCtx,
  collectionId: Id<"collections">,
  memberId: Id<"collectionMembers">,
) {
  const identity = await requireIdentity(ctx);
  const collection = await requireShareableCollectionOwner(ctx, identity, collectionId);
  const member = await ctx.db.get("collectionMembers", memberId);
  if (member?.collectionId !== collectionId || member.issuer !== identity.issuer)
    throw new ConvexError("This Member no longer belongs to the Collection.");
  return { identity, collection, member };
}

export const removeMember = mutation({
  args: memberArgs,
  returns: v.null(),
  handler: async (ctx, { collectionId, memberId }) => {
    const { collection } = await managedMember(ctx, collectionId, memberId);
    await recordCollectionChange(ctx, collection);
    await ctx.db.delete("collectionMembers", memberId);
    return null;
  },
});

export const leave = mutation({
  args: { collectionId: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, { collectionId }) => {
    const identity = await requireIdentity(ctx);
    const collection = await requireCollectionAccess(ctx, identity, collectionId);
    if (collection.kind === "private") throw new ConvexError("Private cannot be left.");
    const member = await findMembership(ctx, collectionId, identity.issuer, identity.subject);
    if (!member)
      throw new ConvexError("Transfer ownership before leaving or delete the Collection.");
    await recordCollectionChange(ctx, collection);
    await ctx.db.delete("collectionMembers", member._id);
    return null;
  },
});

export const transfer = mutation({
  args: memberArgs,
  returns: v.null(),
  handler: async (ctx, { collectionId, memberId }) => {
    const { identity, collection, member } = await managedMember(ctx, collectionId, memberId);
    const recipient = {
      issuer: member.issuer,
      subject: member.clerkUserId,
      tokenIdentifier: `${member.issuer}|${member.clerkUserId}`,
    };
    await requireActiveIdentity(ctx, recipient.issuer, recipient.subject);
    await ensurePrivateCollection(ctx, recipient);
    const next = (await findUser(ctx, recipient))!;
    const owned = await ownedCollections(ctx, next._id);
    if (owned.some(({ name }) => name === collection.name))
      throw new ConvexError(
        "This Member already owns a Collection with this name. Rename one before transferring ownership.",
      );
    if (owned.length >= 100) throw new ConvexError("This Member already owns 100 Collections.");
    const previous = (await findUser(ctx, identity))!;
    await ctx.db.insert("collectionMembers", {
      collectionId,
      issuer: identity.issuer,
      clerkUserId: identity.subject,
      email: previous.email,
    });
    await ctx.db.delete("collectionMembers", memberId);
    await recordCollectionChange(ctx, collection);
    await ctx.db.patch("collections", collectionId, { ownerUserId: next._id });
    if (!next.email && member.email) await ctx.db.patch("users", next._id, { email: member.email });
    return null;
  },
});

const confirmation = v.object({ name: v.string(), taskCount: v.number(), version: v.string() });

const changedMessage = "The Collection changed. Review it and confirm deletion again.";

function deletionVersion(collection: Doc<"collections">) {
  return `${collection._id}:${collection.contentRevision ?? 0}`;
}

function taskBatch(ctx: QueryCtx, collectionId: Id<"collections">, cursor: string | null) {
  return ctx.db
    .query("tasks")
    .withIndex("by_collectionId_and_taskState_and_createdDate", (range) =>
      range.eq("collectionId", collectionId),
    )
    .paginate({ cursor, numItems: 256, maximumBytesRead: 4 * 1024 * 1024 });
}

const countPage = v.object({
  version: v.string(),
  count: v.number(),
  cursor: v.union(v.null(), v.string()),
});

export const countForDeletion = internalQuery({
  args: { collectionId: v.id("collections"), cursor: v.union(v.null(), v.string()) },
  returns: countPage,
  handler: async (ctx, { collectionId, cursor }) => {
    const collection = await requireShareableCollectionOwner(
      ctx,
      await requireIdentity(ctx),
      collectionId,
    );
    const version = deletionVersion(collection);
    if (cursor === null && collection.taskCount !== undefined)
      return { version, count: collection.taskCount, cursor: null };
    const batch = await taskBatch(ctx, collectionId, cursor);
    return {
      version,
      count: batch.page.length,
      cursor: batch.isDone ? null : batch.continueCursor,
    };
  },
});

export const saveDeletionCount = internalMutation({
  args: { collectionId: v.id("collections"), version: v.string(), taskCount: v.number() },
  returns: confirmation,
  handler: async (ctx, { collectionId, version, taskCount }) => {
    const collection = await requireShareableCollectionOwner(
      ctx,
      await requireIdentity(ctx),
      collectionId,
    );
    if (version !== deletionVersion(collection)) throw new ConvexError(changedMessage);
    if (collection.taskCount === undefined)
      await ctx.db.patch("collections", collectionId, { taskCount });
    return { name: collection.name, version, taskCount: collection.taskCount ?? taskCount };
  },
});

export const previewDeletion = action({
  args: { collectionId: v.id("collections") },
  returns: confirmation,
  handler: async (ctx, { collectionId }): Promise<Infer<typeof confirmation>> => {
    const countPageQuery = internal.collectionSharing.countForDeletion;
    const first: Infer<typeof countPage> = await ctx.runQuery(countPageQuery, {
      collectionId,
      cursor: null,
    });
    let { count, cursor } = first;
    while (cursor !== null) {
      const next: Infer<typeof countPage> = await ctx.runQuery(countPageQuery, {
        collectionId,
        cursor,
      });
      if (next.version !== first.version) throw new ConvexError(changedMessage);
      count += next.count;
      cursor = next.cursor;
    }
    return ctx.runMutation(internal.collectionSharing.saveDeletionCount, {
      collectionId,
      version: first.version,
      taskCount: count,
    });
  },
});

async function purgeBatch(ctx: MutationCtx, collectionId: Id<"collections">) {
  const tasks = await taskBatch(ctx, collectionId, null);
  for (const task of tasks.page) await ctx.db.delete("tasks", task._id);
  if (tasks.isDone) {
    const members = await ctx.db
      .query("collectionMembers")
      .withIndex("by_collectionId_and_issuer_and_clerkUserId", (range) =>
        range.eq("collectionId", collectionId),
      )
      .take(256);
    for (const member of members) await ctx.db.delete("collectionMembers", member._id);
    if (members.length < 256) return;
  }
  await ctx.scheduler.runAfter(0, internal.collectionSharing.purgeDeletedCollection, {
    collectionId,
  });
}

export const purgeDeletedCollection = internalMutation({
  args: { collectionId: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, { collectionId }) => {
    if (await ctx.db.get("collections", collectionId)) throw new ConvexError(changedMessage);
    await purgeBatch(ctx, collectionId);
    return null;
  },
});

export const deleteCollection = mutation({
  args: { collectionId: v.id("collections"), confirmed: confirmation },
  returns: v.null(),
  handler: async (ctx, { collectionId, confirmed }) => {
    const collection = await requireShareableCollectionOwner(
      ctx,
      await requireIdentity(ctx),
      collectionId,
    );
    if (
      confirmed.name !== collection.name ||
      confirmed.taskCount !== collection.taskCount ||
      confirmed.version !== deletionVersion(collection)
    )
      throw new ConvexError(changedMessage);
    await ctx.db.delete("collections", collectionId);
    await purgeBatch(ctx, collectionId);
    return null;
  },
});

function isCompleteEmail(email: string) {
  if (email.length > 254) return false;
  const [local, domain, extra] = email.split("@");
  const dotAtom = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
  const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  return (
    extra === undefined &&
    local.length <= 64 &&
    dotAtom.test(local) &&
    !!domain &&
    domain.includes(".") &&
    domain.split(".").every((label) => domainLabel.test(label))
  );
}

async function lookupVerifiedUser(email: string): Promise<string | null> {
  const secret = env.CLERK_SECRET_KEY;
  if (!secret) throw new ConvexError(lookupError);
  const url = new URL("https://api.clerk.com/v1/users");
  url.searchParams.set("email_address", email);
  // The exact filter should produce one User. A second candidate makes the lookup ambiguous.
  url.searchParams.set("limit", "2");
  try {
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!response.ok) throw new Error(lookupError);
    const users = (await response.json()) as Array<{
      id: string;
      banned?: boolean;
      locked?: boolean;
      email_addresses: Array<{
        email_address: string;
        verification: { status: string } | null;
      }>;
    }>;
    if (!Array.isArray(users)) throw new Error(lookupError);
    if (users.length !== 1) return null;
    const [user] = users;
    if (typeof user.id !== "string" || !user.id || !Array.isArray(user.email_addresses)) {
      throw new Error(lookupError);
    }
    if (user.banned || user.locked) return null;
    const verified = user.email_addresses.some(
      (address) =>
        address.email_address.toLowerCase() === email &&
        address.verification?.status === "verified",
    );
    return verified ? user.id : null;
  } catch {
    throw new ConvexError(lookupError);
  }
}
