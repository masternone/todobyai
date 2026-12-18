import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { env, internalMutation, internalQuery } from "./_generated/server";
import { ensurePrivateCollection, findUser } from "./model/privateCollection";
import { taskFields } from "./schema";

// The operator checks the whole isolated target after every import or replay.
// Count in bounded pages so verification doesn't have to read every Note at once.
export const countTasks = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({ count: v.number(), cursor: v.union(v.string(), v.null()) }),
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db
      .query("tasks")
      .withIndex("by_creation_time")
      .paginate(paginationOpts);
    return { count: result.page.length, cursor: result.isDone ? null : result.continueCursor };
  },
});

// The receipt and its Tasks commit together. Restart from batch zero to
// verify committed batches and resume at the first uncommitted one.
export const importTasks = internalMutation({
  args: {
    issuer: v.string(),
    batch: v.optional(v.object({ index: v.number(), snapshot: v.string(), total: v.number() })),
    rows: v.array(v.object({ legacyId: v.string(), clerkUserId: v.string(), ...taskFields })),
  },
  returns: v.object({ verified: v.number(), owners: v.number(), replay: v.boolean() }),
  handler: async (ctx, { issuer, rows, batch }) => {
    if (!issuer || issuer !== env.CLERK_JWT_ISSUER_DOMAIN) throw new Error("Issuer mismatch.");
    if (
      !rows.length ||
      rows.length > 500 ||
      new Set(rows.map((r) => r.legacyId)).size !== rows.length
    )
      throw new Error("Expected 1-500 distinct source Tasks.");

    const index = batch?.index ?? 0;
    const total = batch?.total ?? rows.length;
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      !Number.isSafeInteger(total) ||
      total < rows.length ||
      (batch && !/^[a-f0-9]{64}$/.test(batch.snapshot))
    )
      throw new Error("Invalid snapshot metadata.");
    const receiptAt = (position?: number) =>
      ctx.db
        .query("legacyTaskImports")
        .withIndex("by_batchIndex", (q) => q.eq("batchIndex", position))
        .unique();
    // Pre-batching deployments recorded a single mapping for the full snapshot.
    const legacy = await receiptAt(undefined);
    const receipt = legacy ?? (await receiptAt(index));
    if (
      receipt &&
      (receipt.issuer !== issuer ||
        (legacy
          ? legacy.mapping.length !== total
          : receipt.snapshot !== batch?.snapshot || receipt.mapping.length !== rows.length))
    )
      throw new Error("The migration source changed.");
    if (!legacy && index > 0) {
      const previous = await receiptAt(index - 1);
      if (
        !previous ||
        previous.issuer !== issuer ||
        previous.snapshot !== batch?.snapshot ||
        !previous.lastLegacyId ||
        previous.lastLegacyId >= rows[0].legacyId
      )
        throw new Error("Expected the previous batch of this snapshot.");
    } else if (!receipt && (await ctx.db.query("tasks").first())) {
      throw new Error("Target Task count changed.");
    }
    if (batch && rows.some(({ legacyId }, i) => i > 0 && rows[i - 1].legacyId >= legacyId))
      throw new Error("Expected distinct Tasks in source ID order.");
    const mapping = new Map(receipt?.mapping.map(({ legacyId, taskId }) => [legacyId, taskId]));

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
        batchIndex: index,
        snapshot: batch?.snapshot,
        lastLegacyId: rows[rows.length - 1].legacyId,
        mapping: Array.from(mapping, ([legacyId, taskId]) => ({ legacyId, taskId })),
      });
    return { verified: rows.length, owners: owners.size, replay: !!receipt };
  },
});
