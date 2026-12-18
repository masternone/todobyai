import { createServerFn } from "@tanstack/react-start";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { loadPrivateTasksForClerkSession } from "../server/convexTaskReads";
import { taskBackend } from "../taskBackend";
import type { TaskViewName } from "../taskAppState";

export const privateTaskPageSize = 50;
export type PrivateTask = FunctionReturnType<typeof api.privateTasks.list>["page"][number];
export type PrivateTaskListOptions = Omit<
  FunctionArgs<typeof api.privateTasks.list>,
  "paginationOpts"
>;
export type PrivateTaskSnapshot = {
  userId: string;
  sessionId: string;
  tasks: PrivateTask[];
};

export const loadPrivateTasks = createServerFn({ method: "GET" })
  .validator((view: TaskViewName) => view)
  .handler(async ({ data: view }) => {
    if (taskBackend !== "convex") return null;

    try {
      return await loadPrivateTasksForClerkSession(view, privateTaskPageSize);
    } catch {
      // The live query can recover or report an error after hydration.
      return null;
    }
  });
