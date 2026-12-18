import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import { ConvexError, v } from "convex/values";
import {
  canChangeTaskState,
  editTaskFields,
  normalizeTaskDraft,
  taskCollectionMoveErrors,
} from "../src/domain/task";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { ensurePrivateCollection, requireIdentity } from "./model/privateCollection";
import { requireTaskRevision, taskRevision } from "./model/taskRevision";
import schema, { taskFields, taskState } from "./schema";
import { accessibleCollections, requireCollectionAccess } from "./model/collectionAccess";

const editableFields = {
  title: taskFields.title,
  note: v.optional(taskFields.note),
  dueDate: v.optional(taskFields.dueDate),
};
const taskResult = v.object({
  id: v.id("tasks"),
  ...taskFields,
  collectionId: v.id("collections"),
  revision: v.number(),
});
const expectedRevision = v.number();
const emptyPage = { page: [], isDone: true, continueCursor: "" };

export const provision = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ensurePrivateCollection(ctx, await requireIdentity(ctx));
    return null;
  },
});

export const create = mutation({
  args: { ...editableFields, collectionId: v.id("collections") },
  returns: v.id("tasks"),
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const fields = normalizeTaskDraft(args);
    const { collectionId } = args;
    await requireCollectionAccess(ctx, identity, collectionId);
    const now = new Date().toISOString();
    return ctx.db.insert("tasks", {
      ...fields,
      collectionId,
      createdDate: now,
      modifiedDate: now,
      taskState: "Active",
      revision: 0,
    });
  },
});

async function requireAccessibleTask(
  ctx: MutationCtx,
  taskId: Id<"tasks">,
  deniedMessage?: string,
) {
  const identity = await requireIdentity(ctx);
  const task = await ctx.db.get("tasks", taskId);
  if (!task) throw new ConvexError("Task not found.");
  await requireCollectionAccess(ctx, identity, task.collectionId, deniedMessage);
  return { task, identity };
}

export const edit = mutation({
  args: { taskId: v.id("tasks"), expectedRevision, fields: v.object(editableFields).partial() },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision, fields }) => {
    const { task } = await requireAccessibleTask(ctx, taskId);
    const revision = requireTaskRevision(task, expectedRevision);
    await ctx.db.patch("tasks", taskId, {
      ...editTaskFields(task, fields),
      revision,
      modifiedDate: new Date().toISOString(),
    });
    return null;
  },
});

export const move = mutation({
  args: { taskId: v.id("tasks"), expectedRevision, state: taskState },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision, state }) => {
    const { task } = await requireAccessibleTask(ctx, taskId);
    const revision = requireTaskRevision(task, expectedRevision);
    if (canChangeTaskState(task.taskState, state)) {
      await ctx.db.patch("tasks", taskId, {
        taskState: state,
        revision,
        modifiedDate: new Date().toISOString(),
      });
    }
    return null;
  },
});

export const moveToCollection = mutation({
  args: {
    taskId: v.id("tasks"),
    sourceCollectionId: v.id("collections"),
    destinationCollectionId: v.id("collections"),
    expectedRevision,
  },
  returns: v.string(),
  handler: async (
    ctx,
    { taskId, sourceCollectionId, destinationCollectionId, expectedRevision },
  ) => {
    const { task, identity } = await requireAccessibleTask(
      ctx,
      taskId,
      taskCollectionMoveErrors.sourceUnavailable,
    );
    if (task.collectionId !== sourceCollectionId) {
      throw new ConvexError(
        "Task changed. It is now in a different Collection. Review the current Task before trying again.",
      );
    }
    const revision = requireTaskRevision(task, expectedRevision);
    if (sourceCollectionId === destinationCollectionId) {
      throw new ConvexError(taskCollectionMoveErrors.sameCollection);
    }
    const destination = await requireCollectionAccess(
      ctx,
      identity,
      destinationCollectionId,
      taskCollectionMoveErrors.destinationUnavailable,
    );
    await ctx.db.patch("tasks", taskId, { collectionId: destination._id, revision });
    return destination.name;
  },
});

export const remove = mutation({
  args: { taskId: v.id("tasks"), expectedRevision },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision }) => {
    const { task } = await requireAccessibleTask(ctx, taskId);
    requireTaskRevision(task, expectedRevision);
    await ctx.db.delete("tasks", taskId);
    return null;
  },
});

