import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export function deletedIdentity(ctx: QueryCtx, issuer: string, clerkUserId: string) {
  return ctx.db
    .query("deletedIdentities")
    .withIndex("by_issuer_and_clerkUserId", (range) =>
      range.eq("issuer", issuer).eq("clerkUserId", clerkUserId),
    )
    .unique();
}

export async function requireActiveIdentity(ctx: QueryCtx, issuer: string, clerkUserId: string) {
  if (await deletedIdentity(ctx, issuer, clerkUserId))
    throw new ConvexError("This account is no longer available.");
}

export async function requireIdentity(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Sign in to access Tasks.");
  await requireActiveIdentity(ctx, identity.issuer, identity.subject);
  return identity;
}

export function findUser(ctx: QueryCtx, identity: UserIdentity) {
  return ctx.db
    .query("users")
    .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

function findPrivateCollectionForUser(ctx: QueryCtx, userId: Id<"users">) {
  return ctx.db
    .query("collections")
    .withIndex("by_ownerUserId_and_kind", (q) => q.eq("ownerUserId", userId).eq("kind", "private"))
    .unique();
}

export async function findPrivateCollection(ctx: QueryCtx, identity: UserIdentity) {
  const user = await findUser(ctx, identity);
  return user ? findPrivateCollectionForUser(ctx, user._id) : null;
}

export async function ensurePrivateCollection(ctx: MutationCtx, identity: UserIdentity) {
  // The indexed reads and inserts are one transaction. A concurrent insert
  // into either index range causes Convex to retry against the new records.
  const user = await findUser(ctx, identity);
  const userId =
    user?._id ??
    (await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      clerkUserId: identity.subject,
    }));

  const collection = await findPrivateCollectionForUser(ctx, userId);
  return (
    collection?._id ??
    ctx.db.insert("collections", { ownerUserId: userId, kind: "private", name: "Private" })
  );
}
