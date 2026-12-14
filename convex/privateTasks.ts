import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mergedStream, SingletonStream, stream } from "convex-helpers/server/stream";
import { ConvexError, v } from "convex/values";
import {
  canChangeTaskState,
  editTaskFields,
  matchesTaskFilter,
  normalizeTaskDraft,
  taskCollectionMoveErrors,
} from "../src/domain/task";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { ensurePrivateCollection, requireIdentity } from "./model/privateCollection";
import { requireTaskRevision, taskRevision } from "./model/taskRevision";
import schema, { taskFields, taskState } from "./schema";
import {
  accessibleCollections,
  recordCollectionChange,
  requireCollectionAccess,
} from "./model/collectionAccess";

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
    const collection = await requireCollectionAccess(ctx, identity, collectionId);
    await recordCollectionChange(ctx, collection, 1);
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
  const collection = await requireCollectionAccess(ctx, identity, task.collectionId, deniedMessage);
  return { task, identity, collection };
}

export const edit = mutation({
  args: { taskId: v.id("tasks"), expectedRevision, fields: v.object(editableFields).partial() },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision, fields }) => {
    const { task, collection } = await requireAccessibleTask(ctx, taskId);
    const revision = requireTaskRevision(task, expectedRevision);
    await recordCollectionChange(ctx, collection);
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
    const { task, collection } = await requireAccessibleTask(ctx, taskId);
    const revision = requireTaskRevision(task, expectedRevision);
    if (canChangeTaskState(task.taskState, state)) {
      await recordCollectionChange(ctx, collection);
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
    const { task, identity, collection } = await requireAccessibleTask(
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
    await recordCollectionChange(ctx, collection, -1);
    await recordCollectionChange(ctx, destination, 1);
    await ctx.db.patch("tasks", taskId, { collectionId: destination._id, revision });
    return destination.name;
  },
});

export const remove = mutation({
  args: { taskId: v.id("tasks"), expectedRevision },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision }) => {
    const { task, collection } = await requireAccessibleTask(ctx, taskId);
    requireTaskRevision(task, expectedRevision);
    await recordCollectionChange(ctx, collection, -1);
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
    collectionId: v.optional(v.id("collections")),
    state: v.optional(taskState),
    sort: v.optional(
      v.union(
        v.literal("Newest"),
        v.literal("Oldest"),
        v.literal("Recently Modified"),
        v.literal("By Due Date"),
        v.literal("By Collection"),
      ),
    ),
    filter: v.optional(v.union(v.literal("All"), v.literal("Past Due"), v.literal("Due Today"))),
    today: v.optional(v.string()),
    undated: v.optional(v.literal(true)),
  },
  returns: paginationResultValidator(taskResult),
  handler: async (
    ctx,
    {
      paginationOpts,
      state = "Active",
      sort = "Newest",
      filter = "All",
      today = "",
      undated,
      collectionId,
    },
  ) => {
    const { collections } = await accessibleCollections(ctx, await requireIdentity(ctx));
    const selected = collectionId
      ? collections.filter(({ _id }) => _id === collectionId)
      : collections;
    if (!selected.length) return emptyPage;
    const orderBy =
      state === "Completed" ? "Recently Modified" : sort === "By Collection" ? "Newest" : sort;
    if (undated && (orderBy !== "By Due Date" || filter !== "All")) return emptyPage;

    function tasksInCollection(collectionId: Id<"collections">) {
      const tasks = stream(ctx.db, schema).query("tasks");
      if (orderBy === "By Due Date") {
        return tasks
          .withIndex("by_collectionId_and_taskState_and_dueDate_and_createdDate", (q) => {
            const scoped = q.eq("collectionId", collectionId).eq("taskState", state);
            if (undated) return scoped.eq("dueDate", null);
            if (filter === "Due Today") return scoped.eq("dueDate", today);
            const dated = scoped.gt("dueDate", null);
            return filter === "Past Due" ? dated.lt("dueDate", today) : dated;
          })
          .order(undated ? "desc" : "asc");
      }
      return tasks
        .withIndex(
          orderBy === "Recently Modified"
            ? "by_collectionId_and_taskState_and_modifiedDate"
            : "by_collectionId_and_taskState_and_createdDate",
          (q) => q.eq("collectionId", collectionId).eq("taskState", state),
        )
        .order(orderBy === "Oldest" ? "asc" : "desc");
    }
    const orderFields =
      orderBy === "By Due Date" && !undated
        ? ["dueDate", "createdDate", "_creationTime", "_id"]
        : [
            orderBy === "Recently Modified" ? "modifiedDate" : "createdDate",
            "_creationTime",
            "_id",
          ];
    let ordered;
    if (sort === "By Collection") {
      const alphabetical = [...selected].sort(
        (a, b) => a.name.localeCompare(b.name, "en") || a._id.localeCompare(b._id, "en"),
      );
      // The outer and inner streams must both descend. Negative positions put A-Z
      // Collections first while the Task indexes provide newest-first dates.
      const groupFields = ["collectionOrder", "_creationTime", "_id"];
      const groups = alphabetical.map((collection, index) => {
        const key = [0 - index, collection._creationTime, collection._id];
        return new SingletonStream(collection, "desc", groupFields, key, key);
      });
      ordered = mergedStream(groups, groupFields).flatMap(
        async ({ _id }) => tasksInCollection(_id),
        ["collectionId", "taskState", ...orderFields],
      );
    } else {
      ordered = mergedStream(
        selected.map(({ _id }) => tasksInCollection(_id)),
        orderFields,
      );
    }
    // When sorting by a different field, bound the due-date post-filter scan.
    if (orderBy !== "By Due Date" && filter !== "All") {
      ordered = ordered.filterWith(async (task) => matchesTaskFilter(task, filter, today));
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
