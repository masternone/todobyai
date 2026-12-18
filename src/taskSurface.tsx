import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowRightLeft,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  type MainViewTasks,
  isDueToday,
  isPastDue,
  type Task,
  type TaskFilter,
  type TaskSort,
  type TaskState,
} from "./domain/task";
import {
  defaultTaskSort,
  type TaskActions,
  type TaskDraftFields,
  type TaskViewName,
  type TaskViewSort,
  type TaskViewSnapshot,
  useTaskAppState,
} from "./taskAppState";
import { useAppAuth } from "./auth";
import { taskActionError } from "./taskActionError";
import { collectionLabel, type CollectionChoice } from "./collectionChoices";
import { buttonClass, cx, fieldClass, iconButton } from "./taskControls";
import { TaskPageHeader } from "./taskPageHeader";
import { TaskCollectionMoveDialog } from "./taskCollectionMove";
import { TaskSelect } from "./taskSelect";
import { Toast, useToast } from "./toast";

export type TaskListItem = Omit<Task, "ownerUserId"> & {
  revision?: number;
  collection?: CollectionChoice;
};
export type TaskViewList = {
  tasks: TaskListItem[];
  isLoading: boolean;
  hasLoaded: boolean;
  loadMore?: { run: () => void; pending: boolean };
};
const emptyListText: Record<TaskState, string> = {
  Active: "No active tasks match this filter.",
  Completed: "No completed tasks match this filter.",
  Archived: "No archived tasks yet.",
};
type DeleteConfirmation = TaskListItem | null;
type TaskRowActions = {
  disabled?: boolean;
  onEdit: (task: TaskListItem) => void;
  onDelete: (task: TaskListItem) => void;
  onMove: (taskId: string, state: TaskState, revision?: number) => Promise<void>;
  onMoveToCollection?: (task: TaskListItem, trigger: HTMLButtonElement) => void;
};

const emptyDraft: TaskDraftFields = { title: "", note: "", dueDate: "" };
const filters: TaskFilter[] = ["All", "Past Due", "Due Today"];
const sorts: TaskSort[] = ["Newest", "Oldest", "Recently Modified", "By Due Date"];
const focusRing = "focus-ring";
const taskCheckButton = `${focusRing} inline-flex h-11 min-h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50`;
export function TaskSurface(props: { view: TaskViewName; initialTasks: TaskViewSnapshot | null }) {
  const { userId } = useAppAuth();
  return (
    <TaskSurfaceForUser
      key={userId}
      view={props.view}
      initialTasks={props.initialTasks?.ownerUserId === userId ? props.initialTasks : null}
    />
  );
}

function TaskSurfaceForUser({
  view,
  initialTasks,
}: {
  view: TaskViewName;
  initialTasks: TaskViewSnapshot | null;
}) {
  const controls = useTaskViewControls(view);
  const data = useLibSqlTaskView(controls, initialTasks);
  return <TaskView controls={controls} {...data} />;
}

export function useTaskViewControls(view: TaskViewName) {
  const [filter, setFilter] = useState<TaskFilter>("All");
  const [collectionFilter, setCollectionFilter] = useState("");
  const [sort, setSort] = useState<TaskViewSort>(() => defaultTaskSort(view));
  const [showCompleted, setShowCompleted] = useState(false);
  return {
    view,
    filter,
    setFilter,
    collectionFilter,
    setCollectionFilter,
    sort,
    setSort,
    showCompleted,
    setShowCompleted,
  };
}

export type TaskViewControls = ReturnType<typeof useTaskViewControls>;

