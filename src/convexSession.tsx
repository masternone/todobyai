import { useAuth } from "@clerk/tanstack-react-start";
import { ConvexReactClient, useAction, useConvex, useConvexConnectionState } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexError } from "convex/values";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../convex/_generated/api";
import { getConvexTaskUrl } from "./taskBackend";

export function ConvexSessionClient({ children }: { children: ReactNode }) {
  // A session gets its own WebSocket and query cache before subscribing.
  const [client] = useState(() => new ConvexReactClient(getConvexTaskUrl(), { expectAuth: true }));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Let the auth provider unsubscribe first and allow React to replay the effect.
      queueMicrotask(() => {
        if (!mounted.current) void client.close();
      });
    };
  }, [client]);

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

export function useConvexTaskConnection() {
  const client = useConvex();
  const connection = useConvexConnectionState();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return { client, connection, connected: online && connection.isWebSocketConnected };
}

export function useCollectionOwnerInfo(enabled: boolean) {
  const syncOwner = useAction(api.collections.syncOwner);
  const [ownerInfoError, setOwnerInfoError] = useState<string>();
  const refreshOwnerInfo = useCallback(async () => {
    setOwnerInfoError(undefined);
    try {
      await syncOwner({});
    } catch {
      setOwnerInfoError("Could not load the Owner's email. Try again when connected.");
    }
  }, [syncOwner]);
  useEffect(() => {
    if (enabled) void refreshOwnerInfo();
  }, [enabled, refreshOwnerInfo]);
  return { ownerInfoError, refreshOwnerInfo };
}

export class ConvexReadBoundary extends Component<{
  children: ReactNode;
  fallback: (accessDenied: boolean) => ReactNode;
}> {
  state = { failed: false, accessDenied: false };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, accessDenied: taskAccessFailure(error) !== undefined };
  }

  render() {
    return this.state.failed ? this.props.fallback(this.state.accessDenied) : this.props.children;
  }
}

export function taskAccessFailure(error: unknown) {
  const reason =
    error instanceof ConvexError ? error.data : error instanceof Error ? error.message : "";
  if (reason === "Sign in to access Tasks.") return "session";
  if (reason === "Task access denied.") return "task";
}
