import { v } from "convex/values";
import { env, internalMutation, internalQuery } from "./_generated/server";
import { deletedIdentity, requireIdentity } from "./model/privateCollection";

export const currentSubject = internalQuery({
  args: {},
  returns: v.string(),
  handler: async (ctx) => (await requireIdentity(ctx)).subject,
});

export const recordDeletion = internalMutation({
  args: { clerkUserId: v.string() },
  returns: v.null(),
  handler: async (ctx, { clerkUserId }) => {
    const issuer = env.CLERK_JWT_ISSUER_DOMAIN;
    if (!(await deletedIdentity(ctx, issuer, clerkUserId))) {
      await ctx.db.insert("deletedIdentities", { issuer, clerkUserId });
    }
    return null;
  },
});
