import { Link } from "@tanstack/react-router";
import { Archive, Inbox } from "lucide-react";
import type { RefObject } from "react";
import { taskBackend } from "./taskBackend";
import { buttonClass } from "./taskControls";

const linkStyles = {
  activeOptions: { exact: true, includeSearch: false },
  activeProps: { className: buttonClass(true) },
  inactiveProps: { className: buttonClass() },
};

export function TaskPageHeader({
  title,
  headingRef,
}: {
  title: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <p className="mb-1 text-xs font-bold text-ink-muted">Todo by AI</p>
        <h1
          id="task-page-title"
          className="focus-ring text-3xl font-bold leading-tight tracking-normal text-ink-strong"
          ref={headingRef}
          tabIndex={-1}
        >
          {title}
        </h1>
      </div>
      <nav className="flex flex-wrap items-center gap-2" aria-label="Task views">
        {taskBackend === "convex" ? (
          <Link {...linkStyles} to="/collections">
            Manage Collections
          </Link>
        ) : null}
        <Link {...linkStyles} to="/task">
          <Inbox size={16} />
          Tasks
        </Link>
        <Link {...linkStyles} to="/task/archive">
          <Archive size={16} />
          Archive
        </Link>
      </nav>
    </header>
  );
}
