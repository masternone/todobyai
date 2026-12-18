import { createFileRoute } from "@tanstack/react-router";
import { loadTaskViewRoute, TaskViewRoute } from "../taskViewRoute";

export const Route = createFileRoute("/task/archive")({
  loader: () => loadTaskViewRoute("Archive"),
  gcTime: 0,
  staleTime: 0,
  component: ArchiveRoute,
});

function ArchiveRoute() {
  return <TaskViewRoute data={Route.useLoaderData()} view="Archive" />;
}
