import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  collectionLabel,
  ownerLabelForDuplicateCollection,
  type CollectionChoice,
} from "./collectionChoices";
import { taskCollectionMoveErrors } from "./domain/task";
import { taskActionError } from "./taskActionError";
import { buttonClass } from "./taskControls";
import { TaskSelect } from "./taskSelect";

export function TaskCollectionMoveDialog({
  sourceId,
  taskTitle,
  collections,
  blockedReason,
  connectionMessage,
  onMove,
  onClose,
}: {
  sourceId: string;
  taskTitle?: string;
  collections: CollectionChoice[];
  blockedReason?: string;
  connectionMessage?: string;
  onMove: (destination: CollectionChoice) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [destinationId, setDestinationId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const destinations = collections.filter(({ id }) => id !== sourceId);
  const selected = destinations.find(({ id }) => id === destinationId);
  const selectedOwner = selected && ownerLabelForDuplicateCollection(selected, collections);
  const placeholder = destinations.length
    ? "Choose a Collection"
    : "No other Collections available";
  const source = collections.find(({ id }) => id === sourceId);
  const disabled = pending || Boolean(blockedReason || connectionMessage);
  const problem =
    pending || connectionMessage
      ? undefined
      : (blockedReason ??
        error ??
        (destinationId && !selected ? taskCollectionMoveErrors.destinationUnavailable : undefined));

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    heading.current?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-lg border border-rule bg-surface text-ink shadow-xl backdrop:bg-ink-strong/40"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      ref={dialog}
    >
      <form
        className="grid gap-4 p-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!selected || disabled) return;
          setPending(true);
          setError(undefined);
          try {
            await onMove(selected);
          } catch (error) {
            setError(taskActionError(error, "move"));
            setPending(false);
          }
        }}
      >
        <div>
          <h2
            className="text-lg font-bold text-ink-strong"
            id={titleId}
            ref={heading}
            tabIndex={-1}
          >
            Move Task
          </h2>
          {taskTitle && source ? (
            <p className="mt-1 wrap-anywhere text-sm text-ink-muted">
              {`"${taskTitle}" is in ${collectionLabel(source, collections)}.`}
            </p>
          ) : null}
        </div>
        <div className="grid min-w-0 gap-1.5">
          <TaskSelect
            label="Destination Collection"
            displayValue={selected ? collectionLabel(selected, collections) : placeholder}
            disabled={disabled || !destinations.length}
            required
            value={selected?.id ?? ""}
            onChange={(event) => {
              setDestinationId(event.target.value);
              setError(undefined);
            }}
          >
            <option value="" disabled hidden>
              {placeholder}
            </option>
            {destinations.map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collectionLabel(collection, collections)}
              </option>
            ))}
          </TaskSelect>
          {selectedOwner ? (
            <p className="wrap-anywhere text-sm text-ink-muted">Owned by {selectedOwner}</p>
          ) : null}
        </div>
        {connectionMessage ? (
          <p role="status" className="text-sm text-ink-muted">
            {connectionMessage}
          </p>
        ) : null}
        {problem ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {problem}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button className={buttonClass()} disabled={pending} onClick={onClose} type="button">
            Cancel
          </button>
          <button className={buttonClass(true)} disabled={disabled || !selected} type="submit">
            {pending ? "Moving…" : "Move Task"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
