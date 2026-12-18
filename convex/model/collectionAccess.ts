import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { findUser } from "./privateCollection";

export async function accessibleCollections(ctx: QueryCtx, identity: UserIdentity) {
  const user = await findUser(ctx, identity);
  if (!user) return [];
  // Ownership grants access in this slice. Membership is added by issue 07.
  return ctx.db
    .query("collections")
    .withIndex("by_ownerUserId_and_name", (q) => q.eq("ownerUserId", user._id))
    .take(101);
}

export async function requireCollectionAccess(
  ctx: QueryCtx,
  identity: UserIdentity,
  collectionId: Id<"collections">,
) {
  const user = await findUser(ctx, identity);
  const collection = await ctx.db.get("collections", collectionId);
  if (!collection || !user || collection.ownerUserId !== user._id) {
    throw new ConvexError("Task access denied.");
  }
  return collection;
}
