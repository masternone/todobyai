import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const taskState = v.union(
  v.literal("Active"),
  v.literal("Completed"),
  v.literal("Archived"),
);

export const taskFields = {
  title: v.string(),
  note: v.union(v.string(), v.null()),
  dueDate: v.union(v.string(), v.null()),
  createdDate: v.string(),
  modifiedDate: v.string(),
  taskState,
};

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    clerkUserId: v.string(),
  }).index("by_tokenIdentifier", ["tokenIdentifier"]),
  collections: defineTable({
    kind: v.literal("private"),
    name: v.literal("Private"),
    ownerUserId: v.id("users"),
  }).index("by_ownerUserId_and_kind", ["ownerUserId", "kind"]),
  tasks: defineTable({
    collectionId: v.id("collections"),
    ...taskFields,
    revision: v.optional(v.number()),
  })
    .index("by_collectionId_and_taskState_and_createdDate", [
      "collectionId",
      "taskState",
      "createdDate",
    ])
    .index("by_collectionId_and_taskState_and_modifiedDate", [
      "collectionId",
      "taskState",
      "modifiedDate",
    ])
    .index("by_collectionId_and_taskState_and_dueDate_and_createdDate", [
      "collectionId",
      "taskState",
      "dueDate",
      "createdDate",
    ]),
});
