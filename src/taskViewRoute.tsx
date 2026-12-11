import { lazy, Suspense } from "react";
import { loadPrivateTasks } from "./client/convexTaskClient";
import { loadTaskView } from "./client/taskClient";
import type { TaskViewName } from "./taskAppState";
import { taskBackend } from "./taskBackend";
import { TaskSurface } from "./taskSurface";

const ConvexTaskView = lazy(() =>
  import("./convexTaskView").then((module) => ({ default: module.ConvexTaskView })),
);

export async function loadTaskViewRoute(view: TaskViewName) {
  return taskBackend === "convex"
    ? { backend: "convex" as const, snapshot: await loadPrivateTasks({ data: view }) }
    : { backend: "libsql" as const, snapshot: await loadTaskView({ data: view }) };
}

export function TaskViewRoute({
  view,
  data,
}: {
  view: TaskViewName;
  data: Awaited<ReturnType<typeof loadTaskViewRoute>>;
}) {
  return data.backend === "convex" ? (
    <Suspense fallback={<p role="status">Loading Tasks…</p>}>
      <ConvexTaskView view={view} snapshot={data.snapshot} />
    </Suspense>
  ) : (
    <TaskSurface initialTasks={data.snapshot} view={view} />
  );
}
