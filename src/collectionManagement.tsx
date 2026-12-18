import { usePaginatedQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Edit3, Lock, Plus, Users, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { CollectionChoice, CollectionControls } from "./collectionChoices";
import { buttonClass, fieldClass, iconButton } from "./taskControls";
import { Toast, useToast, type ToastNotice } from "./toast";

export function CollectionManagement({
  controls,
  disabled,
}: {
  controls: CollectionControls;
  disabled: boolean;
}) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const toast = useToast();
  return (
    <section aria-labelledby="task-page-title" className="mb-6">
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
        aria-label="Collection controls"
        className="my-4 mb-7"
        onSubmit={async (event) => {
          event.preventDefault();
          if (disabled || pending) return;
          setPending(true);
          setError(undefined);
          try {
            await controls.create(name);
            toast.notify({ kind: "success", message: `Created "${name.trim()}".` });
            setName("");
          } catch (error) {
            setError(collectionError(error));
          } finally {
            setPending(false);
          }
        }}
      >
        <fieldset disabled={disabled || pending} className="flex min-w-0 flex-wrap items-end gap-3">
          <label className="grid w-full min-w-0 max-w-md gap-1.5 sm:flex-1">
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
            <Plus aria-hidden="true" size={16} />
            {pending ? "Creating…" : "Create Collection"}
          </button>
        </fieldset>
        {error ? (
          <p className="mt-2 text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </form>
      <ul aria-label="Collections" className="grid gap-2">
        {controls.choices.map((collection) => (
          <CollectionEntry
            key={`${collection.id}:${collection.isOwner}`}
            collection={collection}
            disabled={disabled}
            controls={controls}
            notify={toast.notify}
          />
        ))}
      </ul>
      <Toast notice={toast.notice} dismiss={toast.dismiss} />
    </section>
  );
}

function CollectionEntry({
  collection,
  disabled,
  controls,
  notify,
}: {
  collection: CollectionChoice;
  disabled: boolean;
  controls: CollectionControls;
  notify: (notice: ToastNotice) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [name, setName] = useState(collection.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const membersButton = useRef<HTMLButtonElement>(null);
  const ownerLabel = useId();
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);
  function closeRename() {
    setEditing(false);
    requestAnimationFrame(() => renameButton.current?.focus());
  }
  return (
    <li className="grid min-w-0 items-start gap-3 rounded-lg border border-rule bg-surface p-3 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 wrap-anywhere">
        <h2 className="font-semibold text-ink-strong">{collection.name}</h2>
        <p className="mt-1 text-sm text-ink-muted" id={ownerLabel}>
          Owner: {collection.ownerEmail ?? "Email unavailable"}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {collection.kind === "private" ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
            <Lock aria-hidden="true" size={16} />
            Only you
          </p>
        ) : (
          <>
            <button
              aria-label={`Members of ${collection.name}`}
              aria-describedby={ownerLabel}
              aria-haspopup="dialog"
              className={buttonClass()}
              ref={membersButton}
              onClick={() => setMembersOpen(true)}
              type="button"
            >
              <Users aria-hidden="true" size={16} />
              Members
            </button>
            {collection.isOwner && !editing ? (
              <button
                className={buttonClass()}
                disabled={disabled}
                ref={renameButton}
                onClick={() => {
                  setName(collection.name);
                  setError(undefined);
                  setEditing(true);
                }}
                type="button"
                aria-label={`Rename ${collection.name}`}
              >
                <Edit3 aria-hidden="true" size={16} />
                Rename
              </button>
            ) : null}
          </>
        )}
      </div>
      {editing ? (
        <form
          className="md:col-span-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (disabled || pending) return;
            setPending(true);
            setError(undefined);
            try {
              await controls.rename(collection.id, name);
              notify({ kind: "success", message: `Renamed to "${name.trim()}".` });
              closeRename();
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
            <button className={buttonClass()} onClick={closeRename} type="button">
              Cancel rename
            </button>
          </fieldset>
        </form>
      ) : null}
      {error ? (
        <p className="text-danger md:col-span-2" role="alert">
          {error}
        </p>
      ) : null}
      {membersOpen ? (
        <CollectionMembersDialog
          collection={collection}
          disabled={disabled}
          controls={controls}
          onClose={() => {
            setMembersOpen(false);
            requestAnimationFrame(() => membersButton.current?.focus());
          }}
        />
      ) : null}
    </li>
  );
}

function CollectionMembersDialog({
  collection,
  disabled,
  controls,
  onClose,
}: {
  collection: CollectionChoice;
  disabled: boolean;
  controls: CollectionControls;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [changeError, setChangeError] = useState<string>();
  function confirmChange(message: string, run: () => Promise<unknown>) {
    if (window.confirm(message)) void change(run);
  }
  async function change(run: () => Promise<unknown>) {
    if (disabled || pending) return;
    setChangeError(undefined);
    setPending(true);
    try {
      await run();
    } catch (error) {
      setChangeError(collectionError(error));
    } finally {
      setPending(false);
    }
  }
  const members = usePaginatedQuery(
    api.collectionSharing.listMembers,
    { collectionId: collection.id as Id<"collections"> },
    { initialNumItems: 20 },
  );
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    heading.current?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      aria-labelledby={title}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-lg border border-rule bg-surface text-ink shadow-xl backdrop:bg-ink-strong/40"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialog}
    >
      <div className="grid gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2
            className="min-w-0 wrap-anywhere text-lg font-bold text-ink-strong"
            id={title}
            ref={heading}
            tabIndex={-1}
          >
            Members of {collection.name}
          </h2>
          <button
            aria-label="Close Members"
            className={iconButton + " shrink-0"}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
        <p className="wrap-anywhere text-sm text-ink-muted">
          Owner: {collection.ownerEmail ?? "Email unavailable"}
        </p>
        {changeError ? (
          <p className="text-danger" role="alert">
            {changeError}
          </p>
        ) : null}
        {members.results.length ? (
          <ul
            className="divide-y divide-rule-soft rounded-md border border-rule"
            aria-label="Additional Members"
          >
            {members.results.map((member) => {
              const label = member.email ?? "Email unavailable";
              return (
                <li key={member.id} className="wrap-anywhere px-3 py-2 text-sm">
                  <span>{label}</span>
                  {collection.isOwner ? (
                    <fieldset
                      className="mt-2 flex min-w-0 flex-wrap gap-2"
                      disabled={disabled || pending}
                      aria-label={`Manage ${label}`}
                    >
                      <button
                        type="button"
                        className={buttonClass()}
                        onClick={() =>
                          confirmChange(
                            `Remove ${label} from "${collection.name}"? All Tasks will stay in the Collection.`,
                            () => controls.removeMember(collection.id, member.id),
                          )
                        }
                      >
                        Remove Member
                      </button>
                      <button
                        type="button"
                        className={buttonClass()}
                        onClick={() =>
                          confirmChange(
                            `Transfer ownership of "${collection.name}" to ${label}? You will stay as a Member.`,
                            () => controls.transfer(collection.id, member.id),
                          )
                        }
                      >
                        Transfer ownership
                      </button>
                    </fieldset>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted" role="status">
            {members.status === "Exhausted" ? "No other Members yet." : "Loading Members…"}
          </p>
        )}
        {members.status === "CanLoadMore" || members.status === "LoadingMore" ? (
          <div>
            <button
              type="button"
              className={buttonClass()}
              disabled={disabled || members.isLoading}
              onClick={() => members.loadMore(20)}
            >
              {members.isLoading ? "Loading Members…" : "Load more Members"}
            </button>
          </div>
        ) : null}
        {collection.isOwner ? (
          <AddMemberForm
            disabled={disabled || pending}
            addMember={(email) => controls.addMember(collection.id, email)}
            notify={toast.notify}
          />
        ) : null}
        <div className="grid justify-items-start gap-2 border-t border-rule pt-4">
          {collection.isOwner ? (
            <>
              {members.results.length > 0 ? (
                <p className="text-sm text-ink-muted">
                  To leave, transfer ownership to another Member first.
                </p>
              ) : null}
              <button
                type="button"
                className={buttonClass()}
                disabled={disabled || pending}
                onClick={() => void change(() => controls.deleteCollection(collection.id))}
              >
                Delete Collection
              </button>
            </>
          ) : (
            <button
              type="button"
              className={buttonClass()}
              disabled={disabled || pending}
              onClick={() =>
                confirmChange(
                  `Leave "${collection.name}"? You will lose access. All Tasks will stay in the Collection.`,
                  () => controls.leave(collection.id),
                )
              }
            >
              Leave Collection
            </button>
          )}
        </div>
      </div>
      <Toast notice={toast.notice} dismiss={toast.dismiss} />
    </dialog>
  );
}

function AddMemberForm({
  disabled,
  addMember,
  notify,
}: {
  disabled: boolean;
  addMember: (email: string) => Promise<"added" | "already-member">;
  notify: (notice: ToastNotice) => void;
}) {
  const hint = useId();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  return (
    <form
      className="border-t border-rule pt-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (disabled || pending) return;
        setPending(true);
        setError(undefined);
        try {
          const result = await addMember(email);
          notify(
            result === "added"
              ? { kind: "success", message: "Member added." }
              : { kind: "info", message: "This User is already a Member." },
          );
          setEmail("");
        } catch (error) {
          setError(collectionError(error));
        } finally {
          setPending(false);
        }
      }}
    >
      <p className="mb-2 text-sm text-ink-muted" id={hint}>
        The recipient needs a Todo by AI account with this email verified.
      </p>
      <fieldset disabled={disabled || pending} className="flex min-w-0 flex-wrap items-end gap-2">
        <label className="grid w-full max-w-md gap-1.5">
          <span className="text-xs font-bold text-ink-muted">Member email (required)</span>
          <input
            aria-describedby={hint}
            autoComplete="off"
            className={fieldClass}
            maxLength={254}
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button className={buttonClass(true)} type="submit">
          {pending ? "Adding…" : "Add Member"}
        </button>
      </fieldset>
      {error ? (
        <p className="mt-2 text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function collectionError(error: unknown): string {
  if (error instanceof ConvexError && typeof error.data === "string") return error.data;
  return "Could not confirm the Collection change. Check your connection and current Collections before trying again.";
}
