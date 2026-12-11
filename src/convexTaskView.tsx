import { useAuth } from "@clerk/tanstack-react-start";
import {
  ConvexReactClient,
  useConvex,
  useAction,
  useConvexAuth,
  useConvexConnectionState,
  useMutation,
  usePaginatedQuery,
  useQuery,
} from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexError } from "convex/values";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  privateTaskPageSize,
  type PrivateTask,
  type PrivateTaskListOptions,
  type PrivateTaskSnapshot,
} from "./client/convexTaskClient";
import { taskActionError } from "./taskActionError";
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
      fallback={(accessDenied) => (
        <TaskView
          controls={controls}
          lists={{}}
          isLoading={false}
          error={
            accessDenied ? "Task access was denied. Refresh Tasks or sign in again." : readError
          }
          onRetry={retry}
          today=""
        />
      )}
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
  const client = useConvex();
  const connection = useConvexConnectionState();
  const [online, setOnline] = useState(true);
  const [commandError, setCommandError] = useState<string | undefined>();
  const [denied, setDenied] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const refresh = connection.connectionCount;
  const connected = online && connection.isWebSocketConnected;
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const editedTask = useQuery(
    api.privateTasks.get,
    isAuthenticated && !denied && editingTaskId
      ? { taskId: editingTaskId as Id<"tasks">, refresh }
      : "skip",
  );
  const collections = useQuery(
    api.collections.list,
    isAuthenticated && !denied ? { refresh } : "skip",
  );
  const createCollection = useMutation(api.collections.create);
  const renameCollection = useMutation(api.collections.rename);
  const syncOwner = useAction(api.collections.syncOwner);
  const [ownerInfoError, setOwnerInfoError] = useState<string>();
  async function refreshOwnerInfo() {
    setOwnerInfoError(undefined);
    try {
      await syncOwner({});
    } catch {
      setOwnerInfoError("Could not load the Owner's email. Try again when connected.");
    }
  }
  useEffect(() => {
    if (isAuthenticated && connected && !denied) void refreshOwnerInfo();
  }, [isAuthenticated, connected, denied, syncOwner]);
  const provision = useMutation(api.privateTasks.provision);
  const create = useMutation(api.privateTasks.create);
  const edit = useMutation(api.privateTasks.edit);
  const move = useMutation(api.privateTasks.move);
  const remove = useMutation(api.privateTasks.remove);
  const [provisionFailed, setProvisionFailed] = useState(false);
  const today = useLocalDay();
  const { view, filter, sort, showCompleted } = controls;
  const state = view === "Archive" ? "Archived" : "Active";
  const dateFilter = { refresh, filter, today: filter === "All" ? "" : today };
  const matchesSnapshot = filter === "All" && sort === defaultTaskSort(view);
  const tasks = usePrivateTaskList(
    isAuthenticated && !denied ? { state, sort, ...dateFilter } : "skip",
    matchesSnapshot ? initialTasks : undefined,
  );
  const completed = usePrivateTaskList(
    isAuthenticated && !denied && view === "Tasks" && showCompleted
      ? { state: "Completed", ...dateFilter }
      : "skip",
  );

  useEffect(() => {
    if (!isAuthenticated || !connected || denied) return;
    let active = true;
    void provision({}).catch(() => {
      if (active) setProvisionFailed(true);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, connected, denied, provision]);

  const error = denied
    ? "Task access was denied. Refresh Tasks or sign in again."
    : !isLoading && !isAuthenticated
      ? "Could not verify your session. Refresh Tasks or sign in again."
      : provisionFailed
        ? readError
        : undefined;
  const ready =
    connected &&
    collections !== undefined &&
    !tasks.isLoading &&
    !(showCompleted && completed.isLoading) &&
    (!editingTaskId || editedTask !== undefined);
  async function command(
    run: () => Promise<unknown>,
    stateAction?: "restore" | "complete" | "archive",
  ) {
    // Recheck at the event boundary. Never enqueue a new command while offline.
    if (!ready || !navigator.onLine || !client.connectionState().isWebSocketConnected)
      throw new Error("Tasks are disconnected.");
    setCommandError(undefined);
    try {
      await run();
    } catch (error) {
      if (isTaskAccessError(error)) setDenied(true);
      else if (stateAction) setCommandError(taskActionError(error, stateAction));
      throw error;
    }
  }
  const actions: TaskActions | undefined =
    isAuthenticated && !error
      ? {
          addTask: async (input) => {
            if (!input.collectionId) throw new Error("Select a Collection before creating a Task.");
            await command(() =>
              create({ ...input, collectionId: input.collectionId as Id<"collections"> }),
            );
          },
          updateTask: async (taskId, fields, expectedRevision) => {
            await command(() =>
              edit({
                taskId: taskId as Id<"tasks">,
                fields,
                expectedRevision: requireRevision(expectedRevision),
              }),
            );
          },
          moveTask: async (taskId, state, expectedRevision) => {
            await command(
              () =>
                move({
                  taskId: taskId as Id<"tasks">,
                  state,
                  expectedRevision: requireRevision(expectedRevision),
                }),
              state === "Active" ? "restore" : state === "Completed" ? "complete" : "archive",
            );
          },
          deleteTask: async (taskId, expectedRevision) => {
            await command(() =>
              remove({
                taskId: taskId as Id<"tasks">,
                expectedRevision: requireRevision(expectedRevision),
              }),
            );
          },
        }
      : undefined;

  return (
    <TaskView
      key={error ? "denied" : "authorized"}
      controls={controls}
      collections={
        !error && collections
          ? {
              choices: collections,
              ownerInfoError,
              retryOwnerInfo: () => {
                if (ready) void refreshOwnerInfo();
              },
              create: async (name) => {
                await command(() => createCollection({ name }));
              },
              rename: async (id, name) => {
                await command(() =>
                  renameCollection({ collectionId: id as Id<"collections">, name }),
                );
              },
            }
          : undefined
      }
      actionNotice={error ? undefined : commandError}
      changesDisabled={!ready}
      editedTask={editedTask}
      onEditTaskChange={setEditingTaskId}
      connectionMessage={
        !connected
          ? connection.inflightMutations > 0
            ? "Disconnected. A change is awaiting confirmation. Its result is unknown until reconnecting. The last loaded Tasks may be out of date."
            : "Disconnected. Showing the last loaded Tasks, which may be out of date. Changes are disabled until reconnecting."
          : !ready
            ? "Refreshing current Tasks before changes are enabled…"
            : undefined
      }
      lists={
        error
          ? {}
          : {
              [state]: {
                ...tasks,
                tasks: tasks.tasks.map((task) => ({
                  ...task,
                  collection: collections?.find(
                    (collection) => collection.id === (task as PrivateTask).collectionId,
                  ),
                })),
              },
              Completed: {
                ...completed,
                tasks: completed.tasks.map((task) => ({
                  ...task,
                  collection: collections?.find(
                    (collection) => collection.id === (task as PrivateTask).collectionId,
                  ),
                })),
              },
            }
      }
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
  const cache = useRef<{ key: string; tasks: PrivateTask[] } | null>(null);
  const queryKey = options === "skip" ? "skip" : JSON.stringify({ ...options, refresh: undefined });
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

  const results = [...pages.results, ...undated.results];
  useEffect(() => {
    if (!loadingFirst && options !== "skip") cache.current = { key: queryKey, tasks: results };
  });
  const retained =
    loadingFirst && cache.current?.key === queryKey ? cache.current.tasks : undefined;
  return {
    tasks: snapshot ?? retained ?? results,
    hasLoaded: Boolean(snapshot || retained) || !loadingFirst,
    isLoading: loadingFirst || (undatedOptions !== "skip" && undated.status === "LoadingFirstPage"),
    loadMore:
      next.status === "CanLoadMore" || pending
        ? { run: () => next.loadMore(privateTaskPageSize), pending }
        : undefined,
  };
}

class TaskReadBoundary extends Component<{
  children: ReactNode;
  fallback: (accessDenied: boolean) => ReactNode;
}> {
  state = { failed: false, accessDenied: false };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, accessDenied: isTaskAccessError(error) };
  }

  render() {
    return this.state.failed ? this.props.fallback(this.state.accessDenied) : this.props.children;
  }
}

function requireRevision(revision?: number): number {
  if (revision === undefined) throw new Error("Refresh Tasks before changing this Task.");
  return revision;
}

function isTaskAccessError(error: unknown): boolean {
  const reason =
    error instanceof ConvexError ? error.data : error instanceof Error ? error.message : "";
  return reason === "Sign in to access Tasks." || reason === "Task access denied.";
}
