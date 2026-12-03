import { useAuth } from "@clerk/tanstack-react-start";
import { ConvexReactClient, useConvexAuth, useMutation, usePaginatedQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  privateTaskPageSize,
  type PrivateTask,
  type PrivateTaskListOptions,
  type PrivateTaskSnapshot,
} from "./client/convexTaskClient";
import { getConvexTaskUrl } from "./taskBackend";
import { defaultTaskSort, type TaskActions, type TaskViewName } from "./taskAppState";
import { useLocalDay } from "./localDay";
import {
  TaskView,
  useTaskViewControls,
  type TaskViewControls,
  type TaskViewList,
} from "./taskSurface";

const readError = "Could not load Tasks. Check your connection and refresh Tasks to try again.";

export function ConvexTaskView({
  view,
  snapshot,
}: {
  view: TaskViewName;
  snapshot: PrivateTaskSnapshot | null;
}) {
  const { isSignedIn, sessionId, userId } = useAuth();
  if (!isSignedIn || !sessionId || !userId) return null;

  const initialTasks =
    snapshot?.sessionId === sessionId && snapshot.userId === userId ? snapshot.tasks : undefined;

  return (
    <ConvexTaskSession
      key={`${userId}:${sessionId}:${view}`}
      view={view}
      initialTasks={initialTasks}
    />
  );
}

function ConvexTaskSession({
  view,
  initialTasks,
}: {
  view: TaskViewName;
  initialTasks?: PrivateTask[];
}) {
  const controls = useTaskViewControls(view);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((current) => current + 1);

  return (
    <TaskReadBoundary
      key={attempt}
      fallback={
        <TaskView
          controls={controls}
          lists={{}}
          isLoading={false}
          error={readError}
          onRetry={retry}
          today=""
        />
      }
    >
      <ConvexSessionClient>
        <LivePrivateTasks
          controls={controls}
          initialTasks={attempt === 0 ? initialTasks : undefined}
          onRetry={retry}
        />
      </ConvexSessionClient>
    </TaskReadBoundary>
  );
}

function ConvexSessionClient({ children }: { children: ReactNode }) {
  // A session gets its own WebSocket and query cache. Switching identities
  // unmounts this provider before the next session can subscribe.
  const [client] = useState(() => new ConvexReactClient(getConvexTaskUrl(), { expectAuth: true }));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Let the auth provider unsubscribe first and allow React to replay the effect.
      queueMicrotask(() => {
        if (!mounted.current) void client.close();
      });
    };
  }, [client]);

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

function LivePrivateTasks({
  controls,
  initialTasks,
  onRetry,
}: {
  controls: TaskViewControls;
  initialTasks?: PrivateTask[];
  onRetry: () => void;
}) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const provision = useMutation(api.privateTasks.provision);
  const create = useMutation(api.privateTasks.create);
  const edit = useMutation(api.privateTasks.edit);
  const move = useMutation(api.privateTasks.move);
  const remove = useMutation(api.privateTasks.remove);
  const [provisionFailed, setProvisionFailed] = useState(false);
  const today = useLocalDay();
  const { view, filter, sort, showCompleted } = controls;
  const state = view === "Archive" ? "Archived" : "Active";
  const dateFilter = { filter, today: filter === "All" ? "" : today };
  const matchesSnapshot = filter === "All" && sort === defaultTaskSort(view);
  const tasks = usePrivateTaskList(
    isAuthenticated ? { state, sort, ...dateFilter } : "skip",
    matchesSnapshot ? initialTasks : undefined,
  );
  const completed = usePrivateTaskList(
    isAuthenticated && view === "Tasks" && showCompleted
      ? { state: "Completed", ...dateFilter }
      : "skip",
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    void provision({}).catch(() => {
      if (active) setProvisionFailed(true);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, provision]);

  const error =
    !isLoading && !isAuthenticated
      ? "Could not verify your session. Refresh Tasks or sign in again."
      : provisionFailed
        ? readError
        : undefined;
  const actions: TaskActions | undefined =
    isAuthenticated && !error
      ? {
          addTask: async (input) => {
            await create(input);
          },
          updateTask: async (taskId, fields) => {
            await edit({ taskId: taskId as Id<"tasks">, fields });
          },
          moveTask: async (taskId, state) => {
            await move({ taskId: taskId as Id<"tasks">, state });
          },
          deleteTask: async (taskId) => {
            await remove({ taskId: taskId as Id<"tasks"> });
          },
        }
      : undefined;

  return (
    <TaskView
      controls={controls}
      lists={error ? {} : { [state]: tasks, Completed: completed }}
      isLoading={!error && (isLoading || tasks.isLoading)}
      error={error}
      onRetry={onRetry}
      actions={actions}
      today={today}
    />
  );
}

function usePrivateTaskList(
  options: PrivateTaskListOptions | "skip",
  initialTasks?: PrivateTask[],
): TaskViewList {
  const [loadedOnce, setLoadedOnce] = useState(false);
  const pages = usePaginatedQuery(api.privateTasks.list, options, {
    initialNumItems: privateTaskPageSize,
  });
  const loadingFirst = pages.status === "LoadingFirstPage";

  useEffect(() => {
    if (!loadingFirst) setLoadedOnce(true);
  }, [loadingFirst]);

  // Due date order ends with undated Tasks in newest-first order.
  const undatedOptions =
    options !== "skip" &&
    options.sort === "By Due Date" &&
    options.filter === "All" &&
    pages.status === "Exhausted"
      ? { ...options, undated: true as const }
      : "skip";
  const undated = usePaginatedQuery(api.privateTasks.list, undatedOptions, {
    initialNumItems: privateTaskPageSize,
  });
  const next = undatedOptions === "skip" ? pages : undated;
  const pending =
    next.status === "LoadingMore" ||
    (undatedOptions !== "skip" && next.status === "LoadingFirstPage");
  const snapshot = !loadedOnce && loadingFirst ? initialTasks : undefined;

  return {
    tasks: snapshot ?? [...pages.results, ...undated.results],
    hasLoaded: Boolean(snapshot) || !loadingFirst,
    isLoading: loadingFirst && !snapshot,
    loadMore:
      next.status === "CanLoadMore" || pending
        ? { run: () => next.loadMore(privateTaskPageSize), pending }
        : undefined,
  };
}

class TaskReadBoundary extends Component<{ children: ReactNode; fallback: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
