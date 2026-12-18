import { test } from "./accounts";
import { expect, type Locator, type Page } from "@playwright/test";

async function createTask(page: Page, title: string, dueDate = "") {
  await page.getByRole("button", { name: "Add Task" }).click();
  const dialog = page.getByRole("dialog", { name: "Add Task" });
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await dialog.getByLabel("Due Date", { exact: true }).fill(dueDate);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
  return page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function contrastRatio(
  element: Locator,
  foreground: "color" | "borderTopColor" | "placeholder",
) {
  return element.evaluate((target, property) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const luminance = (color: string, background?: string) => {
      context.clearRect(0, 0, 1, 1);
      if (background) {
        context.fillStyle = background;
        context.fillRect(0, 0, 1, 1);
      }
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const channels = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
      const linear = channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const style = getComputedStyle(target);
    const color =
      property === "placeholder"
        ? getComputedStyle(target, "::placeholder").color
        : style[property];
    const first = luminance(color, style.backgroundColor);
    const second = luminance(style.backgroundColor);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  }, foreground);
}

test("audit: edit dialog focuses the title and returns focus after cancel and save", async ({
  accounts,
  page,
}) => {
  await accounts.openTasks(page);
  const row = await createTask(page, "Edit with the keyboard");
  const edit = row.getByRole("button", { name: "Edit Task", exact: true });
  await edit.focus();
  await edit.press("Enter");
  const editor = page.locator("article").filter({ has: page.locator("form") });
  const title = editor.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("required", "");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(edit).toBeFocused();
  await edit.press("Enter");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(edit).toBeFocused();
});

test("audit: route snapshots avoid a second task request and stay private", async ({
  accounts,
  page,
  request,
}) => {
  await accounts.openTasks(page);
  const title = `Private snapshot ${Date.now()}`;
  await createTask(page, title);
  const signedOut = await request.get("/task");
  expect(signedOut.headers()["cache-control"]).toContain("no-store");
  expect(await signedOut.text()).not.toContain(title);
  const taskReads: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "GET" && req.url().includes("/_serverFn/")) taskReads.push(req.url());
  });
  const navigation = await page.reload();
  expect(navigation?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  expect(taskReads).toEqual([]);
});