export const get = query({
  args: { taskId: v.id("tasks"), refresh: v.optional(v.number()) },
  returns: v.union(taskResult, v.null()),
  handler: async (ctx, { taskId }) => {
    const identity = await requireIdentity(ctx);
    const task = await ctx.db.get("tasks", taskId);
    if (!task) return null;
    await requireCollectionAccess(ctx, identity, task.collectionId);
    const { _id, title, note, dueDate, createdDate, modifiedDate, taskState } = task;
    return {
      id: _id,
      collectionId: task.collectionId,
      title,
      note,
      dueDate,
      createdDate,
      modifiedDate,
      taskState,
      revision: taskRevision(task),
    };
  },
});

export const list = query({
  args: {
    paginationOpts: paginationOptsValidator,
    // Refresh the subscription on reconnect before writes resume.
    refresh: v.optional(v.number()),
    state: v.optional(taskState),
    sort: v.optional(
      v.union(
        v.literal("Newest"),
        v.literal("Oldest"),
        v.literal("Recently Modified"),
        v.literal("By Due Date"),
      ),
    ),
    filter: v.optional(v.union(v.literal("All"), v.literal("Past Due"), v.literal("Due Today"))),
    today: v.optional(v.string()),
    undated: v.optional(v.literal(true)),
  },
  returns: paginationResultValidator(taskResult),
  handler: async (
    ctx,
    { paginationOpts, state = "Active", sort = "Newest", filter = "All", today = "", undated },
  ) => {
    const { collections } = await accessibleCollections(ctx, await requireIdentity(ctx));
    if (!collections.length) return emptyPage;
    const orderBy = state === "Completed" ? "Recently Modified" : sort;
    if (undated && (orderBy !== "By Due Date" || filter !== "All")) return emptyPage;

    const streams = collections.map(({ _id: collectionId }) => {
      const tasks = stream(ctx.db, schema).query("tasks");
      let ordered;
      if (orderBy === "By Due Date") {
        ordered = tasks
          .withIndex("by_collectionId_and_taskState_and_dueDate_and_createdDate", (q) => {
            const scoped = q.eq("collectionId", collectionId).eq("taskState", state);
            if (undated) return scoped.eq("dueDate", null);
            if (filter === "Due Today") return scoped.eq("dueDate", today);
            const dated = scoped.gt("dueDate", null);
            return filter === "Past Due" ? dated.lt("dueDate", today) : dated;
          })
          .order(undated ? "desc" : "asc");
      } else {
        ordered = tasks
          .withIndex(
            orderBy === "Recently Modified"
              ? "by_collectionId_and_taskState_and_modifiedDate"
              : "by_collectionId_and_taskState_and_createdDate",
            (q) => q.eq("collectionId", collectionId).eq("taskState", state),
          )
          .order(orderBy === "Oldest" ? "asc" : "desc");
      }

      return ordered;
    });
    const orderFields =
      orderBy === "By Due Date" && !undated
        ? ["dueDate", "createdDate", "_creationTime", "_id"]
        : [
            orderBy === "Recently Modified" ? "modifiedDate" : "createdDate",
            "_creationTime",
            "_id",
          ];
    let ordered = mergedStream(streams, orderFields);
    // When sorting by a different field, bound the due-date post-filter scan.
    if (orderBy !== "By Due Date" && filter !== "All") {
      ordered = ordered.filterWith(async (task) =>
        filter === "Due Today"
          ? task.dueDate === today
          : task.dueDate !== null && task.dueDate < today,
      );
    }
    const result = await ordered.paginate({
      ...paginationOpts,
      maximumRowsRead: Math.min(paginationOpts.maximumRowsRead ?? 1024, 1024),
    });

    return {
      ...result,
      page: result.page.map(
        ({
          _id,
          collectionId,
          title,
          note,
          dueDate,
          taskState,
          createdDate,
          modifiedDate,
          revision,
        }) => ({
          id: _id,
          collectionId,
          revision: taskRevision({ revision }),
          title,
          note,
          dueDate,
          taskState,
          createdDate,
          modifiedDate,
        }),
      ),
    };
  },
});
