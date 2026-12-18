import { Check, Info, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { iconButton } from "./taskControls";

export type ToastNotice = { message: string; kind: "success" | "info" };

export function useToast() {
  const [notice, notify] = useState<ToastNotice>();
  const dismiss = useCallback(() => notify(undefined), []);
  return { notice, notify, dismiss };
}

export function Toast({ notice, dismiss }: { notice?: ToastNotice; dismiss: () => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!notice || hovered || focused) return;
    const timeout = window.setTimeout(dismiss, 6000);
    return () => window.clearTimeout(timeout);
  }, [notice, hovered, focused, dismiss]);

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end sm:inset-x-6 sm:bottom-6">
      <div
        className={
          notice
            ? "pointer-events-auto flex w-fit max-w-md min-w-0 items-center gap-3 rounded-lg border border-rule bg-surface py-2 ps-4 pe-2 text-ink shadow-md"
            : "sr-only"
        }
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <p role="status" className="flex min-w-0 items-start gap-2 text-sm font-semibold">
          {notice?.kind === "success" ? (
            <Check aria-hidden="true" className="mt-0.5 shrink-0 text-accent-hover" size={16} />
          ) : notice?.kind === "info" ? (
            <Info aria-hidden="true" className="mt-0.5 shrink-0 text-ink-muted" size={16} />
          ) : null}
          <span className="min-w-0 wrap-anywhere">{notice?.message}</span>
        </p>
        {notice ? (
          <button
            aria-label="Dismiss notification"
            className={iconButton + " shrink-0"}
            type="button"
            onFocus={(event) => {
              previousFocus.current =
                event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
              setFocused(true);
            }}
            onBlur={() => setFocused(false)}
            onClick={() => {
              previousFocus.current?.focus();
              setHovered(false);
              setFocused(false);
              dismiss();
            }}
          >
            <X aria-hidden="true" size={16} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