export function TaskView({
  controls,
  collections,
  actions,
  lists,
  isLoading,
  error,
  onRetry,
  today,
  changesDisabled = false,
  displayControlsDisabled = changesDisabled,
  actionNotice,
  connectionMessage,
  editedTask,
  editorRevoked,
  onEditTaskChange,
}: {
  controls: TaskViewControls;
  collections?: CollectionChoice[];
  changesDisabled?: boolean;
  displayControlsDisabled?: boolean;
  actionNotice?: string;
  connectionMessage?: string;
  editedTask?: TaskListItem | null;
  editorRevoked?: boolean;
  onEditTaskChange?: (editing: { id: string; collectionId?: string } | null) => void;
  actions?: TaskActions;
  lists: Partial<Record<TaskState, TaskViewList>>;
  isLoading: boolean;
  error?: string;
  onRetry: () => void;
  today: string;
}) {
  const composer = useTaskComposer();
  const [editingTask, setEditingTask] = useState<TaskListItem | null>(null);
  function closeEditor() {
    setEditingTask(null);
    onEditTaskChange?.(null);
  }
  const { view, showCompleted, collectionFilter } = controls;
  const collectionUnavailable = Boolean(
    collectionFilter && collections && !collections.some(({ id }) => id === collectionFilter),
  );
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmation>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const deleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const [collectionMove, setCollectionMove] = useState<{
    taskId: string;
    sourceCollectionId: string;
    expectedRevision: number;
    trigger: HTMLButtonElement;
  } | null>(null);
  const moveToCollection = actions?.moveTaskToCollection;
  const toast = useToast();

  useLayoutEffect(() => {
    if (editorRevoked && editingTask) closeEditor();
    if (!collections) return;
    const lost = (collectionId?: string) =>
      collectionId && !collections.some(({ id }) => id === collectionId);
    if (lost(composer.draft.collectionId)) composer.cancel();
    if (lost(collectionMove?.sourceCollectionId)) setCollectionMove(null);
    if (lost(deleteConfirmation?.collection?.id)) {
      setDeleteConfirmation(null);
      setDeleteError(null);
      deleteReturnFocusRef.current = null;
    }
  });

  function closeCollectionMove() {
    const trigger = collectionMove?.trigger;
    setCollectionMove(null);
    window.requestAnimationFrame(() => {
      (trigger?.isConnected && !trigger.disabled ? trigger : headingRef.current)?.focus();
    });
  }

  async function confirmDelete() {
    if (!actions || changesDisabled || !deleteConfirmation || deleting) {
      return;
    }

    const taskId = deleteConfirmation.id;
    setDeleting(true);
    setDeleteError(null);
    try {
      await actions.deleteTask(taskId, deleteConfirmation.revision);
      setDeleteConfirmation(null);
      window.requestAnimationFrame(() => {
        const target = deleteReturnFocusRef.current;
        (target?.isConnected ? target : headingRef.current)?.focus();
      });
    } catch (error) {
      setDeleteError(taskActionError(error, "delete"));
    } finally {
      setDeleting(false);
    }
  }

  const sections: TaskState[] =
    view === "Archive" ? ["Archived"] : showCompleted ? ["Active", "Completed"] : ["Active"];
  const moveTask = collectionMove
    ? sections
        .flatMap((state) => lists[state]?.tasks ?? [])
        .find(({ id }) => id === collectionMove.taskId)
    : undefined;
  const moveSourceIsCurrent = moveTask?.collection?.id === collectionMove?.sourceCollectionId;
  const moveBlockedReason = !moveTask
    ? "This Task is no longer in this view. Close this dialog to review your Tasks."
    : !moveSourceIsCurrent || moveTask.revision !== collectionMove?.expectedRevision
      ? "Task changed. Close this dialog and review the current Task before moving it."
      : undefined;

  return (
    <>
      <TaskPageHeader title={view} headingRef={headingRef} />
      {actionNotice ? (
        <p className="my-4 text-danger" role="alert">
          {actionNotice}
        </p>
      ) : null}
      {connectionMessage ? (
        <p className="my-4 text-ink-muted" role="status">
          {connectionMessage}
        </p>
      ) : null}
      {editingTask && actions ? (
        <TaskEditor
          key={editingTask.id}
          task={editingTask}
          current={
            onEditTaskChange
              ? editedTask
              : (Object.values(lists)
                  .flatMap((list) => list?.tasks ?? [])
                  .find((task) => task.id === editingTask.id) ?? editingTask)
          }
          message={connectionMessage}
          disabled={changesDisabled}
          onUpdate={actions.updateTask}
          onClose={closeEditor}
        />
      ) : null}
      {composer.open && actions ? (
        <TaskComposerDialog
          collections={collections}
          message={connectionMessage}
          disabled={changesDisabled}
          draft={composer.draft}
          onAdd={async (input) => {
            await actions.addTask(input);
            const destination = collections?.find(({ id }) => id === input.collectionId);
            if (destination && collections) {
              const label = collectionLabel(destination, collections);
              const outsideFilter =
                collectionFilter && destination.id !== collectionFilter
                  ? " It’s outside the current Collection Filter."
                  : "";
              toast.notify({
                kind: "success",
                message: `Created Task in ${label}.${outsideFilter}`,
              });
            }
          }}
          onCancel={composer.cancel}
          onChange={composer.updateDraft}
          onClose={composer.requestClose}
          onCreated={composer.created}
        />
      ) : null}
      <fieldset disabled={displayControlsDisabled} className="min-w-0">
        <TaskSurfaceControls
          controls={controls}
          collections={collections}
          collectionUnavailable={collectionUnavailable}
          addDisabled={isLoading || !actions || changesDisabled}
          onAdd={composer.openNew}
        />
      </fieldset>
      {collectionUnavailable ? (
        <p id="collection-filter-status" className="mb-4 text-ink-muted" role="status">
          This Collection is no longer available. Choose another Collection or All Collections.
        </p>
      ) : null}
      {error ? <TaskReadError message={error} pending={isLoading} onRetry={onRetry} /> : null}
      {sections.map((state) => {
        const list = lists[state];
        if (!list) return null;
        return (
          <TaskList
            {...list}
            emptyText={
              state === "Archived" && collectionFilter
                ? "No archived tasks in this Collection."
                : emptyListText[state]
            }
            key={state}
            title={state}
            today={today}
            actions={
              actions && {
                disabled: changesDisabled,
                onEdit: (task) => {
                  setEditingTask(task);
                  onEditTaskChange?.({ id: task.id, collectionId: task.collection?.id });
                },
                onDelete: (task) => {
                  const row = document.activeElement?.closest("article");
                  const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
                  deleteReturnFocusRef.current =
                    neighbor?.querySelector("button:not(:disabled)") ?? null;
                  setDeleteError(null);
                  setDeleteConfirmation(task);
                },
                onMove: actions.moveTask,
                onMoveToCollection:
                  moveToCollection && collections && collections.length > 1
                    ? (task, trigger) => {
                        if (!task.collection || task.revision === undefined) return;
                        setCollectionMove({
                          taskId: task.id,
                          sourceCollectionId: task.collection.id,
                          expectedRevision: task.revision,
                          trigger,
                        });
                      }
                    : undefined,
              }
            }
          />
        );
      })}
      {collectionMove && moveToCollection ? (
        <TaskCollectionMoveDialog
          sourceId={collectionMove.sourceCollectionId}
          taskTitle={moveSourceIsCurrent ? moveTask?.title : undefined}
          collections={collections ?? []}
          blockedReason={moveBlockedReason}
          connectionMessage={changesDisabled ? connectionMessage : undefined}
          onClose={closeCollectionMove}
          onMove={async (destination) => {
            const { taskId, sourceCollectionId, expectedRevision } = collectionMove;
            const name = await moveToCollection({
              taskId,
              sourceCollectionId,
              expectedRevision,
              destinationCollectionId: destination.id,
            });
            const label = collectionLabel({ ...destination, name }, collections ?? []);
            closeCollectionMove();
            toast.notify({ kind: "success", message: `Moved Task to ${label}.` });
          }}
        />
      ) : null}
      {collections ? <Toast notice={toast.notice} dismiss={toast.dismiss} /> : null}
      <ConfirmationDialog
        statusMessage={connectionMessage}
        confirmDisabled={changesDisabled}
        cancelLabel="Keep Task"
        confirmLabel="Delete Task"
        description="This permanently removes the task from Todo by AI. It cannot be undone."
        errorMessage={deleteError}
        open={Boolean(deleteConfirmation)}
        pending={deleting}
        title={deleteConfirmation ? `Delete "${deleteConfirmation.title}"?` : "Delete Task?"}
        onCancel={() => {
          if (!deleting) setDeleteConfirmation(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

function useLibSqlTaskView(controls: TaskViewControls, initialTasks: TaskViewSnapshot | null) {
  const { addTask, deleteTask, listArchivedTasks, listMainViewTasks, moveTask, today, updateTask } =
    useTaskAppState();
  const { view, filter } = controls;
  const sort = controls.sort === "By Collection" ? defaultTaskSort(view) : controls.sort;
  const [queryState, setQueryState] = useState<{
    archivedTasks: Task[];
    error: { message: string; afterWrite: boolean } | null;
    isLoading: boolean;
    hasLoaded: boolean;
    mainView: MainViewTasks;
  }>({
    archivedTasks: initialTasks?.archivedTasks ?? [],
    error: null,
    isLoading: !initialTasks,
    hasLoaded: Boolean(initialTasks),
    mainView: initialTasks?.mainView ?? { activeTasks: [], completedTasks: [] },
  });
  const requestVersion = useRef(0);
  const queryToday = filter === "All" ? "" : today;
  const queryKey = `${view}:${filter}:${sort}:${queryToday}`;
  const initialQueryKey = useRef(initialTasks ? queryKey : null);

  async function loadCurrentTasks(options?: { cancelled?: () => boolean; afterWrite?: boolean }) {
    const version = ++requestVersion.current;
    setQueryState((current) => ({ ...current, isLoading: true }));
    try {
      const next =
        view === "Tasks"
          ? {
              mainView: await listMainViewTasks({ filter, sort, today: queryToday }),
              archivedTasks: [],
            }
          : {
              archivedTasks: await listArchivedTasks({ sort }),
              mainView: { activeTasks: [], completedTasks: [] },
            };

      if (version === requestVersion.current && !options?.cancelled?.()) {
        setQueryState({
          ...next,
          error: null,
          isLoading: false,
          hasLoaded: true,
        });
      }
    } catch {
      if (version === requestVersion.current && !options?.cancelled?.()) {
        setQueryState((current) => ({
          ...current,
          error: {
            message: options?.afterWrite
              ? "Your change was saved, but Tasks could not be refreshed. Refresh Tasks before making another change."
              : "Could not load Tasks. Check your connection and refresh Tasks to try again.",
            afterWrite: options?.afterWrite ?? false,
          },
          isLoading: false,
        }));
      }
    }
  }

  useEffect(() => {
    if (initialQueryKey.current === queryKey) return;
    initialQueryKey.current = null;
    let cancelled = false;
    void loadCurrentTasks({ cancelled: () => cancelled });
    return () => {
      cancelled = true;
      requestVersion.current += 1;
    };
  }, [filter, listArchivedTasks, listMainViewTasks, sort, queryToday, queryKey, view]);

  const refreshRef = useRef(loadCurrentTasks);
  useLayoutEffect(() => {
    refreshRef.current = loadCurrentTasks;
  });

  async function runCommand(command: () => Promise<void>) {
    await command();
    await refreshRef.current({ afterWrite: true });
  }

  const { isLoading, hasLoaded } = queryState;
  return {
    actions: {
      addTask: (input: TaskDraftFields) => runCommand(() => addTask(input)),
      deleteTask: (taskId: string) => runCommand(() => deleteTask(taskId)),
      moveTask: (taskId: string, taskState: TaskState) =>
        runCommand(() => moveTask(taskId, taskState)),
      updateTask: (taskId: string, input: TaskDraftFields) =>
        runCommand(() => updateTask(taskId, input)),
    },
    isLoading,
    error: queryState.error?.message,
    onRetry: () => void loadCurrentTasks({ afterWrite: queryState.error?.afterWrite }),
    lists: {
      Active: { tasks: queryState.mainView.activeTasks, isLoading, hasLoaded },
      Completed: { tasks: queryState.mainView.completedTasks, isLoading, hasLoaded },
      Archived: { tasks: queryState.archivedTasks, isLoading, hasLoaded },
    },
    today,
  };
}

function useTaskComposer() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TaskDraftFields>(emptyDraft);

  function reset() {
    setDraft(emptyDraft);
    setOpen(false);
  }

  return {
    cancel: reset,
    created: reset,
    draft,
    open,
    openNew: () => setOpen(true),
    requestClose: () => setOpen(false),
    updateDraft: setDraft,
  };
}

function TaskReadError({
  message,
  pending = false,
  onRetry,
}: {
  message: string;
  pending?: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="py-4">
      <p className="text-danger" role="alert">
        {message}
      </p>
      <button
        className={cx(buttonClass(), "mt-2")}
        disabled={pending}
        onClick={onRetry}
        type="button"
      >
        Refresh Tasks
      </button>
    </div>
  );
}

function TaskSurfaceControls({
  controls,
  collections,
  collectionUnavailable,
  addDisabled,
  onAdd,
}: {
  controls: TaskViewControls;
  collections?: CollectionChoice[];
  collectionUnavailable: boolean;
  addDisabled: boolean;
  onAdd: () => void;
}) {
  const selects = (
    <>
      {collections ? (
        <CollectionFilterSelect
          collections={collections}
          unavailable={collectionUnavailable}
          value={controls.collectionFilter}
          onChange={controls.setCollectionFilter}
        />
      ) : null}
      <TaskSortSelect
        includeCollectionSort={Boolean(collections)}
        value={controls.sort}
        onChange={controls.setSort}
      />
    </>
  );
  if (controls.view === "Archive") {
    return (
      <section
        className="my-4 mb-7 grid gap-3 sm:flex sm:items-end sm:justify-end"
        aria-label="Archive controls"
      >
        {selects}
      </section>
    );
  }

  return (
    <section className="task-controls" aria-label="Tasks controls">
      <AddTaskButton disabled={addDisabled} onClick={onAdd} />
      <SegmentedControl
        label="Task Filter"
        values={filters}
        value={controls.filter}
        onChange={controls.setFilter}
      />
      {selects}
      <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-ink-muted">
        <input
          checked={controls.showCompleted}
          className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => controls.setShowCompleted(event.target.checked)}
          type="checkbox"
        />
        <span
          className="pointer-events-none inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-control-rule bg-surface text-surface transition-colors duration-150 ease-out peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:shadow-[0_0_0_4px_var(--color-accent-soft)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-hover"
          aria-hidden="true"
        >
          {controls.showCompleted ? <Check size={14} strokeWidth={3} /> : null}
        </span>
        <span>Show completed</span>
      </label>
    </section>
  );
}

function AddTaskButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button className={buttonClass(true)} disabled={disabled} onClick={onClick} type="button">
      <Plus size={16} />
      Add Task
    </button>
  );
}

function TaskComposer({
  collections,
  disabled = false,
  draft,
  saving,
  titleInputRef,
  onAdd,
  onCancel,
  onChange,
  onCreated,
  onSavingChange,
}: {
  collections?: CollectionChoice[];
  draft: TaskDraftFields;
  saving: boolean;
  disabled?: boolean;
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
  onAdd: (input: TaskDraftFields) => Promise<void>;
  onCancel: () => void;
  onChange: (draft: TaskDraftFields) => void;
  onCreated?: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showTitleRequired, setShowTitleRequired] = useState(false);
  const titleErrorId = "task-composer-title-error";
  const titleMissing = !draft.title.trim();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || titleMissing || saving) {
      setShowTitleRequired(titleMissing);
      return;
    }
    onSavingChange(true);
    setSaveError(null);
    try {
      await onAdd(
        collections
          ? {
              ...draft,
              collectionId:
                draft.collectionId ??
                collections.find((collection) => collection.kind === "private")?.id,
            }
          : draft,
      );
      onCreated?.();
    } catch (error) {
      setSaveError(taskActionError(error, "create"));
    } finally {
      onSavingChange(false);
    }
  }

  return (
    <form className="task-form" onSubmit={submit}>
      <fieldset className="task-form min-w-0" disabled={saving || disabled}>
        {collections ? (
          <label className="grid gap-1.5">
            <span className="text-xs font-bold text-ink-muted">Collection (required)</span>
            <select
              className={cx(fieldClass, "task-select")}
              required
              value={
                draft.collectionId ??
                collections.find((collection) => collection.kind === "private")?.id ??
                ""
              }
              onChange={(event) => onChange({ ...draft, collectionId: event.target.value })}
            >
              <option value="" disabled>
                Select a Collection
              </option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collectionLabel(collection, collections)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="text-xs font-bold text-ink-muted">Title (required)</span>
            <input
              aria-describedby={showTitleRequired ? titleErrorId : undefined}
              aria-invalid={showTitleRequired}
              aria-label="Title"
              className={fieldClass}
              ref={titleInputRef}
              required
              onInvalid={() => setShowTitleRequired(true)}
              placeholder="Task Title (required)"
              value={draft.title}
              onBlur={() => setShowTitleRequired(titleMissing)}
              onChange={(event) => {
                setShowTitleRequired(false);
                onChange({ ...draft, title: event.target.value });
              }}
            />
            <span
              className="min-h-5 text-sm font-semibold text-danger"
              id={titleErrorId}
              role={showTitleRequired ? "alert" : undefined}
            >
              {showTitleRequired ? "Title is required." : null}
            </span>
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-bold text-ink-muted">Due Date</span>
            <input
              aria-label="Due Date"
              className={fieldClass}
              type="date"
              value={draft.dueDate}
              onChange={(event) => onChange({ ...draft, dueDate: event.target.value })}
            />
            <span className="min-h-5" aria-hidden="true" />
          </label>
        </div>
        <label className="grid gap-1.5">
          <span className="text-xs font-bold text-ink-muted">Note</span>
          <textarea
            aria-label="Note"
            className={cx(fieldClass, "min-h-32 resize-y py-2")}
            placeholder="Add useful context, constraints, links, reminders, or the next small step for this Task."
            value={draft.note}
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
          />
        </label>
        {saveError ? (
          <p className="text-sm font-semibold text-danger" role="alert">
            {saveError}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button className={buttonClass(false)} onClick={onCancel} type="button">
            <X size={16} />
            Cancel
          </button>
          <button className={buttonClass(true)} disabled={saving} type="submit">
            <Save size={16} />
            {saving ? "Creating…" : "Create"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function TaskComposerDialog({
  collections,
  message,
  disabled = false,
  draft,
  onAdd,
  onCancel,
  onChange,
  onClose,
  onCreated,
}: {
  collections?: CollectionChoice[];
  draft: TaskDraftFields;
  onAdd: (input: TaskDraftFields) => Promise<void>;
  onCancel: () => void;
  onChange: (draft: TaskDraftFields) => void;
  message?: string;
  disabled?: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const keepEditingButtonRef = useRef<HTMLButtonElement>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const hasDraftContent = Boolean(draft.title.trim() || draft.note.trim() || draft.dueDate);

  function requestClose() {
    if (saving) return;
    if (!hasDraftContent) {
      onClose();
      return;
    }

    setConfirmingDiscard(true);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const focusRequest = window.requestAnimationFrame(() => titleInputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(focusRequest);
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (confirmingDiscard) {
      keepEditingButtonRef.current?.focus();
    }
  }, [confirmingDiscard]);

  return (
    <dialog
      aria-labelledby="task-composer-title"
      className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-ink-strong/40 open:grid open:place-items-center"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          requestClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="w-full max-w-xl rounded-lg border border-rule bg-surface p-4 text-ink shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink-strong" id="task-composer-title">
            Add Task
          </h2>
          <button
            aria-label="Close Dialog"
            className={iconButton}
            disabled={saving}
            onClick={requestClose}
            title="Close Dialog"
            type="button"
          >
            <X size={16} />
          </button>
        </div>
        {message ? (
          <p role="status" className="mb-4 text-ink-muted">
            {message}
          </p>
        ) : null}
        <TaskComposer
          collections={collections}
          disabled={disabled}
          draft={draft}
          saving={saving}
          titleInputRef={titleInputRef}
          onAdd={onAdd}
          onCancel={requestClose}
          onChange={onChange}
          onCreated={onCreated}
          onSavingChange={setSaving}
        />
        {confirmingDiscard ? (
          <div
            aria-labelledby="discard-draft-title"
            aria-describedby="discard-draft-description"
            className="mt-4 rounded-md border border-danger-rule bg-danger-soft p-3"
            role="alertdialog"
          >
            <h3 className="font-bold text-ink-strong" id="discard-draft-title">
              Discard unsaved draft?
            </h3>
            <p className="mt-1 text-sm text-ink" id="discard-draft-description">
              The title, note, and due date you entered will be lost.
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                className={buttonClass(false)}
                ref={keepEditingButtonRef}
                type="button"
                onClick={() => {
                  setConfirmingDiscard(false);
                  window.requestAnimationFrame(() => titleInputRef.current?.focus());
                }}
              >
                Keep Editing
              </button>
              <button
                className={buttonClass(true)}
                disabled={saving}
                type="button"
                onClick={onCancel}
              >
                Discard Draft
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

function ConfirmationDialog({
  statusMessage,
  confirmDisabled = false,
  cancelLabel,
  confirmLabel,
  description,
  errorMessage,
  open,
  pending,
  title,
  onCancel,
  onConfirm,
}: {
  cancelLabel: string;
  statusMessage?: string;
  confirmDisabled?: boolean;
  confirmLabel: string;
  description: string;
  errorMessage: string | null;
  open: boolean;
  pending: boolean;
  title: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      window.requestAnimationFrame(() => cancelButtonRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      aria-labelledby="confirmation-dialog-title"
      aria-describedby="confirmation-dialog-description"
      className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-ink-strong/40 open:grid open:place-items-center"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-rule bg-surface p-4 text-ink shadow-xl">
        <h2
          className="break-words text-lg font-bold text-ink-strong"
          id="confirmation-dialog-title"
        >
          {title}
        </h2>
        <p className="mt-2 text-sm leading-6 text-ink" id="confirmation-dialog-description">
          {description}
        </p>
        {statusMessage ? (
          <p className="mt-3 text-sm text-ink-muted" role="status">
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p className="mt-3 text-sm font-semibold text-danger" role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            className={buttonClass(false)}
            disabled={pending}
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            className={buttonClass(true)}
            disabled={pending || confirmDisabled}
            type="button"
            onClick={onConfirm}
          >
            {pending ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function SegmentedControl<T extends string>({
  label,
  values,
  value,
  onChange,
}: {
  label: string;
  values: T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div aria-label={label} className="grid gap-1.5" role="group">
      <span className="text-xs font-bold text-ink-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {values.map((item) => (
          <button
            aria-pressed={item === value}
            className={cx(buttonClass(item === value), "min-w-11")}
            key={item}
            onClick={() => onChange(item)}
            type="button"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

function TaskSortSelect({
  includeCollectionSort,
  value,
  onChange,
}: {
  includeCollectionSort: boolean;
  value: TaskViewSort;
  onChange: (value: TaskViewSort) => void;
}) {
  return (
    <TaskSelect
      label="Task Sort"
      labelClassName="task-list-select"
      displayValue={value}
      value={value}
      onChange={(event) => onChange(event.target.value as TaskViewSort)}
    >
      {sorts.map((item) => (
        <option key={item} value={item}>
          {item}
        </option>
      ))}
      {includeCollectionSort ? <option>By Collection</option> : null}
    </TaskSelect>
  );
}

function CollectionFilterSelect({
  collections,
  unavailable,
  value,
  onChange,
}: {
  collections: CollectionChoice[];
  unavailable: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const selected = collections.find(({ id }) => id === value);
  const displayValue = selected
    ? collectionLabel(selected, collections)
    : unavailable
      ? "Collection unavailable"
      : "All Collections";
  return (
    <TaskSelect
      aria-describedby={unavailable ? "collection-filter-status" : undefined}
      label="Collection Filter"
      labelClassName="task-list-select"
      displayValue={displayValue}
      title={displayValue}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">All Collections</option>
      {unavailable ? (
        <option value={value} disabled>
          Collection unavailable
        </option>
      ) : null}
      {collections.map((collection) => (
        <option key={collection.id} value={collection.id}>
          {collectionLabel(collection, collections)}
        </option>
      ))}
    </TaskSelect>
  );
}

function TaskList({
  actions,
  ...props
}: TaskViewList & {
  title: string;
  today: string;
  emptyText: string;
  actions?: TaskRowActions;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function preserveRowFocus(action: () => Promise<void>) {
    const focused = document.activeElement;
    const rows = Array.from(sectionRef.current?.querySelectorAll("article") ?? []);
    const index = rows.findIndex((row) => row.contains(focused));
    const neighbor = rows[index + 1] ?? rows[index - 1];
    await action();
    window.requestAnimationFrame(() => {
      if (index >= 0 && !focused?.isConnected && document.activeElement === document.body) {
        const target = neighbor?.isConnected
          ? neighbor.querySelector<HTMLButtonElement>("button:not(:disabled)")
          : null;
        (target ?? headingRef.current)?.focus();
      }
    });
  }

  const rowActions: TaskRowActions | undefined = actions && {
    ...actions,
    onMove: (id, state, revision) => preserveRowFocus(() => actions.onMove(id, state, revision)),
  };

  return (
    <section aria-busy={props.isLoading} className="mt-6" ref={sectionRef}>
      <div className="flex items-center justify-between border-b border-rule pb-2">
        <h2 className="focus-ring text-lg font-bold text-ink-strong" ref={headingRef} tabIndex={-1}>
          {props.title}
        </h2>
        <span className="text-ink-muted tabular-nums">
          {props.hasLoaded ? props.tasks.length : "..."}
        </span>
      </div>
      {!props.hasLoaded && props.isLoading ? (
        <TaskListSkeleton />
      ) : props.tasks.length ? (
        <div className="mt-3 grid gap-2">
          {props.tasks.map((task) => (
            <TaskRow key={task.id} task={task} today={props.today} actions={rowActions} />
          ))}
        </div>
      ) : !props.loadMore ? (
        <p className="py-4 text-ink-muted">{props.emptyText}</p>
      ) : null}
      {props.loadMore ? (
        <button
          className={cx(buttonClass(), "mt-4")}
          disabled={props.loadMore.pending || actions?.disabled}
          onClick={props.loadMore.run}
          type="button"
        >
          {props.loadMore.pending ? "Loading Tasks…" : `Load more ${props.title} Tasks`}
        </button>
      ) : null}
    </section>
  );
}

function TaskListSkeleton() {
  return (
    <div className="mt-3 grid gap-2" aria-label="Loading Tasks">
      {[0, 1, 2].map((item) => (
        <article className="task-row task-row--skeleton animate-pulse bg-surface" key={item}>
          <div className="h-11 w-11 shrink-0 rounded-md border border-rule-soft bg-app-canvas" />
          <div className="task-row__content pt-1">
            <div className="h-4 w-2/3 max-w-80 rounded bg-rule-soft" />
            <div className="mt-3 h-3 w-full max-w-xl rounded bg-app-canvas" />
            <div className="mt-2 h-3 w-36 rounded bg-app-canvas" />
          </div>
          <div className="task-row__actions">
            <div className="h-11 w-11 rounded-md border border-rule-soft bg-app-canvas" />
            <div className="h-11 w-11 rounded-md border border-rule-soft bg-app-canvas" />
            <div className="h-11 w-11 rounded-md border border-rule-soft bg-app-canvas" />
          </div>
        </article>
      ))}
    </div>
  );
}

function TaskEditor({
  task,
  current,
  message,
  disabled,
  onUpdate,
  onClose,
}: {
  task: TaskListItem;
  current?: TaskListItem | null;
  message?: string;
  disabled: boolean;
  onUpdate: TaskActions["updateTask"];
  onClose: () => void;
}) {
  const [base, setBase] = useState(task);
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState(task.note ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showTitleRequired, setShowTitleRequired] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const changed = current != null && current.revision !== base.revision;
  const titleErrorId = "task-" + task.id + "-title-error";
  const titleMissing = !title.trim();
  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    dialog?.showModal();
    titleInputRef.current?.focus();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      else document.querySelector<HTMLElement>("h1")?.focus();
    };
  }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || saving || titleMissing || changed || !current) return;
    setSaving(true);
    setActionError(null);
    try {
      await onUpdate(task.id, { title, note, dueDate }, base.revision);
      onClose();
    } catch (error) {
      setActionError(taskActionError(error, "save"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="task-editor-title"
      className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-ink-strong/40 open:grid open:place-items-center"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <article
        className="w-full max-w-xl max-h-full overflow-auto rounded-lg border border-rule bg-surface p-4 text-ink shadow-xl"
        aria-busy={saving}
      >
        <h2 id="task-editor-title" className="mb-4 text-lg font-bold text-ink-strong">
          Edit Task
        </h2>
        {message ? (
          <p role="status" className="mb-4 text-ink-muted">
            {message}
          </p>
        ) : null}
        {current === null ? (
          <p role="alert" className="mb-4 text-danger">
            This Task was deleted in another session. Your draft is preserved below. Copy any text
            you need before closing it.
          </p>
        ) : null}
        {changed && current ? (
          <section aria-label="Current Task" className="mb-4 rounded-md border border-rule p-3">
            <p role="alert">
              This Task changed in another session. Review the current values, then reconcile your
              draft below.
            </p>
            <dl className="my-3 grid gap-2 break-words">
              <div>
                <dt className="font-bold">Title</dt>
                <dd>{current.title}</dd>
              </div>
              <div>
                <dt className="font-bold">Note</dt>
                <dd className="whitespace-pre-wrap">{current.note || "No Note"}</dd>
              </div>
              <div>
                <dt className="font-bold">Due Date</dt>
                <dd>{current.dueDate || "No Due Date"}</dd>
              </div>
              <div>
                <dt className="font-bold">Task State</dt>
                <dd>{current.taskState}</dd>
              </div>
            </dl>
            <button
              className={buttonClass()}
              disabled={disabled || saving}
              type="button"
              onClick={() => {
                setBase(current);
                setActionError(null);
              }}
            >
              Keep draft and use current version
            </button>
          </section>
        ) : null}
        <form className="task-form" onSubmit={save}>
          <fieldset className="task-form min-w-0" disabled={disabled || saving}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5">
                <span className="text-xs font-bold text-ink-muted">Title (required)</span>
                <input
                  aria-describedby={showTitleRequired ? titleErrorId : undefined}
                  aria-invalid={showTitleRequired}
                  aria-label="Title"
                  className={fieldClass}
                  placeholder="Task Title (required)"
                  ref={titleInputRef}
                  required
                  onInvalid={() => setShowTitleRequired(true)}
                  value={title}
                  onBlur={() => setShowTitleRequired(titleMissing)}
                  onChange={(event) => {
                    setShowTitleRequired(false);
                    setTitle(event.target.value);
                  }}
                />
                <span
                  className="min-h-5 text-sm font-semibold text-danger"
                  id={titleErrorId}
                  role={showTitleRequired ? "alert" : undefined}
                >
                  {showTitleRequired ? "Title is required." : null}
                </span>
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs font-bold text-ink-muted">Due Date</span>
                <input
                  className={fieldClass}
                  aria-label="Due Date"
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
                <span className="min-h-5" aria-hidden="true" />
              </label>
            </div>
            <label className="grid gap-1.5">
              <span className="text-xs font-bold text-ink-muted">Note</span>
              <textarea
                className={cx(fieldClass, "min-h-24 resize-y py-2")}
                aria-label="Note"
                placeholder="Add useful context, constraints, links, reminders, or the next small step for this Task."
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            {actionError ? (
              <p className="text-sm font-semibold text-danger" role="alert">
                {actionError}
              </p>
            ) : null}
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className={buttonClass(false)}
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              <X size={16} />
              Cancel
            </button>
            <button
              className={buttonClass(true)}
              disabled={disabled || saving || changed || !current}
              type="submit"
            >
              <Save size={16} />
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </article>
    </dialog>
  );
}

function TaskRow({
  task,
  today,
  actions,
}: {
  task: TaskListItem;
  today: string;
  actions?: TaskRowActions;
}) {
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const pastDue = isPastDue(task, today);
  const dueToday = isDueToday(task, today);
  const disabled = !actions || actions.disabled || saving;
  async function move(state: TaskState) {
    if (disabled) return;
    setSaving(true);
    setActionError(null);
    try {
      await actions!.onMove(task.id, state, task.revision);
    } catch (error) {
      setActionError(
        taskActionError(
          error,
          state === "Active" ? "restore" : state === "Completed" ? "complete" : "archive",
        ),
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <article
      aria-busy={saving}
      className={cx("task-row", pastDue ? "bg-danger-soft" : "bg-surface")}
    >
      <button
        className={cx(
          taskCheckButton,
          task.taskState === "Active"
            ? "border-control-rule bg-surface text-ink-muted hover:border-accent hover:bg-accent-soft"
            : "border-accent bg-accent text-surface hover:bg-accent-hover",
        )}
        aria-label={task.taskState === "Active" ? "Complete Task" : "Restore Task"}
        disabled={disabled}
        onClick={() => void move(task.taskState === "Active" ? "Completed" : "Active")}
      >
        {task.taskState === "Active" ? null : <Check size={22} strokeWidth={2.5} />}
      </button>
      <div className="task-row__content">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 max-w-full text-balance font-semibold text-ink-strong [overflow-wrap:anywhere]">
            {task.title}
          </h3>
          {task.collection ? <CollectionBadge collection={task.collection} /> : null}
          {pastDue ? (
            <span className="rounded-full border border-danger-rule bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">
              Past Due
            </span>
          ) : null}
          {dueToday ? (
            <span className="rounded-full border border-accent bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-hover">
              Due Today
            </span>
          ) : null}
        </div>
        {task.note ? (
          <p className="mt-1 max-w-prose break-words leading-snug text-ink-muted">{task.note}</p>
        ) : null}
        {task.dueDate ? (
          <dl className="mt-2 flex flex-wrap gap-4">
            <div>
              <dt className="text-xs font-bold text-ink-muted">Due Date</dt>
              <dd className="mt-0.5">{task.dueDate}</dd>
            </div>
          </dl>
        ) : null}
        {actionError ? (
          <p className="mt-3 text-sm font-semibold text-danger" role="alert">
            {actionError}
          </p>
        ) : null}
      </div>
      <div className="task-row__actions">
        <button
          aria-label="Edit Task"
          title="Edit Task"
          className={iconButton}
          disabled={disabled}
          onClick={() => actions?.onEdit(task)}
        >
          <Edit3 size={16} />
        </button>
        {actions?.onMoveToCollection && task.collection ? (
          <button
            aria-label="Move to Collection"
            aria-haspopup="dialog"
            title="Move to Collection"
            className={iconButton}
            disabled={disabled}
            type="button"
            onClick={(event) => actions.onMoveToCollection?.(task, event.currentTarget)}
          >
            <ArrowRightLeft aria-hidden="true" size={16} />
          </button>
        ) : null}
        <button
          aria-label={task.taskState === "Archived" ? "Restore Task" : "Archive Task"}
          className={iconButton}
          disabled={disabled}
          onClick={() => void move(task.taskState === "Archived" ? "Active" : "Archived")}
        >
          {task.taskState === "Archived" ? <RotateCcw size={16} /> : <Archive size={16} />}
        </button>
        <button
          aria-label="Delete Task"
          title="Delete Task"
          className={iconButton}
          disabled={disabled}
          onClick={() => actions?.onDelete(task)}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </article>
  );
}

function CollectionBadge({ collection }: { collection: CollectionChoice }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [active, setActive] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!active) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (details.current) details.current.open = false;
      setDismissed(true);
    }
    // Hover can reveal the Owner while keyboard focus is elsewhere.
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [active]);

  function reset() {
    setActive(false);
    setDismissed(false);
  }
  return (
    <details
      ref={details}
      className="collection-badge relative max-w-full text-xs"
      data-owner-dismissed={dismissed ? "" : undefined}
      onPointerEnter={() => setActive(true)}
      onFocus={() => setActive(true)}
      onPointerLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) reset();
      }}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.currentTarget.matches(":hover")
        )
          reset();
      }}
    >
      <summary
        className="focus-ring min-h-11 cursor-pointer list-none content-center rounded-full border border-rule px-2 font-semibold text-ink-muted"
        onClick={() => setDismissed(false)}
      >
        <span className="break-words">{collection.name}</span>
        <span className="sr-only">, show Collection Owner</span>
      </summary>
      <span className="collection-badge__owner absolute left-0 top-full z-10 w-max max-w-64 break-words rounded-md border border-rule bg-surface p-3 text-sm text-ink">
        Owner: {collection.ownerEmail ?? "Email unavailable"}
      </span>
    </details>
  );
}
