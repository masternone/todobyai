import { auth } from "@clerk/tanstack-react-start/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import type { TaskSnapshot } from "../client/convexTaskClient";
import { getConvexTaskUrl } from "../taskBackend";
import { defaultTaskSort, type TaskViewName } from "../taskAppState";

export async function loadTasksForClerkSession(
  view: TaskViewName,
  pageSize: number,
): Promise<TaskSnapshot | null> {
  const { userId, sessionId, getToken } = await auth();
  if (!userId || !sessionId) return null;

  const token = await getToken();
  if (!token) return null;

  // The HTTP client and its Clerk token belong to this request alone.
  const client = new ConvexHttpClient(getConvexTaskUrl(), { auth: token });
  const { page } = await client.query(api.privateTasks.list, {
    state: view === "Archive" ? "Archived" : "Active",
    sort: defaultTaskSort(view),
    paginationOpts: { numItems: pageSize, cursor: null },
  });
  return { userId, sessionId, tasks: page };
}
