import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { findUser } from "./privateCollection";

export async function recordCollectionChange(
  ctx: MutationCtx,
  collection: Doc<"collections">,
  taskDelta = 0,
) {
  if (collection.kind === "private") return;
  await ctx.db.patch("collections", collection._id, {
    contentRevision: (collection.contentRevision ?? 0) + 1,
    taskCount: collection.taskCount === undefined ? undefined : collection.taskCount + taskDelta,
  });
}

export async function accessibleCollections(ctx: QueryCtx, identity: UserIdentity) {
  const user = await findUser(ctx, identity);
  const collections = new Map<Id<"collections">, Doc<"collections">>();
  if (user) {
    const owned = ctx.db
      .query("collections")
      .withIndex("by_ownerUserId_and_name", (q) => q.eq("ownerUserId", user._id));
    for await (const collection of owned) collections.set(collection._id, collection);
  }
  const memberships = ctx.db
    .query("collectionMembers")
    .withIndex("by_issuer_and_clerkUserId", (q) =>
      q.eq("issuer", identity.issuer).eq("clerkUserId", identity.subject),
    );
  for await (const { collectionId } of memberships) {
    const collection = await ctx.db.get("collections", collectionId);
    if (collection?.kind === "shared") collections.set(collectionId, collection);
  }
  return { collections: [...collections.values()], userId: user?._id };
}

export function findMembership(
  ctx: QueryCtx,
  collectionId: Id<"collections">,
  issuer: string,
  clerkUserId: string,
) {
  return ctx.db
    .query("collectionMembers")
    .withIndex("by_collectionId_and_issuer_and_clerkUserId", (q) =>
      q.eq("collectionId", collectionId).eq("issuer", issuer).eq("clerkUserId", clerkUserId),
    )
    .unique();
}

const taskAccessDenied = "Task access denied.";

async function collectionAndOwner(
  ctx: QueryCtx,
  identity: UserIdentity,
  id: Id<"collections">,
  deniedMessage = taskAccessDenied,
) {
  const [user, collection] = await Promise.all([
    findUser(ctx, identity),
    ctx.db.get("collections", id),
  ]);
  if (!collection) throw new ConvexError(deniedMessage);
  return { collection, isOwner: collection.ownerUserId === user?._id };
}

export async function requireCollectionOwner(
  ctx: QueryCtx,
  identity: UserIdentity,
  collectionId: Id<"collections">,
): Promise<Doc<"collections">> {
  const { collection, isOwner } = await collectionAndOwner(ctx, identity, collectionId);
  if (!isOwner)
    throw new ConvexError("Collection access denied. Only the Owner can make this change.");
  return collection;
}

export async function requireCollectionAccess(
  ctx: QueryCtx,
  identity: UserIdentity,
  collectionId: Id<"collections">,
  deniedMessage = taskAccessDenied,
) {
  const { collection, isOwner } = await collectionAndOwner(
    ctx,
    identity,
    collectionId,
    deniedMessage,
  );
  if (isOwner) return collection;
  if (
    collection.kind === "shared" &&
    (await findMembership(ctx, collectionId, identity.issuer, identity.subject))
  )
    return collection;
  throw new ConvexError(deniedMessage);
}
