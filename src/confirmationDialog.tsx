import { useLayoutEffect, useId, useRef } from "react";
import { buttonClass } from "./taskControls";

export function ConfirmationDialog({
  statusMessage,
  confirmDisabled = false,
  cancelLabel,
  confirmLabel,
  pendingLabel = "Deleting…",
  description,
  errorMessage,
  open,
  pending,
  title,
  onCancel,
  onConfirm,
}: {
  cancelLabel: string;
  statusMessage?: string;
  confirmDisabled?: boolean;
  confirmLabel: string;
  pendingLabel?: string;
  description: string;
  errorMessage: string | null;
  open: boolean;
  pending: boolean;
  title: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      window.requestAnimationFrame(() => cancelButtonRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-ink-strong/40 open:grid open:place-items-center"
      ref={dialogRef}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-rule bg-surface p-4 text-ink shadow-xl">
        <h2 className="wrap-anywhere text-lg font-bold text-ink-strong" id={titleId}>
          {title}
        </h2>
        <p className="mt-2 wrap-anywhere text-sm leading-6 text-ink" id={descriptionId}>
          {description}
        </p>
        {statusMessage ? (
          <p className="mt-3 text-sm text-ink-muted" role="status">
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p className="mt-3 text-sm font-semibold text-danger" role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            className={buttonClass(false)}
            disabled={pending}
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            className={buttonClass(true)}
            disabled={pending || confirmDisabled}
            type="button"
            onClick={onConfirm}
          >
            {pending ? pendingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
