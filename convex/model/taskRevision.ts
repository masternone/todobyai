import { ConvexError } from "convex/values";

// Existing records begin at revision zero. Modified Date is display data and
// may be identical for separate writes.
export function taskRevision(task: { revision?: number }): number {
  return task.revision ?? 0;
}

// Call after authorization, within the same mutation that writes the Task.
// Task movement between Collections must use this contract too.
export function requireTaskRevision(
  task: { revision?: number; title: string; taskState: string },
  expectedRevision: number,
) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new ConvexError("Invalid Task revision.");
  }
  if (taskRevision(task) !== expectedRevision) {
    throw new ConvexError(
      `Task changed. Its current Title is "${task.title}" and Task State is ${task.taskState}. Review the current Task before trying again.`,
    );
  }
  return expectedRevision + 1;
}
