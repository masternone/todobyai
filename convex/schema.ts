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
  legacyTaskImports: defineTable({
    batchIndex: v.optional(v.number()),
    snapshot: v.optional(v.string()),
    lastLegacyId: v.optional(v.string()),
    issuer: v.string(),
    mapping: v.array(v.object({ legacyId: v.string(), taskId: v.id("tasks") })),
  }).index("by_batchIndex", ["batchIndex"]),
  deletedIdentities: defineTable({
    issuer: v.string(),
    clerkUserId: v.string(),
  }).index("by_issuer_and_clerkUserId", ["issuer", "clerkUserId"]),
  users: defineTable({
    tokenIdentifier: v.string(),
    clerkUserId: v.string(),
    email: v.optional(v.string()),
  }).index("by_tokenIdentifier", ["tokenIdentifier"]),
  collections: defineTable({
    kind: v.union(v.literal("private"), v.literal("shared")),
    name: v.string(),
    ownerUserId: v.id("users"),
    contentRevision: v.optional(v.number()),
    taskCount: v.optional(v.number()),
  })
    .index("by_ownerUserId_and_kind", ["ownerUserId", "kind"])
    .index("by_ownerUserId_and_name", ["ownerUserId", "name"]),
  collectionMembers: defineTable({
    collectionId: v.id("collections"),
    issuer: v.string(),
    clerkUserId: v.string(),
    email: v.optional(v.string()),
  })
    .index("by_collectionId_and_issuer_and_clerkUserId", ["collectionId", "issuer", "clerkUserId"])
    .index("by_issuer_and_clerkUserId", ["issuer", "clerkUserId"]),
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
