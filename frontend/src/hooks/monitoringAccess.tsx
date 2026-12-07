import { createContext, useState, type ReactNode } from "react";
import type { MonitoringError } from "../lib/monitoringError";

type AccessSnapshot = {
  signal: AbortSignal;
  checking: boolean;
  blocked: ReadonlyMap<string, MonitoringError>;
};

function createMonitoringAccess(revalidate: () => Promise<boolean>) {
  let controller = new AbortController();
  let snapshot: AccessSnapshot = { signal: controller.signal, checking: false, blocked: new Map() };
  const listeners = new Set<() => void>();
  const retriedSessions = new Set<string>();

  function publish(next: AccessSnapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    authorized(key: string) {
      retriedSessions.delete(key);
    },
    authorizationFailed(key: string, error: MonitoringError, signal: AbortSignal) {
      if (snapshot.checking || signal !== snapshot.signal) return;

      const blocked = new Map(snapshot.blocked);
      if (error.kind === "forbidden" || retriedSessions.has(key)) blocked.set(key, error);
      else retriedSessions.add(key);

      const oldController = controller;
      controller = new AbortController();
      publish({ signal: controller.signal, checking: true, blocked });
      oldController.abort();
      void revalidate().then((allowed) => {
        if (allowed) publish({ ...snapshot, checking: false });
      });
    },
    retry(key: string) {
      if (snapshot.checking || !snapshot.blocked.has(key)) return;
      const blocked = new Map(snapshot.blocked);
      blocked.delete(key);
      retriedSessions.delete(key);
      publish({ ...snapshot, blocked });
    },
  };
}

export const MonitoringAccess = createContext<ReturnType<typeof createMonitoringAccess> | null>(
  null,
);

export function MonitoringAccessProvider({
  revalidate,
  children,
}: {
  revalidate: () => Promise<boolean>;
  children: ReactNode;
}) {
  const [access] = useState(() => createMonitoringAccess(revalidate));
  return <MonitoringAccess.Provider value={access}>{children}</MonitoringAccess.Provider>;
}
