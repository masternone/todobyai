import { useEffect, useRef, useState } from "react";
import { ConvexError } from "convex/values";
import type { CollectionChoice, CollectionControls } from "./collectionChoices";
import { buttonClass, fieldClass } from "./taskControls";

export function CollectionManagement({
  controls,
  disabled,
}: {
  controls: CollectionControls;
  disabled: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section
      id="collection-management"
      aria-labelledby="collection-management-title"
      className="mb-6 border-y border-rule py-4"
    >
      <h2
        id="collection-management-title"
        className="focus-ring text-lg font-bold text-ink-strong"
        tabIndex={-1}
        ref={heading}
      >
        Manage Collections
      </h2>
      <p className="mt-1 text-ink-muted">
        Create Collections to organize your Tasks. Private is always just for you.
      </p>
      {controls.ownerInfoError ? (
        <p role="alert" className="mt-3 text-danger">
          {controls.ownerInfoError}{" "}
          <button
            className={buttonClass()}
            disabled={disabled}
            onClick={controls.retryOwnerInfo}
            type="button"
          >
            Retry Owner information
          </button>
        </p>
      ) : null}
      <form
        className="my-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (disabled || pending) return;
          setPending(true);
          setError(undefined);
          setNotice(undefined);
          try {
            await controls.create(name);
            setNotice(`Created "${name.trim()}".`);
            setName("");
          } catch (error) {
            setError(collectionError(error));
          } finally {
            setPending(false);
          }
        }}
      >
        <fieldset disabled={disabled || pending} className="flex min-w-0 flex-wrap items-end gap-2">
          <label className="grid w-full max-w-md gap-1.5">
            <span className="text-xs font-bold text-ink-muted">Collection name (required)</span>
            <input
              className={fieldClass}
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button className={buttonClass(true)} type="submit">
            {pending ? "Creating…" : "Create Collection"}
          </button>
        </fieldset>
        {error ? (
          <p className="mt-2 text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2 text-ink-muted" role="status">
            {notice}
          </p>
        ) : null}
      </form>
      <ul className="divide-y divide-rule-soft">
        {controls.choices.map((collection) => (
          <CollectionEntry
            key={collection.id}
            collection={collection}
            disabled={disabled}
            rename={controls.rename}
          />
        ))}
      </ul>
    </section>
  );
}

function CollectionEntry({
  collection,
  disabled,
  rename,
}: {
  collection: CollectionChoice;
  disabled: boolean;
  rename: CollectionControls["rename"];
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(collection.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);
  function close() {
    setEditing(false);
    requestAnimationFrame(() => renameButton.current?.focus());
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="font-semibold text-ink-strong">{collection.name}</h3>
          <p className="text-sm text-ink-muted">
            Owner: {collection.ownerEmail ?? "Email unavailable"}
          </p>
        </div>
        {collection.kind === "private" ? (
          <p className="text-sm text-ink-muted">Protected Private Collection</p>
        ) : collection.isOwner && !editing ? (
          <button
            className={buttonClass()}
            disabled={disabled}
            ref={renameButton}
            onClick={() => {
              setName(collection.name);
              setError(undefined);
              setNotice(undefined);
              setEditing(true);
            }}
            type="button"
            aria-label={`Rename ${collection.name}`}
          >
            Rename
          </button>
        ) : null}
      </div>
      {editing ? (
        <form
          className="mt-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (disabled || pending) return;
            setPending(true);
            setError(undefined);
            try {
              await rename(collection.id, name);
              setNotice(`Renamed to "${name.trim()}".`);
              close();
            } catch (error) {
              setError(collectionError(error));
            } finally {
              setPending(false);
            }
          }}
        >
          <fieldset
            className="flex min-w-0 flex-wrap items-end gap-2"
            disabled={disabled || pending}
          >
            <label className="grid w-full max-w-md gap-1.5">
              <span className="text-xs font-bold text-ink-muted">
                New name for {collection.name} (required)
              </span>
              <input
                className={fieldClass}
                ref={input}
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <button className={buttonClass(true)} type="submit">
              {pending ? "Saving…" : "Save name"}
            </button>
            <button className={buttonClass()} onClick={close} type="button">
              Cancel rename
            </button>
          </fieldset>
        </form>
      ) : null}
      {error ? (
        <p className="mt-2 text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-2 text-ink-muted" role="status">
          {notice}
        </p>
      ) : null}
    </li>
  );
}

function collectionError(error: unknown): string {
  if (error instanceof ConvexError && typeof error.data === "string") return error.data;
  return "Could not confirm the Collection change. Check your connection and current Collections before trying again.";
}
