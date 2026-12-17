import { v } from "convex/values";
import { env, internalMutation } from "./_generated/server";
import { ensurePrivateCollection, findUser } from "./model/privateCollection";
import { taskFields } from "./schema";

// One transaction for the entire family. A retry verifies the original IDs,
// even if someone has since moved or permanently deleted an imported Task.
export const importTasks = internalMutation({
  args: {
    issuer: v.string(),
    rows: v.array(v.object({ legacyId: v.string(), clerkUserId: v.string(), ...taskFields })),
  },
  returns: v.object({ verified: v.number(), owners: v.number(), replay: v.boolean() }),
  handler: async (ctx, { issuer, rows }) => {
    if (!issuer || issuer !== env.CLERK_JWT_ISSUER_DOMAIN) throw new Error("Issuer mismatch.");
    if (
      !rows.length ||
      rows.length > 500 ||
      new Set(rows.map((r) => r.legacyId)).size !== rows.length
    )
      throw new Error("Expected 1-500 distinct source Tasks.");

    const receipt = await ctx.db.query("legacyTaskImports").withIndex("by_creation_time").unique();
    if (receipt && (receipt.issuer !== issuer || receipt.mapping.length !== rows.length))
      throw new Error("The migration source changed.");
    const mapping = new Map(receipt?.mapping.map(({ legacyId, taskId }) => [legacyId, taskId]));
    const existing = await ctx.db
      .query("tasks")
      .withIndex("by_creation_time")
      .take(mapping.size + 1);
    if (existing.length !== mapping.size) throw new Error("Target Task count changed.");

    const owners = new Set(rows.map((row) => row.clerkUserId));
    for (const subject of owners) {
      if (!/^user_[a-zA-Z0-9]+$/.test(subject)) throw new Error("Invalid Clerk owner.");
      const identity = { subject, issuer, tokenIdentifier: issuer + "|" + subject };
      const user = await findUser(ctx, identity);
      if (user && user.clerkUserId !== subject) throw new Error("Inconsistent owner.");
      const collectionId = await ensurePrivateCollection(ctx, identity);
      const member = await ctx.db
        .query("collectionMembers")
        .withIndex("by_collectionId_and_issuer_and_clerkUserId", (q) =>
          q.eq("collectionId", collectionId),
        )
        .first();
      if (member) throw new Error("Private Collection has Members.");

      for (const { legacyId, clerkUserId, ...fields } of rows) {
        if (clerkUserId !== subject) continue;
        if (!legacyId) throw new Error("Missing source Task ID.");
        const taskId = receipt
          ? mapping.get(legacyId)
          : await ctx.db.insert("tasks", { collectionId, ...fields, revision: 0 });
        const task = taskId && (await ctx.db.get("tasks", taskId));
        if (
          !task ||
          task.collectionId !== collectionId ||
          task.revision !== 0 ||
          Object.keys(taskFields).some(
            (key) =>
              task[key as keyof typeof taskFields] !== fields[key as keyof typeof taskFields],
          )
        )
          throw new Error("Task identity, owner or fields changed.");
        mapping.set(legacyId, task._id);
      }
    }
    if (!receipt)
      await ctx.db.insert("legacyTaskImports", {
        issuer,
        mapping: Array.from(mapping, ([legacyId, taskId]) => ({ legacyId, taskId })),
      });
    return { verified: mapping.size, owners: owners.size, replay: !!receipt };
  },
});
