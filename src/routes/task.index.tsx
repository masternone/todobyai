import { createFileRoute } from "@tanstack/react-router";
import { loadTaskViewRoute, TaskViewRoute } from "../taskViewRoute";

export const Route = createFileRoute("/task/")({
  loader: () => loadTaskViewRoute("Tasks"),
  gcTime: 0,
  staleTime: 0,
  component: TasksRoute,
});

function TasksRoute() {
  return <TaskViewRoute data={Route.useLoaderData()} view="Tasks" />;
}
