import { Outlet, createFileRoute } from "@tanstack/react-router";
import { RequireSignedIn } from "../auth";
import { LibSqlTaskAppState, TaskAppShell } from "../taskApp";
import { taskBackend } from "../taskBackend";

export const Route = createFileRoute("/task")({
  component: TaskRouteLayout,
});

function TaskRouteLayout() {
  return (
    <RequireSignedIn>
      <TaskAppShell>
        {taskBackend === "convex" ? (
          <Outlet />
        ) : (
          <LibSqlTaskAppState>
            <Outlet />
          </LibSqlTaskAppState>
        )}
      </TaskAppShell>
    </RequireSignedIn>
  );
}
