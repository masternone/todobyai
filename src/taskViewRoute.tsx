import { lazy, Suspense } from "react";
import { loadPrivateTasks } from "./client/convexTaskClient";
import type { TaskViewName } from "./taskAppState";

const ConvexTaskView = lazy(() =>
  import("./convexTaskView").then((module) => ({ default: module.ConvexTaskView })),
);

export async function loadTaskViewRoute(view: TaskViewName) {
  return loadPrivateTasks({ data: view });
}

export function TaskViewRoute({
  view,
  data,
}: {
  view: TaskViewName;
  data: Awaited<ReturnType<typeof loadTaskViewRoute>>;
}) {
  return (
    <Suspense fallback={<p role="status">Loading Tasks…</p>}>
      <ConvexTaskView view={view} snapshot={data} />
    </Suspense>
  );
}
