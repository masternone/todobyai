import { randomUUID } from "node:crypto";
import { clerkClient } from "@clerk/tanstack-react-start/server";
import {
  expect,
  test,
  type BrowserContext,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { loadEnv } from "vite";

type ClerkBrowser = {
  loaded?: boolean;
  client: {
    signIn: {
      create(args: { strategy: "ticket"; ticket: string }): Promise<{
        status: string;
        createdSessionId: string | null;
      }>;
    };
  };
  setActive(args: { session: string }): Promise<void>;
};

test("runs the Private Task workflow across sessions and isolates users and SSR", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const env = loadEnv("development", process.cwd(), [
    "CLERK_SECRET_KEY",
    "VITE_CLERK_PUBLISHABLE_KEY",
    "VITE_CONVEX_URL",
  ]);
  const backendUrl = new URL(env.VITE_CONVEX_URL);
  if (backendUrl.hostname !== "127.0.0.1" && backendUrl.hostname !== "localhost") {
    throw new Error("Use a disposable local Convex deployment for this test.");
  }
  if (
    !env.CLERK_SECRET_KEY?.startsWith("sk_test_") ||
    !env.VITE_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_")
  ) {
    throw new Error("Configure matching Clerk development keys for this test.");
  }
  const clerk = clerkClient({
    secretKey: env.CLERK_SECRET_KEY,
    publishableKey: env.VITE_CLERK_PUBLISHABLE_KEY,
    telemetry: { disabled: true },
  });
  const users: string[] = [];
  const contexts: BrowserContext[] = [];

  async function createUser() {
    const user = await clerk.users.createUser({
      emailAddress: [`todo-e2e-${randomUUID()}@example.com`],
      skipPasswordRequirement: true,
    });
    users.push(user.id);
    return user.id;
  }

  let holdResponses = false;
  const heldResponses: Array<{ socket: WebSocketRoute; message: string | Buffer }> = [];
  async function openTasks(interceptSocket = false) {
    const context = await browser.newContext({ baseURL });
    contexts.push(context);
    const page = await context.newPage();
    if (interceptSocket) {
      await page.routeWebSocket(
        (url) => url.protocol === "ws:" && url.port === "3210",
        (socket) => {
          const server = socket.connectToServer();
          server.onMessage((message) => {
            if (holdResponses) heldResponses.push({ socket, message });
            else socket.send(message);
          });
        },
      );
    }
    await page.goto("/task");
    return page;
  }

  async function signIn(page: Page, userId: string) {
    const { token } = await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 60 });
    await page.waitForFunction(() => Boolean((window as { Clerk?: ClerkBrowser }).Clerk?.loaded));
    await page.evaluate(async (ticket) => {
      const clerk = (window as { Clerk?: ClerkBrowser }).Clerk!;
      const result = await clerk.client.signIn.create({ strategy: "ticket", ticket });
      if (result.status !== "complete" || !result.createdSessionId) {
        throw new Error("Clerk did not create a session for the test user.");
      }
      await clerk.setActive({ session: result.createdSessionId });
    }, token);
    await expect(page.getByRole("button", { name: "Add Task" })).toBeEnabled({ timeout: 15_000 });
  }

  async function createTask(page: Page, title: string, note = "", dueDate = "") {
    await page.getByRole("button", { name: "Add Task" }).click();
    const composer = page.getByRole("dialog", { name: "Add Task" });
    await composer.getByRole("textbox", { name: "Title" }).fill(title);
    if (note) await composer.getByRole("textbox", { name: "Note" }).fill(note);
    if (dueDate) await composer.getByLabel("Due Date").fill(dueDate);
    await composer.getByRole("button", { name: "Create", exact: true }).click();
    await expect(composer).toBeHidden();
  }

  function taskRow(page: Page, title: string) {
    return page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  }

  function deleteDialog(page: Page) {
    return page.getByRole("dialog", { name: /^Delete "/ });
  }

  try {
    const alice = await createUser();
    const bob = await createUser();
    const alicePage = await openTasks(true);
    const otherSession = await openTasks();
    const bobPage = await openTasks();
    await bobPage
      .context()
      .addCookies([{ name: "todo-by-ai-test-user", value: alice, url: baseURL! }]);
    await bobPage.reload();
    await expect(bobPage.getByRole("heading", { name: "Sign in to Todo by AI" })).toBeVisible();
    await Promise.all([
      signIn(alicePage, alice),
      signIn(otherSession, alice),
      signIn(bobPage, bob),
    ]);

    const title = `Buy apples ${randomUUID()}`;
    await createTask(alicePage, title, "Six for the pie", "2026-12-05");

    await expect(alicePage.getByRole("heading", { name: title })).toBeVisible();
    await expect(otherSession.getByRole("heading", { name: title })).toBeVisible();
    await expect(otherSession.getByText("Six for the pie")).toBeVisible();
    await expect(otherSession.getByText("2026-12-05")).toBeVisible();
    await expect(bobPage.getByText("No active tasks match this filter.")).toBeVisible();
    await expect(bobPage.getByRole("heading", { name: title })).toHaveCount(0);

    const [aliceHtml, bobHtml] = await Promise.all([
      alicePage.request.get("/task"),
      bobPage.request.get("/task"),
    ]);
    expect(aliceHtml.ok()).toBe(true);
    expect(aliceHtml.headers()["cache-control"]).toBe("private, no-store");
    expect(await aliceHtml.text()).toContain(`>${title}</h3>`);
    expect(await bobHtml.text()).not.toContain(title);

    const edited = `Edited ${title}`;
    const today = await alicePage.evaluate(() => new Date().toLocaleDateString("en-CA"));
    await taskRow(alicePage, title).getByRole("button", { name: "Edit Task" }).click();
    const editor = alicePage
      .getByRole("article")
      .filter({ has: alicePage.getByRole("button", { name: "Save", exact: true }) });
    await editor.getByRole("textbox", { name: "Title" }).fill(edited);
    await editor.getByRole("textbox", { name: "Note" }).fill("Four for the pie");
    await editor.getByLabel("Due Date").fill(today);
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(taskRow(otherSession, edited).getByText("Four for the pie")).toBeVisible();
    // Opening the editor in a session that already had the row uses the live fields.
    await taskRow(otherSession, edited).getByRole("button", { name: "Edit Task" }).click();
    await expect(otherSession.getByRole("textbox", { name: "Title" })).toHaveValue(edited);
    await otherSession.getByRole("button", { name: "Cancel", exact: true }).click();

    // A draft belongs to the editor, even after the Task leaves its list.
    const conflictTitle = "Conflict " + randomUUID();
    await createTask(alicePage, conflictTitle);
    await taskRow(alicePage, conflictTitle).getByRole("button", { name: "Edit Task" }).click();
    const draftDialog = alicePage.getByRole("dialog", { name: "Edit Task", exact: true });
    await draftDialog.getByRole("textbox", { name: "Title" }).fill("My unsaved title");
    await draftDialog.getByRole("textbox", { name: "Note" }).fill("My unsaved note");
    await draftDialog.getByLabel("Due Date", { exact: true }).fill("2026-12-20");
    await taskRow(otherSession, conflictTitle).getByRole("button", { name: "Edit Task" }).click();
    const remoteEditor = otherSession.getByRole("dialog", { name: "Edit Task", exact: true });
    await remoteEditor.getByRole("textbox", { name: "Note" }).fill("New remote note");
    await remoteEditor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(draftDialog.getByRole("region", { name: "Current Task" })).toContainText(
      "New remote note",
    );
    await expect(draftDialog.getByRole("textbox", { name: "Note" })).toHaveValue("My unsaved note");
    await expect(draftDialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await draftDialog.getByRole("button", { name: "Keep draft and use current version" }).click();
    await draftDialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(draftDialog).toBeHidden();
    await expect(taskRow(otherSession, "My unsaved title")).toContainText("My unsaved note");
    await taskRow(alicePage, "My unsaved title").getByRole("button", { name: "Edit Task" }).click();
    await draftDialog.getByRole("textbox", { name: "Note" }).fill("Draft across Task States");
    await otherSession.getByLabel("Show completed").check();
    await taskRow(otherSession, "My unsaved title")
      .getByRole("button", { name: "Complete Task" })
      .click();
    await expect(draftDialog.getByRole("region", { name: "Current Task" })).toContainText(
      "Completed",
    );
    await taskRow(otherSession, "My unsaved title")
      .getByRole("button", { name: "Archive Task" })
      .click();
    await expect(draftDialog.getByRole("region", { name: "Current Task" })).toContainText(
      "Archived",
    );
    await otherSession.getByRole("link", { name: "Archive", exact: true }).click();
    await taskRow(otherSession, "My unsaved title")
      .getByRole("button", { name: "Restore Task" })
      .first()
      .click();
    await expect(draftDialog.getByRole("region", { name: "Current Task" })).toContainText("Active");
    await otherSession.getByRole("link", { name: "Tasks", exact: true }).click();
    await taskRow(otherSession, "My unsaved title")
      .getByRole("button", { name: "Delete Task" })
      .click();
    await deleteDialog(otherSession).getByRole("button", { name: "Delete Task" }).click();
    await expect(draftDialog.getByRole("alert")).toContainText("was deleted in another session");
    await expect(draftDialog.getByRole("textbox", { name: "Title" })).toHaveValue(
      "My unsaved title",
    );
    await expect(draftDialog.getByRole("textbox", { name: "Note" })).toHaveValue(
      "Draft across Task States",
    );
    await expect(draftDialog.getByLabel("Due Date", { exact: true })).toHaveValue("2026-12-20");
    await expect(draftDialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await draftDialog.getByRole("button", { name: "Cancel", exact: true }).click();

    // Disconnection keeps the list and draft visible but sends no new changes.
    await taskRow(alicePage, edited).getByRole("button", { name: "Edit Task" }).click();
    await draftDialog.getByRole("textbox", { name: "Note" }).fill("Draft kept through reconnect");
    await alicePage.context().setOffline(true);
    await expect(draftDialog.getByRole("status")).toContainText("Disconnected");
    await expect(draftDialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await taskRow(otherSession, edited).getByRole("button", { name: "Edit Task" }).click();
    await remoteEditor.getByRole("textbox", { name: "Note" }).fill("Changed while disconnected");
    await remoteEditor.getByRole("button", { name: "Save", exact: true }).click();
    await alicePage.context().setOffline(false);
    await expect(draftDialog.getByRole("region", { name: "Current Task" })).toContainText(
      "Changed while disconnected",
    );
    await expect(draftDialog.getByRole("textbox", { name: "Note" })).toHaveValue(
      "Draft kept through reconnect",
    );
    await expect(draftDialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await draftDialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await alicePage.context().setOffline(true);
    await expect(alicePage.getByRole("status")).toContainText("Disconnected");
    await expect(taskRow(alicePage, edited)).toBeVisible();
    await expect(alicePage.getByRole("button", { name: "Add Task" })).toBeDisabled();
    await expect(
      taskRow(alicePage, edited).getByRole("button", { name: "Complete Task" }),
    ).toBeDisabled();
    await alicePage.context().setOffline(false);
    await expect(alicePage.getByRole("button", { name: "Add Task" })).toBeEnabled();

    // Interrupt the response after the server commits, before this session knows.
    const unconfirmedTitle = "Awaiting confirmation " + randomUUID();
    await alicePage.getByRole("button", { name: "Add Task" }).click();
    const pendingComposer = alicePage.getByRole("dialog", { name: "Add Task", exact: true });
    await pendingComposer.getByRole("textbox", { name: "Title" }).fill(unconfirmedTitle);
    holdResponses = true;
    await pendingComposer.getByRole("button", { name: "Create", exact: true }).click();
    await expect(taskRow(otherSession, unconfirmedTitle)).toBeVisible();
    await expect(pendingComposer.getByRole("button", { name: "Creating…" })).toBeDisabled();
    await alicePage.context().setOffline(true);
    await expect(pendingComposer.getByRole("status")).toContainText("result is unknown");
    await expect(pendingComposer.getByRole("textbox", { name: "Title" })).toHaveValue(
      unconfirmedTitle,
    );
    holdResponses = false;
    for (const { socket, message } of heldResponses.splice(0)) socket.send(message);
    await alicePage.context().setOffline(false);
    await expect(pendingComposer).toBeHidden();
    await expect(taskRow(alicePage, unconfirmedTitle)).toHaveCount(1);
    await taskRow(otherSession, unconfirmedTitle)
      .getByRole("button", { name: "Delete Task" })
      .click();
    await deleteDialog(otherSession).getByRole("button", { name: "Delete Task" }).click();
    await expect(taskRow(alicePage, unconfirmedTitle)).toHaveCount(0);

    const undated = `Buy flour ${randomUUID()}`;
    await createTask(alicePage, undated);
    const rows = alicePage.getByRole("heading", { level: 3 });
    await expect(rows).toHaveText([undated, edited]);
    await alicePage.getByRole("button", { name: "Due Today", exact: true }).click();
    await expect(rows).toHaveText([edited]);
    await alicePage.getByRole("button", { name: "Past Due", exact: true }).click();
    await expect(alicePage.getByText("No active tasks match this filter.")).toBeVisible();
    await alicePage.getByRole("button", { name: "All", exact: true }).click();
    await alicePage.getByLabel("Task Sort").selectOption("By Due Date");
    await expect(rows).toHaveText([edited, undated]);

    await alicePage.getByLabel("Show completed").check();
    await otherSession.getByLabel("Show completed").check();
    await taskRow(alicePage, edited).getByRole("button", { name: "Complete Task" }).click();
    const completed = otherSession
      .locator("section")
      .filter({ has: otherSession.getByRole("heading", { name: "Completed", exact: true }) });
    await expect(completed.getByRole("heading", { name: edited, exact: true })).toBeVisible();

    await otherSession.getByRole("link", { name: "Archive", exact: true }).click();
    await expect(otherSession.getByText("No archived tasks yet.")).toBeVisible();
    await taskRow(alicePage, edited).getByRole("button", { name: "Archive Task" }).click();
    await expect(taskRow(otherSession, edited)).toBeVisible();
    const [aliceArchive, bobArchive] = await Promise.all([
      otherSession.request.get("/task/archive"),
      bobPage.request.get("/task/archive"),
    ]);
    expect(await aliceArchive.text()).toContain(`>${edited}</h3>`);
    expect(await bobArchive.text()).not.toContain(edited);
    await taskRow(otherSession, edited)
      .getByRole("button", { name: "Restore Task" })
      .first()
      .click();
    await expect(
      taskRow(alicePage, edited).getByRole("button", { name: "Complete Task" }),
    ).toBeVisible();
    await expect(taskRow(otherSession, edited)).toHaveCount(0);

    await taskRow(alicePage, edited).getByRole("button", { name: "Delete Task" }).click();
    await expect(deleteDialog(alicePage)).toBeVisible();
    await deleteDialog(alicePage).getByRole("button", { name: "Keep Task" }).click();
    await expect(taskRow(alicePage, edited)).toBeVisible();

    await otherSession.getByRole("link", { name: "Tasks", exact: true }).click();
    await taskRow(alicePage, edited).getByRole("button", { name: "Delete Task" }).click();
    await taskRow(otherSession, edited).getByRole("button", { name: "Delete Task" }).click();
    await deleteDialog(otherSession).getByRole("button", { name: "Delete Task" }).click();
    await expect(taskRow(alicePage, edited)).toHaveCount(0);
    await deleteDialog(alicePage).getByRole("button", { name: "Delete Task" }).click();
    await expect(deleteDialog(alicePage).getByRole("alert")).toContainText(
      "This Task is no longer available.",
    );
    await deleteDialog(alicePage).getByRole("button", { name: "Keep Task" }).click();

    await taskRow(alicePage, undated).getByRole("button", { name: "Edit Task" }).click();
    await alicePage
      .getByRole("dialog", { name: "Edit Task" })
      .getByRole("textbox", { name: "Note" })
      .fill("Protected unsaved text");
    // Sign-out can also arrive from another tab while an editor is open.
    await alicePage.evaluate(async () => {
      await (window as unknown as { Clerk: { signOut(): Promise<void> } }).Clerk.signOut();
    });
    await expect(alicePage).toHaveURL(/\/$/);
    await expect(taskRow(alicePage, undated)).toHaveCount(0);
    await signIn(alicePage, bob);
    await expect(alicePage.getByText("No active tasks match this filter.")).toBeVisible();
    await expect(taskRow(alicePage, undated)).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await Promise.all(users.map((userId) => clerk.users.deleteUser(userId)));
  }
});
