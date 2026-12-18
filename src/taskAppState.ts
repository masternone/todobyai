import type { TaskSort, TaskState } from "./domain/task";

export type TaskDraftFields = {
  title: string;
  note: string;
  dueDate: string;
  collectionId?: string;
};
export type TaskViewName = "Tasks" | "Archive";
export type TaskViewSort = TaskSort | "By Collection";

export function defaultTaskSort(view: TaskViewName): TaskSort {
  return view === "Archive" ? "Recently Modified" : "Newest";
}

export type TaskActions = {
  addTask: (input: TaskDraftFields) => Promise<void>;
  updateTask: (taskId: string, fields: TaskDraftFields, revision?: number) => Promise<void>;
  moveTask: (taskId: string, taskState: TaskState, revision?: number) => Promise<void>;
  moveTaskToCollection?: (input: {
    taskId: string;
    sourceCollectionId: string;
    destinationCollectionId: string;
    expectedRevision: number;
  }) => Promise<string>;
  deleteTask: (taskId: string, revision?: number) => Promise<void>;
};
