import { defineConfig, devices } from "@playwright/test";

const testConvex = process.env.TODO_BY_AI_E2E_TASK_BACKEND === "convex";
const convexSpec = "**/convex-private-task-flows.spec.ts";
const taskBackend = testConvex ? "convex" : "libsql";
const port = testConvex ? 4273 : 4173;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: testConvex ? convexSpec : undefined,
  testIgnore: testConvex ? undefined : convexSpec,
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: testConvex ? "off" : "on-first-retry",
  },
  webServer: {
    command: `TODO_BY_AI_DB_URL=file:todo-by-ai-e2e.db VITE_TODO_BY_AI_AUTH_MODE=test VITE_TODO_BY_AI_TASK_BACKEND=${taskBackend} npm run dev -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && !testConvex,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
