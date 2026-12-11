export type TaskState = "Active" | "Completed" | "Archived";
export type TaskFilter = "All" | "Past Due" | "Due Today";
export type TaskSort = "Newest" | "Oldest" | "Recently Modified" | "By Due Date";

export const taskCollectionMoveErrors = {
  sourceUnavailable: "This Task is no longer accessible. Close this dialog to review your Tasks.",
  destinationUnavailable:
    "The destination Collection is no longer available. Choose another Collection.",
  sameCollection: "Choose a different Collection.",
};

export type User = {
  id: string;
};

export type Task = {
  id: string;
  ownerUserId: string;
  title: string;
  note: string | null;
  dueDate: string | null;
  createdDate: string;
  modifiedDate: string;
  taskState: TaskState;
};

export type EditableTaskFields = {
  title?: string;
  note?: string | null;
  dueDate?: string | null;
};

export type MainViewTasks = {
  activeTasks: Task[];
  completedTasks: Task[];
};

const allowedTransitions: Record<TaskState, TaskState[]> = {
  Active: ["Completed", "Archived"],
  Completed: ["Active", "Archived"],
  Archived: ["Active"],
};

export function createTask(input: {
  id: string;
  ownerUserId: string;
  title: string;
  note?: string | null;
  dueDate?: string | null;
  now: string;
}): Task {
  return {
    id: input.id,
    ownerUserId: input.ownerUserId,
    ...normalizeTaskDraft(input),
    createdDate: input.now,
    modifiedDate: input.now,
    taskState: "Active",
  };
}

export function normalizeTaskDraft(input: EditableTaskFields & { title: string }) {
  const title = input.title.trim();
  if (!title) {
    throw new Error("Title is required.");
  }
  return { title, note: normalizeNote(input.note), dueDate: normalizeDueDate(input.dueDate) };
}

export function editTask(task: Task, fields: EditableTaskFields, now: string): Task {
  return { ...task, ...editTaskFields(task, fields), modifiedDate: now };
}

export function editTaskFields(
  task: Pick<Task, "title" | "note" | "dueDate">,
  fields: EditableTaskFields,
) {
  const nextTitle = fields.title === undefined ? task.title : fields.title.trim();
  if (!nextTitle) {
    throw new Error("Title is required.");
  }

  return {
    title: nextTitle,
    note: fields.note === undefined ? task.note : normalizeNote(fields.note),
    dueDate: fields.dueDate === undefined ? task.dueDate : normalizeDueDate(fields.dueDate),
  };
}

export function changeTaskState(task: Task, nextState: TaskState, now: string): Task {
  return canChangeTaskState(task.taskState, nextState)
    ? { ...task, taskState: nextState, modifiedDate: now }
    : task;
}

export function canChangeTaskState(current: TaskState, next: TaskState): boolean {
  if (current === next) return false;
  if (!allowedTransitions[current].includes(next)) {
    throw new Error(`Cannot move Task from ${current} to ${next}.`);
  }
  return true;
}

export function isPastDue(task: Pick<Task, "dueDate">, today: string): boolean {
  return Boolean(task.dueDate && task.dueDate < today);
}

export function isDueToday(task: Pick<Task, "dueDate">, today: string): boolean {
  return task.dueDate === today;
}

export function matchesTaskFilter(
  task: Pick<Task, "dueDate">,
  filter: TaskFilter,
  today: string,
): boolean {
  if (filter === "Past Due") return isPastDue(task, today);
  if (filter === "Due Today") return isDueToday(task, today);
  return true;
}

export function sortActiveTasks(tasks: Task[], sort: TaskSort): Task[] {
  const copy = [...tasks];
  return copy.sort((a, b) => {
    if (sort === "Oldest") return compareAsc(a.createdDate, b.createdDate);
    if (sort === "Recently Modified") return compareDesc(a.modifiedDate, b.modifiedDate);
    if (sort === "By Due Date") return compareByDueDate(a, b);
    return compareDesc(a.createdDate, b.createdDate);
  });
}

export function sortCompletedTasks(tasks: Task[], sort: TaskSort = "Recently Modified"): Task[] {
  if (sort === "Recently Modified") {
    return [...tasks].sort((a, b) => compareDesc(a.modifiedDate, b.modifiedDate));
  }

  return sortActiveTasks(tasks, sort);
}

export function deriveMainViewTasks(
  tasks: Task[],
  input: { filter: TaskFilter; sort: TaskSort; today: string },
): MainViewTasks {
  const visible = tasks
    .filter((task) => task.taskState !== "Archived")
    .filter((task) => matchesTaskFilter(task, input.filter, input.today));
  return {
    activeTasks: sortActiveTasks(
      visible.filter((task) => task.taskState === "Active"),
      input.sort,
    ),
    completedTasks: sortCompletedTasks(visible.filter((task) => task.taskState === "Completed")),
  };
}

export function deriveArchivedViewTasks(
  tasks: Task[],
  sort: TaskSort = "Recently Modified",
): Task[] {
  return sortCompletedTasks(
    tasks.filter((task) => task.taskState === "Archived"),
    sort,
  );
}

function compareAsc(a: string, b: string): number {
  return a.localeCompare(b);
}

function compareDesc(a: string, b: string): number {
  return b.localeCompare(a);
}

function compareByDueDate(a: Task, b: Task): number {
  if (a.dueDate && b.dueDate) return compareAsc(a.dueDate, b.dueDate);
  if (a.dueDate) return -1;
  if (b.dueDate) return 1;
  return compareDesc(a.createdDate, b.createdDate);
}

function normalizeNote(note: string | null | undefined): string | null {
  const value = note?.trim();
  return value ? value : null;
}

function normalizeDueDate(dueDate: string | null | undefined): string | null {
  return dueDate || null;
}
