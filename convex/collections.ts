import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, env, internalMutation, mutation, query } from "./_generated/server";
import {
  accessibleCollections,
  ownedCollections,
  requireCollectionOwner,
} from "./model/collectionAccess";
import {
  deletedIdentity,
  ensurePrivateCollection,
  findUser,
  requireIdentity,
} from "./model/privateCollection";

const collectionResult = v.object({
  id: v.id("collections"),
  name: v.string(),
  kind: v.union(v.literal("private"), v.literal("shared")),
  ownerId: v.id("users"),
  ownerEmail: v.union(v.string(), v.null()),
  isOwner: v.boolean(),
});

function collectionName(input: string) {
  const name = input.trim();
  if (!name) throw new ConvexError("Collection name is required.");
  if (name.toLowerCase() === "private") throw new ConvexError("Private is reserved.");
  if (name.length > 100)
    throw new ConvexError("Use at most 100 characters for the Collection name.");
  return name;
}

export const list = query({
  args: { refresh: v.optional(v.number()) },
  returns: v.array(collectionResult),
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const { collections, userId } = await accessibleCollections(ctx, identity);
    return Promise.all(
      collections.map(async (collection) => {
        const owner = await ctx.db.get("users", collection.ownerUserId);
        const isOwner = collection.ownerUserId === userId;
        const unavailable =
          !owner || (!isOwner && (await deletedIdentity(ctx, identity.issuer, owner.clerkUserId)));
        return {
          id: collection._id,
          name: collection.name,
          kind: collection.kind,
          ownerId: collection.ownerUserId,
          ownerEmail: unavailable ? null : (owner.email ?? null),
          isOwner,
        };
      }),
    );
  },
});

export const create = mutation({
  args: { name: v.string() },
  returns: v.id("collections"),
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const name = collectionName(args.name);
    await ensurePrivateCollection(ctx, identity);
    const user = (await findUser(ctx, identity))!;
    const duplicate = await ctx.db
      .query("collections")
      .withIndex("by_ownerUserId_and_name", (q) => q.eq("ownerUserId", user._id).eq("name", name))
      .unique();
    if (duplicate) throw new ConvexError("You already own a Collection with this name.");
    const owned = await ownedCollections(ctx, user._id);
    if (owned.length >= 100)
      throw new ConvexError("You can own up to 100 Collections, including Private.");
    return ctx.db.insert("collections", {
      name,
      kind: "shared",
      ownerUserId: user._id,
      taskCount: 0,
    });
  },
});

export const rename = mutation({
  args: { collectionId: v.id("collections"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { collectionId, name: input }) => {
    const collection = await requireCollectionOwner(ctx, await requireIdentity(ctx), collectionId);
    if (collection.kind === "private") throw new ConvexError("Private cannot be renamed.");
    const name = collectionName(input);
    const duplicate = await ctx.db
      .query("collections")
      .withIndex("by_ownerUserId_and_name", (q) =>
        q.eq("ownerUserId", collection.ownerUserId).eq("name", name),
      )
      .unique();
    if (duplicate && duplicate._id !== collectionId)
      throw new ConvexError("You already own a Collection with this name.");
    await ctx.db.patch("collections", collectionId, { name });
    return null;
  },
});

// Only server-verified Clerk profile data reaches the stored Owner email.
export const syncOwner = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const subject: string = await ctx.runQuery(internal.identityLifecycle.currentSubject, {});
    const secret = env.CLERK_SECRET_KEY;
    if (!secret) throw new ConvexError("Owner information is unavailable. Try again later.");
    const response = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(subject)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!response.ok) throw new ConvexError("Owner information is unavailable. Try again later.");
    const profile = (await response.json()) as {
      id: string;
      primary_email_address_id: string | null;
      email_addresses: Array<{
        id: string;
        email_address: string;
        verification: { status: string } | null;
      }>;
    };
    if (profile.id !== subject)
      throw new ConvexError("Owner information is unavailable. Try again later.");
    const email =
      profile.email_addresses.find((address) => address.id === profile.primary_email_address_id) ??
      profile.email_addresses.find((address) => address.verification?.status === "verified");
    await ctx.runMutation(internal.collections.saveOwnerEmail, {
      email: email?.email_address ?? null,
    });
    return null;
  },
});

export const saveOwnerEmail = internalMutation({
  args: { email: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { email }) => {
    const identity = await requireIdentity(ctx);
    await ensurePrivateCollection(ctx, identity);
    const user = (await findUser(ctx, identity))!;
    await ctx.db.patch("users", user._id, { email: email ?? undefined });
    return null;
  },
});
