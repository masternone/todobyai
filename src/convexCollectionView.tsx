import { useAuth } from "@clerk/tanstack-react-start";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { CollectionManagement } from "./collectionManagement";
import {
  ConvexReadBoundary,
  ConvexSessionClient,
  useCollectionOwnerInfo,
  useConvexTaskConnection,
} from "./convexSession";
import { buttonClass } from "./taskControls";

export function ConvexCollectionView() {
  const { isSignedIn, sessionId, userId } = useAuth();
  if (!isSignedIn || !sessionId || !userId) return null;
  return <CollectionSession key={`${userId}:${sessionId}`} />;
}

function CollectionSession() {
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((current) => current + 1);
  return (
    <ConvexReadBoundary
      key={attempt}
      fallback={(accessDenied) => (
        <CollectionLoadError
          message={accessDenied ? "Collection access was denied." : "Could not load Collections."}
          retry={retry}
        />
      )}
    >
      <ConvexSessionClient>
        <LiveCollectionManagement retry={retry} />
      </ConvexSessionClient>
    </ConvexReadBoundary>
  );
}

function LiveCollectionManagement({ retry }: { retry: () => void }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { client, connection, connected } = useConvexTaskConnection();
  const choices = useQuery(
    api.collections.list,
    isAuthenticated ? { refresh: connection.connectionCount } : "skip",
  );
  const provision = useMutation(api.privateTasks.provision);
  const create = useMutation(api.collections.create);
  const rename = useMutation(api.collections.rename);
  const addMember = useAction(api.collectionSharing.addMember);
  const removeMember = useMutation(api.collectionSharing.removeMember);
  const transfer = useMutation(api.collectionSharing.transfer);
  const leave = useMutation(api.collectionSharing.leave);
  const deleteCollection = useMutation(api.collectionSharing.deleteCollection);
  const previewDeletion = useAction(api.collectionSharing.previewDeletion);
  const { ownerInfoError, refreshOwnerInfo } = useCollectionOwnerInfo(isAuthenticated && connected);
  const [provisionFailed, setProvisionFailed] = useState(false);
  const hasPrivate = choices?.some((collection) => collection.kind === "private");

  useEffect(() => {
    if (!isAuthenticated || !connected || hasPrivate) return;
    let active = true;
    setProvisionFailed(false);
    void provision({}).catch(() => {
      if (active) setProvisionFailed(true);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, connected, hasPrivate, provision]);

  if (!isLoading && !isAuthenticated) {
    return <CollectionLoadError message="Could not verify your session." retry={retry} />;
  }
  if (provisionFailed && !hasPrivate) {
    return <CollectionLoadError message="Could not load Collections." retry={retry} />;
  }

  const ready = connected && Boolean(hasPrivate);
  function command<T>(run: () => Promise<T>) {
    if (!ready || !navigator.onLine || !client.connectionState().isWebSocketConnected) {
      throw new Error("Collections are disconnected.");
    }
    return run();
  }

  return (
    <>
      {!connected && choices ? (
        <p className="my-4 text-ink-muted" role="status">
          Disconnected. Collection changes are disabled until reconnecting.
        </p>
      ) : null}
      {choices && hasPrivate ? (
        <CollectionManagement
          disabled={!ready}
          controls={{
            choices,
            ownerInfoError,
            retryOwnerInfo: () => {
              if (ready) void refreshOwnerInfo();
            },
            create: async (name) => {
              await command(() => create({ name }));
            },
            rename: async (id, name) => {
              await command(() => rename({ collectionId: id as Id<"collections">, name }));
            },
            addMember: (id, email) =>
              command(() => addMember({ collectionId: id as Id<"collections">, email })),
            removeMember: (id, memberId) =>
              command(() =>
                removeMember({
                  collectionId: id as Id<"collections">,
                  memberId: memberId as Id<"collectionMembers">,
                }),
              ),
            transfer: (id, memberId) =>
              command(() =>
                transfer({
                  collectionId: id as Id<"collections">,
                  memberId: memberId as Id<"collectionMembers">,
                }),
              ),
            leave: (id) => command(() => leave({ collectionId: id as Id<"collections"> })),
            deleteCollection: async (id) => {
              const collectionId = id as Id<"collections">;
              const confirmed = await command(() => previewDeletion({ collectionId }));
              const { name, taskCount } = confirmed;
              if (
                window.confirm(
                  `Permanently delete "${name}" and all its Tasks (${taskCount}) for everyone? This cannot be undone.`,
                )
              ) {
                await command(() => deleteCollection({ collectionId, confirmed }));
              }
            },
          }}
        />
      ) : (
        <p role="status">Loading Collections…</p>
      )}
    </>
  );
}

function CollectionLoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="grid justify-items-start gap-2 py-4">
      <p className="text-danger" role="alert">
        {message}
      </p>
      <button className={buttonClass()} type="button" onClick={retry}>
        Refresh Collections
      </button>
    </div>
  );
}
