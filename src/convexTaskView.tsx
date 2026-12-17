import { useAuth } from "@clerk/tanstack-react-start";
import {
  useConvexAuth,
  useMutation,
  usePaginatedQuery,
  useQuery,
  useQuery_experimental as useQueryResult,
} from "convex/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  privateTaskPageSize,
  type PrivateTask,
  type PrivateTaskListOptions,
  type PrivateTaskSnapshot,
} from "./client/convexTaskClient";
import { taskActionError } from "./taskActionError";
import {
  ConvexReadBoundary,
  ConvexSessionClient,
  taskAccessFailure,
  useCollectionOwnerInfo,
  useConvexTaskConnection,
} from "./convexSession";
import type { CollectionChoice } from "./collectionChoices";
import { defaultTaskSort, type TaskActions, type TaskViewName } from "./taskAppState";
import { useLocalDay } from "./localDay";
import {
  TaskView,
  useTaskViewControls,
  type TaskListItem,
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
    <ConvexReadBoundary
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
    </ConvexReadBoundary>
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
  const { client, connection, connected } = useConvexTaskConnection();
  const [commandError, setCommandError] = useState<string | undefined>();
  const [denied, setDenied] = useState(false);
  const [observed, setObserved] = useState<{ id: string; collectionId?: string } | null>(null);
  const refresh = connection.connectionCount;
  const collections = useQuery(
    api.collections.list,
    isAuthenticated && !denied ? { refresh } : "skip",
  );
  const observation = useQueryResult({
    query: api.privateTasks.get,
    args:
      isAuthenticated && !denied && observed
        ? { taskId: observed.id as Id<"tasks">, refresh }
        : "skip",
  });
  if (observation.status === "error" && taskAccessFailure(observation.error) !== "task")
    throw observation.error;
  const observedTask = observation.status === "success" ? observation.data : undefined;
  const accessRevoked =
    observation.status === "error" ||
    Boolean(
      observed &&
      observedTask === null &&
      collections &&
      !collections.some(({ id }) => id === observed.collectionId),
    );
  useLayoutEffect(() => {
    if (observed && observedTask && observed.collectionId !== observedTask.collectionId) {
      setObserved({ id: observed.id, collectionId: observedTask.collectionId });
    }
  }, [observed, observedTask]);
  useCollectionOwnerInfo(isAuthenticated && connected && !denied);
  const provision = useMutation(api.privateTasks.provision);
  const create = useMutation(api.privateTasks.create);
  const edit = useMutation(api.privateTasks.edit);
  const move = useMutation(api.privateTasks.move);
  const moveToCollection = useMutation(api.privateTasks.moveToCollection);
  const remove = useMutation(api.privateTasks.remove);
  const [provisionFailed, setProvisionFailed] = useState(false);
  const today = useLocalDay();
  const { view, filter, sort, showCompleted, collectionFilter } = controls;
  const state = view === "Archive" ? "Archived" : "Active";
  const listFilters = {
    refresh,
    filter,
    today: filter === "All" ? "" : today,
    collectionId: collectionFilter ? (collectionFilter as Id<"collections">) : undefined,
  };
  const matchesSnapshot = !collectionFilter && filter === "All" && sort === defaultTaskSort(view);
  const subscribe =
    isAuthenticated &&
    !denied &&
    (!collectionFilter || !collections || collections.some(({ id }) => id === collectionFilter));
  const tasks = usePrivateTaskList(
    subscribe ? { state, sort, ...listFilters } : "skip",
    matchesSnapshot ? initialTasks : undefined,
  );
  const completed = usePrivateTaskList(
    subscribe && view === "Tasks" && showCompleted
      ? { state: "Completed", sort: sort === "By Collection" ? sort : undefined, ...listFilters }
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
    (!observed || observedTask !== undefined);
  async function command<T>(
    run: () => Promise<T>,
    stateAction?: "restore" | "complete" | "archive",
  ) {
    // Recheck at the event boundary. Never enqueue a new command while offline.
    if (!ready || !navigator.onLine || !client.connectionState().isWebSocketConnected)
      throw new Error("Tasks are disconnected.");
    setCommandError(undefined);
    try {
      return await run();
    } catch (error) {
      if (taskAccessFailure(error) === "session") setDenied(true);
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
          moveTaskToCollection: ({
            taskId,
            sourceCollectionId,
            destinationCollectionId,
            expectedRevision,
          }) =>
            command(() =>
              moveToCollection({
                taskId: taskId as Id<"tasks">,
                sourceCollectionId: sourceCollectionId as Id<"collections">,
                destinationCollectionId: destinationCollectionId as Id<"collections">,
                expectedRevision,
              }),
            ),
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
      collections={error ? undefined : collections}
      actionNotice={error ? undefined : commandError}
      changesDisabled={!ready}
      displayControlsDisabled={!connected}
      observedTask={observedTask}
      accessRevoked={accessRevoked}
      onObservedTaskChange={setObserved}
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
              [state]: withCollections(tasks, collections),
              Completed: withCollections(completed, collections),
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

type LiveTaskList = Omit<TaskViewList, "tasks"> & { tasks: PrivateTask[] };

function withCollections(
  list: LiveTaskList,
  collections: CollectionChoice[] | undefined,
): TaskViewList {
  if (!collections) return list;
  const byId = new Map(collections.map((collection) => [collection.id, collection]));
  const tasks: TaskListItem[] = list.tasks.flatMap((task) => {
    const collection = byId.get(task.collectionId);
    return collection ? [{ ...task, collection }] : [];
  });
  return { ...list, tasks };
}

function usePrivateTaskList(
  options: PrivateTaskListOptions | "skip",
  initialTasks?: PrivateTask[],
): LiveTaskList {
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
    if (options === "skip") cache.current = null;
    else if (!loadingFirst) cache.current = { key: queryKey, tasks: results };
  });
  if (options === "skip" && !initialTasks) return { tasks: [], hasLoaded: true, isLoading: false };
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

function requireRevision(revision?: number): number {
  if (revision === undefined) throw new Error("Refresh Tasks before changing this Task.");
  return revision;
}