test("audit: removing a focused row chooses a surviving control", async ({ accounts, page }) => {
  await accounts.openTasks(page);
  const remaining = await createTask(page, "Keep this task");
  const completing = await createTask(page, "Complete this task");
  const complete = completing.getByRole("button", { name: "Complete Task", exact: true });
  await complete.focus();
  await complete.press("Enter");
  await expect(remaining.getByRole("button", { name: "Complete Task", exact: true })).toBeFocused();
  await remaining.getByRole("button", { name: "Delete Task", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete Task", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1, exact: true })).toBeFocused();
});

test.describe("local midnight", () => {
  test.use({ timezoneId: "America/Detroit" });
  test("audit: due-today badges and filters follow local midnight", async ({ accounts, page }) => {
    await accounts.openTasks(page);
    const beforeMidnight = new Date("2026-11-25T04:59:59Z");
    await page.clock.install({ time: new Date(beforeMidnight.getTime() - 1000) });
    await page.clock.pauseAt(beforeMidnight);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const today = await createTask(page, "Due before midnight", "2026-11-24");
    const tomorrow = await createTask(page, "Due after midnight", "2026-11-25");
    await expect(today.getByText("Due Today", { exact: true })).toBeVisible();
    await expect(tomorrow.getByText("Due Today", { exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Due Today", exact: true }).click();
    await expect(tomorrow).toBeHidden();
    await page.clock.fastForward(2000);
    await expect(today).toBeHidden();
    await expect(tomorrow.getByText("Due Today", { exact: true })).toBeVisible();
  });
});

test("audit: filters expose their selected state to assistive technology", async ({
  accounts,
  page,
}) => {
  await accounts.openTasks(page);
  const filters = page.getByRole("group", { name: "Task Filter" });
  await expect(filters.getByRole("button", { name: "All", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const name of ["Past Due", "Due Today", "All"]) {
    const selected = filters.getByRole("button", { name, exact: true });
    await selected.focus();
    await selected.press("Space");
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(filters.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(filters.locator('[aria-pressed="false"]')).toHaveCount(2);
  }
});

test("audit: composer restores focus after cancel, Escape, close, discard, and create", async ({
  accounts,
  page,
}) => {
  await accounts.openTasks(page);
  const opener = page.getByRole("button", { name: "Add Task" });
  const dialog = page.getByRole("dialog", { name: "Add Task" });
  for (const action of ["Cancel", "Escape", "Close Dialog"]) {
    await opener.click();
    await expect(dialog.getByRole("textbox", { name: "Title", exact: true })).toBeFocused();
    if (action === "Escape") {
      await page.keyboard.press("Escape");
    } else {
      await dialog.getByRole("button", { name: action, exact: true }).click();
    }
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
  await opener.click();
  const title = dialog.getByRole("textbox", { name: "Title", exact: true });
  const discard = page.getByRole("dialog", { name: "Discard unsaved draft?" });
  const keep = discard.getByRole("button", { name: "Keep Editing" });
  await title.fill("Keep my draft");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(keep).toBeFocused();
  await expect(page.locator("dialog:modal")).toHaveCount(2);
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("dialog:modal form :focus")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(discard).toBeHidden();
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("Keep my draft");
  await page.keyboard.press("Escape");
  await keep.click();
  await expect(title).toBeFocused();
  await page.keyboard.press("Escape");
  await discard.getByRole("button", { name: "Discard Draft" }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await createTask(page, "Focus after creation");
  await expect(opener).toBeFocused();
});

test("audit: long titles reflow in active, completed, archived, and delete views", async ({
  accounts,
  page,
}) => {
  await accounts.openTasks(page);
  const title = "T".repeat(120);
  const row = await createTask(page, title);
  async function expectReflow() {
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(row.getByRole("heading", { name: title })).toBeVisible();
      await expect(row.getByRole("heading", { name: title })).toHaveCSS(
        "text-wrap-style",
        "balance",
      );
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  }
  await expectReflow();
  const largeText = await page.addStyleTag({ content: "html { font-size: 200% }" });
  for (const width of [640, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await largeText.evaluate((style) => {
    style.parentNode?.removeChild(style);
  });
  await row.getByRole("button", { name: "Complete Task", exact: true }).click();
  await page.getByLabel("Show completed").check();
  await expect(row).toBeVisible();
  await expectReflow();
  await row.getByRole("button", { name: "Archive Task", exact: true }).click();
  await page.getByRole("link", { name: "Archive", exact: true }).click();
  await expect(row).toBeVisible();
  await expectReflow();
  await page.setViewportSize({ width: 320, height: 900 });
  await row.getByRole("button", { name: "Delete Task", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /Delete/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Keep Task", exact: true }).click();
});

test("audit: overdue rows use the danger background without recoloring ordinary rows", async ({
  accounts,
  page,
}) => {
  await accounts.openTasks(page);
  const overdue = await createTask(page, "Overdue task", "2000-01-01");
  const ordinary = await createTask(page, "Ordinary task");
  await expect(overdue.getByText("Past Due", { exact: true })).toBeVisible();
  const expectedColors = await page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    probe.style.backgroundColor = "var(--color-danger-soft)";
    const danger = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--color-surface)";
    const surface = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { danger, surface };
  });
  await expect(overdue).toHaveCSS("background-color", expectedColors.danger);
  await expect(ordinary).toHaveCSS("background-color", expectedColors.surface);
});

test("audit: action text and essential control boundaries have sufficient contrast", async ({
  accounts,
  page,
}) => {
  await page.goto("/");
  expect(
    await contrastRatio(page.getByRole("button", { name: "Sign in", exact: true }), "color"),
  ).toBeGreaterThanOrEqual(4.5);
  await accounts.openTasks(page);
  expect(
    await contrastRatio(page.getByRole("button", { name: "Add Task" }), "color"),
  ).toBeGreaterThanOrEqual(4.5);
  const row = await createTask(page, "Control contrast");
  expect(
    await contrastRatio(
      row.getByRole("button", { name: "Complete Task", exact: true }),
      "borderTopColor",
    ),
  ).toBeGreaterThanOrEqual(3);
  const checkbox = page
    .getByText("Show completed", { exact: true })
    .locator("..")
    .locator('[aria-hidden="true"]');
  expect(await contrastRatio(checkbox, "borderTopColor")).toBeGreaterThanOrEqual(3);
  await page.getByRole("button", { name: "Add Task" }).click();
  const title = page
    .getByRole("dialog", { name: "Add Task" })
    .getByRole("textbox", { name: "Title", exact: true });
  expect(await contrastRatio(title, "borderTopColor")).toBeGreaterThanOrEqual(3);
  expect(await contrastRatio(title, "placeholder")).toBeGreaterThanOrEqual(4.5);
  expect(
    await contrastRatio(
      page.getByRole("dialog", { name: "Add Task" }).getByLabel("Note"),
      "placeholder",
    ),
  ).toBeGreaterThanOrEqual(4.5);
});

test("audit: public page declares a description and a working favicon", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Tasks/i);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg");
  const declaredIcon = await request.get("/favicon.svg");
  expect(declaredIcon.ok()).toBeTruthy();
  expect(declaredIcon.headers()["content-type"]).toContain("image/svg+xml");
  expect((await request.get("/favicon.ico")).ok()).toBeTruthy();
});
