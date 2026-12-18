import { randomUUID } from "node:crypto";

import { ConvexClient, ConvexHttpClient } from "convex/browser";
import { expect, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test";
import { test, type ClerkBrowser } from "./accounts";
import { api } from "../../convex/_generated/api";

test("runs Private and shared Task workflows across Clerk users and sessions", async ({
  accounts,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { backendUrl, clerk, createUser, signIn } = accounts;
  const contexts: BrowserContext[] = [];

  let holdResponses = false;
  const heldResponses: Array<{ socket: WebSocketRoute; message: string | Buffer }> = [];
  async function openTasks(interceptSocket = false) {
    const context = await browser.newContext({ baseURL, hasTouch: true });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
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

  async function createTask(
    page: Page,
    title: string,
    note = "",
    dueDate = "",
    collection?: string,
  ) {
    await page.getByRole("button", { name: "Add Task" }).click();
    const composer = page.getByRole("dialog", { name: "Add Task" });
    if (collection)
      await composer.getByLabel("Collection (required)").selectOption({ label: collection });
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
    await bobPage.goto("/collections");
    await expect(bobPage.getByRole("heading", { name: "Sign in to Todo by AI" })).toBeVisible();
    await expect(bobPage.getByRole("heading", { name: "Manage Collections" })).toHaveCount(0);
    await bobPage.goto("/task");
    await Promise.all([
      signIn(alicePage, alice),
      signIn(otherSession, alice),
      signIn(bobPage, bob),
    ]);

    // Collection management is directly before Tasks in keyboard and visual order.
    const manage = alicePage.getByRole("link", { name: "Manage Collections", exact: true });
    const tasksLink = alicePage.getByRole("link", { name: "Tasks", exact: true });
    await manage.focus();
    await alicePage.keyboard.press("Tab");
    await expect(tasksLink).toBeFocused();
    await manage.press("Enter");
    await expect(alicePage).toHaveURL(/\/collections$/);
    await expect(
      alicePage.getByRole("heading", { name: "Manage Collections", level: 1 }),
    ).toBeFocused();
    await expect(alicePage.locator('nav a[aria-current="page"]')).toHaveText("Manage Collections");
    await expect(alicePage.getByRole("button", { name: "Add Task" })).toHaveCount(0);
    await alicePage.goBack();
    await expect(alicePage).toHaveURL(/\/task$/);
    await expect(tasksLink).toHaveAttribute("aria-current", "page");
    await alicePage.goForward();
    await expect(alicePage).toHaveURL(/\/collections$/);
    await alicePage.reload();
    await expect(alicePage).toHaveTitle("Manage Collections | Todo by AI");
    const management = alicePage.getByRole("region", { name: "Manage Collections" });
    const collectionControls = management.getByRole("form", { name: "Collection controls" });
    const collectionRows = management.getByRole("list", { name: "Collections", exact: true });
    const privateRow = collectionRows.getByRole("listitem").filter({ hasText: "Only you" });
    await expect(privateRow.getByRole("heading", { name: "Private", exact: true })).toBeVisible();
    await expect(privateRow.getByRole("button")).toHaveCount(0);
    await collectionControls
      .getByRole("textbox", { name: "Collection name (required)" })
      .fill("Groceries");
    await collectionControls.getByRole("button", { name: "Create Collection" }).click();
    const createdToast = management.getByRole("status").filter({ hasText: 'Created "Groceries".' });
    await expect(createdToast).toBeVisible();
    await expect(collectionControls.getByText('Created "Groceries".')).toHaveCount(0);
    await management.getByRole("button", { name: "Dismiss notification" }).press("Enter");
    await expect(createdToast).toHaveCount(0);
    await expect(collectionRows.getByRole("listitem")).toHaveCount(2);
    await expect(
      collectionRows.getByRole("heading", { name: "Groceries", exact: true }),
    ).toBeVisible();
    await collectionControls
      .getByRole("textbox", { name: "Collection name (required)" })
      .fill("Groceries");
    await collectionControls.getByRole("button", { name: "Create Collection" }).click();
    await expect(management.getByRole("alert")).toHaveText(
      "You already own a Collection with this name.",
    );
    await tasksLink.click();
    await alicePage.getByRole("button", { name: "Add Task" }).click();
    const collectionComposer = alicePage.getByRole("dialog", { name: "Add Task" });
    const destination = collectionComposer.getByRole("combobox", { name: "Collection (required)" });
    await expect(destination.locator("option:checked")).toHaveText("Private");
    await expect(destination).toHaveAttribute("required", "");
    await destination.selectOption({ label: "Groceries" });
    await alicePage.keyboard.press("Escape");
    await alicePage.getByRole("button", { name: "Add Task" }).click();
    await expect(destination.locator("option:checked")).toHaveText("Private");
    await destination.selectOption({ label: "Groceries" });
    await destination.focus();
    await alicePage.keyboard.press("Tab");
    await expect(collectionComposer.getByRole("textbox", { name: "Title" })).toBeFocused();
    const groceriesTask = "Buy a dozen apples and two bags of potatoes for the weekend";
    await collectionComposer.getByRole("textbox", { name: "Title" }).fill(groceriesTask);
    await alicePage.screenshot({ path: "/tmp/todobyai-collections-qa/composer-desktop.png" });
    await collectionComposer.getByRole("button", { name: "Create", exact: true }).click();
    await expect(collectionComposer).toBeHidden();
    await expect(taskRow(otherSession, groceriesTask)).toBeVisible();
    await expect(taskRow(bobPage, groceriesTask)).toHaveCount(0);
    const badge = taskRow(alicePage, groceriesTask).locator("summary");
    const ownerInfo = taskRow(alicePage, groceriesTask).getByText(/^Owner: todo-e2e-/);
    await badge.hover();
    await expect(ownerInfo).toBeVisible();
    const ownerBox = await ownerInfo.boundingBox();
    if (!ownerBox) throw new Error("Missing Collection Owner details");
    await alicePage.mouse.move(ownerBox.x + ownerBox.width / 2, ownerBox.y + ownerBox.height / 2, {
      steps: 40,
    });
    await expect(ownerInfo).toBeVisible();
    await badge.hover();
    await alicePage.keyboard.press("Escape");
    await expect(ownerInfo).toBeHidden();
    // Dismissal persists until both hover and focus leave the badge.
    await badge.focus();
    await expect(ownerInfo).toBeHidden();
    await alicePage.mouse.move(0, 0);
    await expect(ownerInfo).toBeHidden();
    await manage.focus();
    await badge.focus();
    await expect(ownerInfo).toBeVisible();
    await alicePage.keyboard.press("Escape");
    await expect(ownerInfo).toBeHidden();
    await expect(badge).toBeFocused();
    await alicePage.keyboard.press("Enter");
    await expect(ownerInfo).toBeVisible();
    await alicePage.keyboard.press("Tab");
    await expect(ownerInfo).toBeHidden();
    await expect(
      taskRow(alicePage, groceriesTask).getByRole("button", { name: "Edit Task" }),
    ).toBeFocused();
    // Keep the other session's composer open while renaming to check its live choices.
    await otherSession.getByRole("button", { name: "Add Task" }).click();
    const otherComposer = otherSession.getByRole("dialog", { name: "Add Task" });
    await manage.click();
    await management.getByRole("button", { name: "Rename Groceries", exact: true }).press("Enter");
    await management
      .getByRole("textbox", { name: "New name for Groceries (required)" })
      .fill("Family food");
    await management.getByRole("button", { name: "Save name", exact: true }).click();
    const renamedToast = management
      .getByRole("status")
      .filter({ hasText: 'Renamed to "Family food".' });
    await expect(renamedToast).toBeVisible();
    await expect(
      otherComposer
        .getByRole("combobox", { name: "Collection (required)" })
        .locator("option")
        .filter({ hasText: "Family food" }),
    ).toHaveCount(1);
    await otherComposer.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(taskRow(otherSession, groceriesTask).locator("summary")).toContainText(
      "Family food",
    );
    await management.getByRole("button", { name: "Rename Family food", exact: true }).click();
    await expect(
      management.getByRole("textbox", { name: "New name for Family food (required)" }),
    ).toBeFocused();
    await management.getByRole("button", { name: "Cancel rename", exact: true }).click();
    await expect(
      management.getByRole("button", { name: "Rename Family food", exact: true }),
    ).toBeFocused();
    await expect(renamedToast).toHaveCount(0, { timeout: 8000 });
    await alicePage.screenshot({
      path: "/tmp/todobyai-collections-qa/management-desktop.png",
      fullPage: true,
    });
    await alicePage.setViewportSize({ width: 390, height: 844 });
    await alicePage.screenshot({
      path: "/tmp/todobyai-collections-qa/management-mobile.png",
      fullPage: true,
    });
    expect(await alicePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await tasksLink.click();
    await expect(taskRow(alicePage, groceriesTask).locator("summary")).toContainText("Family food");
    await alicePage.setViewportSize({ width: 320, height: 844 });
    await taskRow(alicePage, groceriesTask).locator("summary").tap();
    await expect(taskRow(alicePage, groceriesTask).getByText(/^Owner: todo-e2e-/)).toBeVisible();
    expect(
      await alicePage.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await alicePage.setViewportSize({ width: 1280, height: 800 });
    await taskRow(alicePage, groceriesTask).getByRole("button", { name: "Archive Task" }).click();
    await alicePage.getByRole("link", { name: "Archive", exact: true }).click();
    await expect(taskRow(alicePage, groceriesTask).locator("summary")).toContainText("Family food");
    await taskRow(alicePage, groceriesTask).getByRole("button", { name: "Delete Task" }).click();
    await deleteDialog(alicePage).getByRole("button", { name: "Delete Task" }).click();
    await expect(taskRow(alicePage, groceriesTask)).toHaveCount(0);
    await alicePage.getByRole("link", { name: "Tasks", exact: true }).click();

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
    const disabledNote = draftDialog.getByRole("textbox", { name: "Note" });
    await expect(disabledNote).toHaveCSS("cursor", "not-allowed");
    await expect(disabledNote).toHaveCSS("opacity", "0.5");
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
    await expect(alicePage.getByRole("status").filter({ hasText: "Disconnected" })).toBeVisible();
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
    await alicePage.context().setOffline(true);
    await expect(
      alicePage.getByRole("status").filter({ hasText: /Disconnected. Showing/ }),
    ).toBeVisible();
    await alicePage.clock.setFixedTime(new Date(Date.now() + 86400000));
    await alicePage.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(taskRow(alicePage, edited).getByText("Due Today")).toBeVisible();
    await alicePage.clock.setFixedTime(new Date());
    await alicePage.evaluate(() => window.dispatchEvent(new Event("focus")));
    await alicePage.context().setOffline(false);
    await expect(alicePage.getByRole("button", { name: "Add Task" })).toBeEnabled();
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
    await taskRow(otherSession, edited).getByRole("button", { name: "Restore Task" }).click();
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

    const aliceEmail = (await clerk.users.getUser(alice)).emailAddresses[0].emailAddress;
    const bobEmail = (await clerk.users.getUser(bob)).emailAddresses[0].emailAddress;
    const sharedTitle = "Plan the weekly groceries";
    await createTask(otherSession, sharedTitle, "", "", "Family food");
    await expect(taskRow(bobPage, sharedTitle)).toHaveCount(0);
    const tokenFor = (page: Page) =>
      page.evaluate(() => (window as { Clerk?: ClerkBrowser }).Clerk!.session.getToken());
    const ownerClient = new ConvexHttpClient(backendUrl.origin, {
      auth: (await tokenFor(otherSession))!,
    });
    const { page: activeTasks } = await ownerClient.query(api.privateTasks.list, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    const sharedTask = activeTasks.find((task) => task.title === sharedTitle)!;
    const bobClient = new ConvexClient(backendUrl.origin, { expectAuth: true });
    try {
      bobClient.setAuth(() => tokenFor(bobPage));
      expect(await bobClient.query(api.collections.list, {})).toEqual([
        expect.objectContaining({ name: "Private" }),
      ]);
      const denial = await new Promise<Error>((resolve, reject) => {
        bobClient.onUpdate(
          api.privateTasks.get,
          { taskId: sharedTask.id },
          () => reject(new Error("An uninvited User received a Task update.")),
          resolve,
        );
      });
      expect(denial.message).toContain("access denied");
    } finally {
      await bobClient.close();
    }

    await otherSession.getByRole("link", { name: "Manage Collections" }).click();
    const ownerManagement = otherSession.getByRole("region", { name: "Manage Collections" });
    const openMembers = ownerManagement.getByRole("button", { name: "Members of Family food" });
    const membersDialog = otherSession.getByRole("dialog", { name: "Members of Family food" });
    await expect(openMembers).toBeVisible();
    await expect(membersDialog).toHaveCount(0);
    await openMembers.press("Enter");
    await expect(
      membersDialog.getByRole("heading", { name: "Members of Family food" }),
    ).toBeFocused();
    await expect(membersDialog.getByText("No other Members yet.")).toBeVisible();
    const emailInput = membersDialog.getByRole("textbox", { name: "Member email (required)" });
    await emailInput.fill(`unknown-${randomUUID()}@example.com`);
    await emailInput.press("Enter");
    await expect(membersDialog.getByRole("alert")).toContainText("register and verify this email");
    await emailInput.fill(bobEmail.toUpperCase());
    await emailInput.press("Enter");
    const memberAdded = membersDialog.getByRole("status").filter({ hasText: "Member added." });
    await expect(memberAdded).toBeInViewport();
    await expect(membersDialog.locator("form").getByText("Member added.")).toHaveCount(0);
    await expect(membersDialog.getByRole("list", { name: "Additional Members" })).toContainText(
      bobEmail,
    );
    await emailInput.fill(bobEmail);
    await emailInput.press("Enter");
    const alreadyMember = membersDialog
      .getByRole("status")
      .filter({ hasText: "This User is already a Member." });
    await expect(alreadyMember).toBeInViewport();
    await expect(membersDialog.getByText(bobEmail, { exact: true })).toHaveCount(1);
    await otherSession.screenshot({ path: "/tmp/todobyai-collections-qa/members-desktop.png" });
    await otherSession.setViewportSize({ width: 390, height: 844 });
    await expect(alreadyMember).toBeInViewport();
    await otherSession.screenshot({ path: "/tmp/todobyai-collections-qa/members-mobile.png" });
    expect(
      await otherSession.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await membersDialog.getByRole("button", { name: "Dismiss notification" }).click();
    await expect(alreadyMember).toHaveCount(0);
    await expect(membersDialog).toBeVisible();
    await otherSession.keyboard.press("Escape");
    await expect(membersDialog).toHaveCount(0);
    await expect(openMembers).toBeFocused();
    await expect(ownerManagement.getByText(bobEmail, { exact: true })).toHaveCount(0);

    await expect(taskRow(bobPage, sharedTitle)).toBeVisible();
    await expect(taskRow(alicePage, sharedTitle)).toBeVisible();
    await taskRow(bobPage, sharedTitle).locator("summary").hover();
    await expect(taskRow(bobPage, sharedTitle).getByText(`Owner: ${aliceEmail}`)).toBeVisible();
    await bobPage.getByRole("link", { name: "Manage Collections" }).click();
    const memberManagement = bobPage.getByRole("region", { name: "Manage Collections" });
    await expect(memberManagement.getByRole("heading", { name: "Family food" })).toBeVisible();
    const bobOpener = memberManagement.getByRole("button", { name: "Members of Family food" });
    await bobOpener.click();
    const readOnlyMembers = bobPage.getByRole("dialog", { name: "Members of Family food" });
    await expect(readOnlyMembers.getByText(bobEmail, { exact: true })).toBeVisible();
    await expect(readOnlyMembers.getByRole("button", { name: "Add Member" })).toHaveCount(0);
    await readOnlyMembers.getByRole("button", { name: "Leave Collection" }).click();
    await bobPage
      .getByRole("dialog", { name: 'Leave "Family food"?' })
      .getByRole("button", { name: "Cancel" })
      .click();
    await readOnlyMembers.getByRole("button", { name: "Close Members" }).click();
    await expect(readOnlyMembers).toHaveCount(0);
    await expect(bobOpener).toBeFocused();
    await expect(memberManagement.getByRole("button", { name: "Rename Family food" })).toHaveCount(
      0,
    );
    await memberManagement
      .getByRole("textbox", { name: "Collection name (required)" })
      .fill("Family food");
    await memberManagement.getByRole("button", { name: "Create Collection" }).click();
    await expect(
      memberManagement.getByRole("heading", { name: "Family food", exact: true }),
    ).toHaveCount(2);
    await bobPage.getByRole("link", { name: "Tasks", exact: true }).click();
    await otherSession.getByRole("link", { name: "Tasks", exact: true }).click();
    await createTask(bobPage, "Buy pears together", "", "", `Family food (${aliceEmail})`);
    await expect(taskRow(otherSession, "Buy pears together")).toBeVisible();

    const collectionFilter = bobPage.getByRole("combobox", { name: "Collection Filter" });
    const taskSort = bobPage.getByRole("combobox", { name: "Task Sort" });
    await expect(collectionFilter.locator("option:checked")).toHaveText("All Collections");
    await expect(collectionFilter).toHaveCSS("appearance", "base-select");
    const ownerChoice = collectionFilter.locator("option").filter({
      hasText: `Family food (${aliceEmail})`,
    });
    const memberChoice = collectionFilter.locator("option").filter({
      hasText: `Family food (${bobEmail})`,
    });
    await expect(ownerChoice).toHaveCount(1);
    await expect(memberChoice).toHaveCount(1);
    const ownerCollectionId = (await ownerChoice.getAttribute("value"))!;
    const memberCollectionId = (await memberChoice.getAttribute("value"))!;
    expect(ownerCollectionId).not.toBe(memberCollectionId);
    await collectionFilter.focus();
    await bobPage.keyboard.press("Space");
    await expect
      .poll(() => collectionFilter.evaluate((select) => select.matches(":open")))
      .toBe(true);
    await bobPage.keyboard.press("ArrowDown");
    await bobPage.keyboard.press("Enter");
    await expect(collectionFilter).not.toHaveValue("");
    await expect(collectionFilter).toBeFocused();
    await bobPage.keyboard.press("Tab");
    await expect(taskSort).toBeFocused();
    await collectionFilter.selectOption(ownerCollectionId);
    await taskSort.selectOption("By Collection");
    await expect(taskRow(bobPage, sharedTitle)).toBeVisible();
    await bobPage.context().setOffline(true);
    await expect(
      bobPage.getByRole("status").filter({ hasText: /Disconnected. Showing/ }),
    ).toBeVisible();
    await expect(taskRow(bobPage, sharedTitle)).toBeVisible();
    await bobPage.context().setOffline(false);
    await expect(bobPage.getByRole("button", { name: "Add Task" })).toBeEnabled();
    await expect(collectionFilter).toHaveValue(ownerCollectionId);
    await expect(taskRow(bobPage, sharedTitle)).toBeVisible();
    await expect(otherSession.getByLabel("Collection Filter")).toHaveValue("");
    await expect(otherSession.getByLabel("Task Sort")).toHaveValue("Newest");
    for (const width of [390, 768, 1280]) {
      await bobPage.setViewportSize({ width, height: 844 });
      expect(await bobPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      expect((await collectionFilter.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await bobPage.getByRole("button", { name: "Due Today", exact: true }).click();
    await expect(bobPage.getByText("No active tasks match this filter.")).toBeVisible();
    await createTask(bobPage, "Pantry check", "", today, `Family food (${aliceEmail})`);
    await expect(taskRow(bobPage, "Pantry check")).toBeVisible();
    await expect(taskRow(bobPage, sharedTitle)).toHaveCount(0);
    await bobPage.getByLabel("Show completed").check();
    await taskRow(bobPage, "Pantry check").getByRole("button", { name: "Complete Task" }).click();
    const bobCompleted = bobPage.locator("section").filter({
      has: bobPage.getByRole("heading", { name: "Completed", exact: true }),
    });
    await expect(bobCompleted.getByRole("heading", { name: "Pantry check" })).toBeVisible();
    await collectionFilter.selectOption(memberCollectionId);
    await expect(bobCompleted.getByText("No completed tasks match this filter.")).toBeVisible();
    await collectionFilter.selectOption(ownerCollectionId);

    await bobPage.getByRole("button", { name: "Add Task" }).click();
    const filteredComposer = bobPage.getByRole("dialog", { name: "Add Task" });
    await expect(
      filteredComposer.getByLabel("Collection (required)").locator("option:checked"),
    ).toHaveText("Private");
    await filteredComposer.getByRole("textbox", { name: "Title" }).fill("Private shopping note");
    await filteredComposer.getByRole("button", { name: "Create", exact: true }).click();
    await expect(filteredComposer).toBeHidden();
    await expect(
      bobPage.getByRole("status").filter({ hasText: "Created Task in Private." }),
    ).toContainText("It’s outside the current Collection Filter.");
    await expect(collectionFilter).toHaveValue(ownerCollectionId);
    await expect(taskRow(bobPage, "Private shopping note")).toHaveCount(0);

    await otherSession.getByRole("link", { name: "Manage Collections" }).click();
    for (const [oldName, newName] of [
      ["Family food", "Weekly food"],
      ["Weekly food", "Family food"],
    ]) {
      await otherSession.getByRole("button", { name: `Rename ${oldName}`, exact: true }).click();
      await otherSession
        .getByRole("textbox", { name: `New name for ${oldName} (required)` })
        .fill(newName);
      await otherSession.getByRole("button", { name: "Save name", exact: true }).click();
      await expect(collectionFilter.locator("option:checked")).toContainText(newName);
      await expect(collectionFilter).toHaveValue(ownerCollectionId);
      await expect(bobCompleted.getByRole("heading", { name: "Pantry check" })).toBeVisible();
    }
    await otherSession.getByRole("link", { name: "Tasks", exact: true }).click();
    await collectionFilter.selectOption("");
    await bobPage.getByRole("button", { name: "All", exact: true }).click();
    await expect(taskRow(bobPage, "Private shopping note")).toBeVisible();
    await bobPage.getByLabel("Show completed").uncheck();
    await taskSort.selectOption("Newest");

    const moveTitle = "Pick up oranges";
    await createTask(bobPage, moveTitle, "For the weekend");
    const moveRow = taskRow(bobPage, moveTitle);
    const moveTrigger = moveRow.getByRole("button", { name: "Move to Collection" });
    const moveDialog = bobPage.getByRole("dialog", { name: "Move Task" });
    const moveDestination = moveDialog.getByRole("combobox", { name: "Destination Collection" });
    const confirmMove = moveDialog.getByRole("button", { name: "Move Task", exact: true });
    await bobPage.setViewportSize({ width: 390, height: 844 });
    await expect(bobPage.getByLabel("Task Sort")).toHaveCSS("appearance", "base-select");
    await moveTrigger.press("Enter");
    await expect(moveDialog.getByRole("heading", { name: "Move Task" })).toBeFocused();
    await bobPage.keyboard.press("Tab");
    await expect(moveDestination).toBeFocused();
    await expect(moveDestination).toHaveCSS("appearance", "base-select");
    await expect(moveDestination.locator("option")).toHaveCount(3);
    await expect(moveDestination.locator("option:checked")).toHaveText("Choose a Collection");
    for (const ownerEmail of [aliceEmail, bobEmail]) {
      await expect(
        moveDestination.locator("option").filter({ hasText: `Family food (${ownerEmail})` }),
      ).toHaveCount(1);
    }
    await expect(confirmMove).toBeDisabled();
    await bobPage.keyboard.press("Space");
    await expect
      .poll(() => moveDestination.evaluate((select) => select.matches(":open")))
      .toBe(true);
    const visibleDestinations = moveDestination.locator("option:visible");
    await expect(visibleDestinations).toHaveCount(2);
    expect(
      await visibleDestinations.evaluateAll((options) =>
        options.every(
          (option) =>
            option.scrollWidth <= option.clientWidth &&
            option.getBoundingClientRect().right <= innerWidth,
        ),
      ),
    ).toBe(true);
    await bobPage.screenshot({
      path: "/tmp/todobyai-collections-qa/move-picker-mobile.png",
      animations: "disabled",
    });
    await bobPage.keyboard.press("Escape");
    await expect(moveDialog).toBeVisible();
    await expect(moveDestination).toBeFocused();
    await bobPage.keyboard.press("Escape");
    await expect(moveTrigger).toBeFocused();
    await moveTrigger.press("Enter");
    await moveDestination.selectOption({ label: `Family food (${aliceEmail})` });
    await expect(moveDialog.getByText(`Owned by ${aliceEmail}`, { exact: true })).toBeVisible();
    await expect(taskRow(otherSession, moveTitle)).toHaveCount(0);
    await bobPage.screenshot({ path: "/tmp/todobyai-collections-qa/move-mobile.png" });
    expect(await bobPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await confirmMove.press("Enter");
    await expect(moveDialog).toBeHidden();
    await expect(moveTrigger).toBeFocused();
    await expect(
      bobPage.getByRole("status").filter({ hasText: `Moved Task to Family food (${aliceEmail}).` }),
    ).toBeVisible();
    await expect(moveRow.locator("summary")).toContainText("Family food");
    await expect(taskRow(otherSession, moveTitle)).toContainText("For the weekend");

    await bobPage.setViewportSize({ width: 1280, height: 800 });
    await bobPage.getByLabel("Show completed").check();
    await moveRow.getByRole("button", { name: "Complete Task" }).click();
    const completedSection = bobPage
      .locator("section")
      .filter({ has: bobPage.getByRole("heading", { name: "Completed", exact: true }) });
    await expect(completedSection.getByRole("heading", { name: moveTitle })).toBeVisible();
    await expect(taskRow(otherSession, moveTitle)).toHaveCount(0);
    await otherSession.getByLabel("Show completed").check();
    await expect(taskRow(otherSession, moveTitle)).toBeVisible();
    await moveTrigger.click();
    await expect(moveDestination.locator("option").filter({ hasText: aliceEmail })).toHaveCount(0);
    await moveDestination.selectOption({ label: `Family food (${bobEmail})` });
    await taskRow(otherSession, moveTitle).getByRole("button", { name: "Edit Task" }).click();
    const orangesEditor = otherSession.getByRole("dialog", { name: "Edit Task" });
    await orangesEditor.getByRole("textbox", { name: "Note" }).fill("For Sunday");
    await orangesEditor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(moveDialog.getByRole("alert")).toContainText("Task changed.");
    await expect(confirmMove).toBeDisabled();
    await bobPage.keyboard.press("Escape");
    await expect(moveRow).toContainText("For Sunday");
    await moveTrigger.click();
    await moveDestination.selectOption({ label: `Family food (${bobEmail})` });
    await bobPage.screenshot({ path: "/tmp/todobyai-collections-qa/move-desktop.png" });
    await confirmMove.click();
    await expect(moveDialog).toBeHidden();
    await expect(completedSection.getByRole("heading", { name: moveTitle })).toBeVisible();
    await expect(taskRow(otherSession, moveTitle)).toHaveCount(0);
    await expect(bobPage.getByLabel("Show completed")).toBeChecked();

    await taskRow(bobPage, sharedTitle).getByRole("button", { name: "Edit Task" }).click();
    const sharedEditor = bobPage.getByRole("dialog", { name: "Edit Task" });
    await sharedEditor.getByRole("textbox", { name: "Note" }).fill("Check the pantry first");
    await sharedEditor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(taskRow(otherSession, sharedTitle)).toContainText("Check the pantry first");
    await taskRow(bobPage, sharedTitle).getByRole("button", { name: "Archive Task" }).click();
    await otherSession.getByRole("link", { name: "Archive" }).click();
    await bobPage.getByRole("link", { name: "Archive" }).click();
    await expect(taskRow(otherSession, sharedTitle)).toBeVisible();
    await expect(collectionFilter).toHaveValue("");
    await expect(bobPage.getByRole("button", { name: "Due Today", exact: true })).toHaveCount(0);
    await collectionFilter.selectOption(memberCollectionId);
    await expect(bobPage.getByText("No archived tasks in this Collection.")).toBeVisible();
    await collectionFilter.selectOption(ownerCollectionId);
    await taskSort.selectOption("By Collection");
    await taskRow(bobPage, sharedTitle).getByRole("button", { name: "Move to Collection" }).click();
    await taskRow(otherSession, sharedTitle).getByRole("button", { name: "Delete Task" }).click();
    await expect(deleteDialog(otherSession)).toBeVisible();
    await moveDestination.selectOption({ label: "Private" });
    await confirmMove.click();
    await expect(deleteDialog(otherSession)).toHaveCount(0);
    await expect(moveDialog).toBeHidden();
    await expect(collectionFilter).toHaveValue(ownerCollectionId);
    await expect(taskRow(bobPage, sharedTitle)).toHaveCount(0);
    await collectionFilter.selectOption({ label: "Private" });
    await expect(taskRow(bobPage, sharedTitle).locator("summary")).toContainText("Private");
    await expect(taskRow(otherSession, sharedTitle)).toHaveCount(0);
    await taskRow(bobPage, sharedTitle).getByRole("button", { name: "Delete Task" }).click();
    await deleteDialog(bobPage).getByRole("button", { name: "Delete Task" }).click();
    await expect(taskRow(bobPage, sharedTitle)).toHaveCount(0);

    await bobPage.getByRole("link", { name: "Tasks", exact: true }).click();
    await expect(bobPage.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
    const secondBobSession = alicePage;
    await taskRow(secondBobSession, "Private shopping note")
      .getByRole("button", { name: "Edit Task" })
      .click();
    const movedEditor = secondBobSession.getByRole("dialog", { name: "Edit Task" });
    await movedEditor.getByRole("textbox", { name: "Note" }).fill("Draft before moving");
    await taskRow(bobPage, "Private shopping note")
      .getByRole("button", { name: "Move to Collection" })
      .click();
    await moveDestination.selectOption({ label: `Family food (${aliceEmail})` });
    await confirmMove.click();
    await expect(movedEditor.getByText(/This Task changed in another session/)).toBeVisible();
    await expect(movedEditor).toContainText(`This Task moved to Family food (${aliceEmail})`);
    await expect(movedEditor).toContainText(
      "All Members of this Collection will see your saved changes.",
    );
    await expect(movedEditor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await movedEditor.getByRole("button", { name: "Keep draft and use current version" }).click();
    await expect(movedEditor).toContainText(
      "All Members of this Collection will see your saved changes.",
    );
    await expect(movedEditor.getByRole("textbox", { name: "Note" })).toHaveValue(
      "Draft before moving",
    );
    await collectionFilter.selectOption(ownerCollectionId);
    await expect(collectionFilter).toHaveValue(ownerCollectionId);
    await taskRow(bobPage, "Buy pears together").getByRole("button", { name: "Edit Task" }).click();
    await sharedEditor.getByRole("textbox", { name: "Note" }).fill("Unsaved shopping draft");
    await otherSession.getByRole("link", { name: "Manage Collections" }).click();
    await openMembers.click();
    const transfer = membersDialog.getByRole("button", { name: "Transfer ownership" });
    await transfer.click();
    const transferDialog = otherSession.getByRole("dialog", {
      name: `Transfer ownership to ${bobEmail}?`,
    });
    await expect(transferDialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await otherSession.keyboard.press("Escape");
    await expect(transfer).toBeFocused();
    await membersDialog.getByRole("button", { name: "Remove Member" }).click();
    const removeDialog = otherSession.getByRole("dialog", { name: `Remove ${bobEmail}?` });
    await expect(removeDialog).toContainText("All Tasks will stay in the Collection.");
    await removeDialog.getByRole("button", { name: "Remove Member" }).click();
    await expect(sharedEditor).toHaveCount(0);
    await expect(movedEditor).toHaveCount(0);
    await secondBobSession.getByLabel("Show completed").check();
    await expect(taskRow(secondBobSession, moveTitle)).toBeVisible();
    expect(
      await bobPage.evaluate(() =>
        Array.from(document.querySelectorAll("textarea"), (field) => field.value),
      ),
    ).not.toContain("Unsaved shopping draft");
    await expect(taskRow(bobPage, "Buy pears together")).toHaveCount(0);
    await expect(bobPage.getByText(/This Collection is no longer available/)).toBeVisible();
    await expect(
      collectionFilter.locator(`option[value="${ownerCollectionId}"]`),
    ).not.toContainText("Family food");
    await expect(membersDialog.getByText("No other Members yet.")).toBeVisible();
    const deleteButton = membersDialog.getByRole("button", { name: "Delete Collection" });
    await deleteButton.click();
    const deletion = otherSession.getByRole("dialog", { name: 'Delete "Family food"?' });
    await expect(deletion).toContainText("all its Tasks (3) for everyone. This cannot be undone.");
    await deletion.getByRole("button", { name: "Cancel" }).click();
    await expect(membersDialog).toBeVisible();
    ownerClient.setAuth((await tokenFor(otherSession))!);
    for (const [state, titles] of [
      ["Active", ["Buy pears together", "Private shopping note"]],
      ["Completed", ["Pantry check"]],
    ] as const) {
      const { page } = await ownerClient.query(api.privateTasks.list, {
        collectionId: sharedTask.collectionId,
        state,
        paginationOpts: { numItems: 20, cursor: null },
      });
      expect(page.map(({ title }) => title).sort()).toEqual(titles);
    }
    await deleteButton.click();
    await deletion.getByRole("button", { name: "Delete Collection" }).click();
    await expect(openMembers).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
