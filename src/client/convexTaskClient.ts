import { createServerFn } from "@tanstack/react-start";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { loadTasksForClerkSession } from "../server/convexTaskReads";
import type { TaskViewName } from "../taskAppState";

export const taskPageSize = 50;
export type TaskRecord = FunctionReturnType<typeof api.privateTasks.list>["page"][number];
export type TaskListOptions = Omit<FunctionArgs<typeof api.privateTasks.list>, "paginationOpts">;
export type TaskSnapshot = {
  userId: string;
  sessionId: string;
  tasks: TaskRecord[];
};

export const loadTasks = createServerFn({ method: "GET" })
  .validator((view: TaskViewName) => view)
  .handler(async ({ data: view }) => {
    try {
      return await loadTasksForClerkSession(view, taskPageSize);
    } catch {
      // The live query can recover or report an error after hydration.
      return null;
    }
  });
