import { ConvexError } from "convex/values";
import { taskCollectionMoveErrors } from "./domain/task";

export function taskAccessFailure(error: unknown) {
  const reason =
    error instanceof ConvexError ? error.data : error instanceof Error ? error.message : "";
  if (reason === "Sign in to access Tasks.") return "session";
  if (reason === "Task access denied.") return "task";
}

type TaskAction = "create" | "save" | "complete" | "archive" | "restore" | "delete" | "move";

const outcomes: Record<TaskAction, string> = {
  create: "created",
  save: "saved",
  complete: "completed",
  archive: "archived",
  restore: "restored",
  delete: "deleted",
  move: "moved",
};

export function taskActionError(error: unknown, action: TaskAction): string {
  if (error instanceof Error) {
    const reason = error instanceof ConvexError ? error.data : error.message;
    if (error.name === "AuthenticationRequiredError" || reason === "Sign in to access Tasks.") {
      return `Sign in again before you ${action} the task. Your changes are still here.`;
    }
    if (typeof reason === "string" && reason.startsWith("Task changed.")) return reason;
    if (
      action === "move" &&
      typeof reason === "string" &&
      Object.values(taskCollectionMoveErrors).includes(reason)
    )
      return reason;
    if (reason === "Tasks are disconnected.")
      return "Disconnected. Your change was not sent. Reconnect before trying again.";
    if (reason === "Task access denied.")
      return "Task access was denied. Refresh Tasks or sign in again.";
    if (reason === "Title is required.") {
      return "Title is required. Enter a title and try again.";
    }
    if (reason === "Task not found.") {
      return "This Task is no longer available. Refresh Tasks to see the current list.";
    }
  }

  return `Could not confirm whether the task was ${outcomes[action]}. Check your connection, then refresh Tasks before trying again.`;
}
