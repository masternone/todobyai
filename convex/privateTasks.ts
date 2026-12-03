import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { canChangeTaskState, editTaskFields, normalizeTaskDraft } from "../src/domain/task";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import {
  ensurePrivateCollection,
  findPrivateCollection,
  requireIdentity,
} from "./model/privateCollection";
import { taskFields, taskState } from "./schema";

const editableFields = {
  title: taskFields.title,
  note: v.optional(taskFields.note),
  dueDate: v.optional(taskFields.dueDate),
};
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
    });
  },
});

async function requirePrivateTask(ctx: MutationCtx, taskId: Id<"tasks">) {
  const collection = await findPrivateCollection(ctx, await requireIdentity(ctx));
  const task = await ctx.db.get("tasks", taskId);
  if (!task || task.collectionId !== collection?._id) throw new ConvexError("Task not found.");
  return task;
}

export const edit = mutation({
  args: { taskId: v.id("tasks"), fields: v.object(editableFields).partial() },
  returns: v.null(),
  handler: async (ctx, { taskId, fields }) => {
    const task = await requirePrivateTask(ctx, taskId);
    await ctx.db.patch("tasks", taskId, {
      ...editTaskFields(task, fields),
      modifiedDate: new Date().toISOString(),
    });
    return null;
  },
});

export const move = mutation({
  args: { taskId: v.id("tasks"), state: taskState },
  returns: v.null(),
  handler: async (ctx, { taskId, state }) => {
    const task = await requirePrivateTask(ctx, taskId);
    if (canChangeTaskState(task.taskState, state)) {
      await ctx.db.patch("tasks", taskId, {
        taskState: state,
        modifiedDate: new Date().toISOString(),
      });
    }
    return null;
  },
});

export const remove = mutation({
  args: { taskId: v.id("tasks") },
  returns: v.null(),
  handler: async (ctx, { taskId }) => {
    await requirePrivateTask(ctx, taskId);
    await ctx.db.delete("tasks", taskId);
    return null;
  },
});

export const list = query({
  args: {
    paginationOpts: paginationOptsValidator,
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
  returns: paginationResultValidator(v.object({ id: v.id("tasks"), ...taskFields })),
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
        ({ _id, title, note, dueDate, taskState, createdDate, modifiedDate }) => ({
          id: _id,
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
