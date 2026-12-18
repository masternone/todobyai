const configuredBackend = import.meta.env.VITE_TODO_BY_AI_TASK_BACKEND;

if (configuredBackend && configuredBackend !== "libsql" && configuredBackend !== "convex") {
  throw new Error("VITE_TODO_BY_AI_TASK_BACKEND must be libsql or convex.");
}

export const taskBackend = configuredBackend === "convex" ? "convex" : "libsql";

export function getConvexTaskUrl(): string {
  const url = import.meta.env.VITE_CONVEX_URL;
  if (!url) throw new Error("VITE_CONVEX_URL is required for the Convex Task backend.");
  return url;
}
