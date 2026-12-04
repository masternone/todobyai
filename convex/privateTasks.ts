import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { canChangeTaskState, editTaskFields, normalizeTaskDraft } from "../src/domain/task";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import {
  ensurePrivateCollection,
  findPrivateCollection,
  requireIdentity,
} from "./model/privateCollection";
import { requireTaskRevision, taskRevision } from "./model/taskRevision";
import { taskFields, taskState } from "./schema";

const editableFields = {
  title: taskFields.title,
  note: v.optional(taskFields.note),
  dueDate: v.optional(taskFields.dueDate),
};
const taskResult = v.object({ id: v.id("tasks"), ...taskFields, revision: v.number() });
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
  args: editableFields,
  returns: v.id("tasks"),
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const fields = normalizeTaskDraft(args);
    const collectionId = await ensurePrivateCollection(ctx, identity);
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

async function requirePrivateTask(ctx: MutationCtx | QueryCtx, taskId: Id<"tasks">) {
  const collection = await findPrivateCollection(ctx, await requireIdentity(ctx));
  const task = await ctx.db.get("tasks", taskId);
  if (task && task.collectionId !== collection?._id) throw new ConvexError("Task access denied.");
  if (!task) throw new ConvexError("Task not found.");
  return task;
}

export const edit = mutation({
  args: { taskId: v.id("tasks"), expectedRevision, fields: v.object(editableFields).partial() },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision, fields }) => {
    const task = await requirePrivateTask(ctx, taskId);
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
    const task = await requirePrivateTask(ctx, taskId);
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

export const remove = mutation({
  args: { taskId: v.id("tasks"), expectedRevision },
  returns: v.null(),
  handler: async (ctx, { taskId, expectedRevision }) => {
    requireTaskRevision(await requirePrivateTask(ctx, taskId), expectedRevision);
    await ctx.db.delete("tasks", taskId);
    return null;
  },
});

export const get = query({
  args: { taskId: v.id("tasks"), refresh: v.optional(v.number()) },
  returns: v.union(taskResult, v.null()),
  handler: async (ctx, { taskId }) => {
    const collection = await findPrivateCollection(ctx, await requireIdentity(ctx));
    const task = await ctx.db.get("tasks", taskId);
    if (!task) return null;
    if (task.collectionId !== collection?._id) throw new ConvexError("Task access denied.");
    const { _id, title, note, dueDate, createdDate, modifiedDate, taskState } = task;
    return {
      id: _id,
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
    const collection = await findPrivateCollection(ctx, await requireIdentity(ctx));
    if (!collection) return emptyPage;

    const { _id: collectionId } = collection;
    const orderBy = state === "Completed" ? "Recently Modified" : sort;
    if (undated && (orderBy !== "By Due Date" || filter !== "All")) return emptyPage;

    const tasks = ctx.db.query("tasks");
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

    // A due date range and a separate sort field cannot both lead the index.
    // In this case, filter within the ordered Collection and cap each scan.
    const needsDateFilter = orderBy !== "By Due Date" && filter !== "All";
    const result = needsDateFilter
      ? await ordered
          .filter((q) =>
            filter === "Due Today"
              ? q.eq(q.field("dueDate"), today)
              : q.and(q.neq(q.field("dueDate"), null), q.lt(q.field("dueDate"), today)),
          )
          .paginate({
            ...paginationOpts,
            maximumRowsRead: Math.min(paginationOpts.maximumRowsRead ?? 1024, 1024),
          })
      : await ordered.paginate(paginationOpts);

    return {
      ...result,
      page: result.page.map(
        ({ _id, title, note, dueDate, taskState, createdDate, modifiedDate, revision }) => ({
          id: _id,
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
