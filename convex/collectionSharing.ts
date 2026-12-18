import type { UserIdentity } from "convex/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  env,
  internalMutation,
  internalQuery,
  query,
  type QueryCtx,
} from "./_generated/server";
import {
  findMembership,
  requireCollectionAccess,
  requireCollectionOwner,
} from "./model/collectionAccess";
import { requireIdentity } from "./model/privateCollection";

const addResult = v.union(v.literal("added"), v.literal("already-member"));
const lookupError = "Could not check that email with Clerk. Try again later.";

export const listMembers = query({
  args: { collectionId: v.id("collections"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({ id: v.id("collectionMembers"), email: v.string() }),
  ),
  handler: async (ctx, { collectionId, paginationOpts }) => {
    await requireCollectionAccess(ctx, await requireIdentity(ctx), collectionId);
    const result = await ctx.db
      .query("collectionMembers")
      .withIndex("by_collectionId_and_issuer_and_clerkUserId", (q) =>
        q.eq("collectionId", collectionId),
      )
      .paginate(paginationOpts);
    return { ...result, page: result.page.map(({ _id, email }) => ({ id: _id, email })) };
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
    await requireShareableCollectionOwner(ctx, identity, collectionId);
    if (
      identity.subject === clerkUserId ||
      (await findMembership(ctx, collectionId, identity.issuer, clerkUserId))
    ) {
      return "already-member";
    }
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
}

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
