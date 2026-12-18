import { createFileRoute, redirect } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef } from "react";
import { RequireSignedIn } from "../auth";
import { TaskAppShell } from "../taskApp";
import { taskBackend } from "../taskBackend";
import { TaskPageHeader } from "../taskPageHeader";

const ConvexCollectionView = lazy(() =>
  import("../convexCollectionView").then((module) => ({ default: module.ConvexCollectionView })),
);

export const Route = createFileRoute("/collections")({
  beforeLoad: () => {
    if (taskBackend === "libsql") throw redirect({ to: "/task", replace: true });
  },
  head: () => ({ meta: [{ title: "Manage Collections | Todo by AI" }] }),
  component: CollectionsRoute,
});

function CollectionsRoute() {
  return (
    <RequireSignedIn>
      <TaskAppShell>
        <CollectionsPage />
      </TaskAppShell>
    </RequireSignedIn>
  );
}

function CollectionsPage() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <>
      <TaskPageHeader title="Manage Collections" headingRef={heading} />
      <Suspense fallback={<p role="status">Loading Collections…</p>}>
        <ConvexCollectionView />
      </Suspense>
    </>
  );
}
