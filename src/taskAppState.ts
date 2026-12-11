import React from "react";
import type { MainViewTasks, Task, TaskFilter, TaskSort, TaskState } from "./domain/task";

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

export type TaskViewSnapshot = {
  ownerUserId: string;
  mainView: MainViewTasks;
  archivedTasks: Task[];
};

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

export type TaskAppContext = TaskActions & {
  listArchivedTasks: (input: { sort: TaskSort }) => Promise<Task[]>;
  listMainViewTasks: (input: {
    filter: TaskFilter;
    sort: TaskSort;
    today: string;
  }) => Promise<MainViewTasks>;
  today: string;
};

export const TaskAppStateContext = React.createContext<TaskAppContext | null>(null);

export function useTaskAppState(): TaskAppContext {
  const context = React.useContext(TaskAppStateContext);
  if (!context) {
    throw new Error("Task app state is only available inside LibSqlTaskAppState.");
  }
  return context;
}
