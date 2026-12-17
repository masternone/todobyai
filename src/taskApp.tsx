import { AuthActionButton } from "./auth";
import "./styles.css";

export function TaskAppShell({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="mb-4 flex justify-end">
        <AuthActionButton
          className="focus-ring inline-flex min-h-11 items-center justify-center rounded-md border border-control-rule bg-surface px-4 text-sm font-semibold text-ink"
          intent="sign-out"
        >
          Sign out
        </AuthActionButton>
      </div>
      {children}
    </main>
  );
}
