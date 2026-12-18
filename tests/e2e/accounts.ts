import { randomUUID } from "node:crypto";
import { clerkClient } from "@clerk/tanstack-react-start/server";
import { expect, test as base, type Page } from "@playwright/test";
import { loadEnv } from "vite";
export type ClerkBrowser = {
  loaded?: boolean;
  session: { getToken(): Promise<string | null> };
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

function makeAccounts() {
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
  async function createUser() {
    const user = await clerk.users.createUser({
      emailAddress: [`todo-e2e-${randomUUID()}@example.com`],
      skipPasswordRequirement: true,
    });
    users.push(user.id);
    return user.id;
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

  async function openTasks(page: Page) {
    await page.goto("/task");
    await signIn(page, await createUser());
  }
  return {
    backendUrl,
    clerk,
    createUser,
    signIn,
    openTasks,
    cleanup: () => Promise.all(users.map((id) => clerk.users.deleteUser(id))),
  };
}
export const test = base.extend<{ accounts: ReturnType<typeof makeAccounts> }>({
  accounts: async ({ baseURL }, use) => {
    if (!baseURL?.startsWith("http://127.0.0.1:")) throw new Error("Use the local web server.");
    const accounts = makeAccounts();
    try {
      await use(accounts);
    } finally {
      await accounts.cleanup();
    }
  },
});
