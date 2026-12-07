import {
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { classifyMonitoringError, MonitoringError } from "../lib/monitoringError";
import { MonitoringAccess } from "./monitoringAccess";

export const MONITORING_POLL_MS = 30_000;
export const MONITORING_STALE_MS = 60_000;
export const MONITORING_TIMEOUT_MS = 75_000;

export type MonitoringSnapshot<T> = {
  data: T | null;
  updatedAt: number | null;
  error: MonitoringError | null;
  loading: boolean;
  refreshing: boolean;
  stale: boolean;
};

export type MonitoringEndpoint<T> = ReturnType<typeof useMonitoringEndpoint<T>>;

function initialSnapshot<T>(): MonitoringSnapshot<T> {
  return {
    data: null,
    updatedAt: null,
    error: null,
    loading: true,
    refreshing: false,
    stale: false,
  };
}

type WatchOptions = {
  signal?: AbortSignal;
  refreshPolicy?: "live" | "on-demand";
  onAuthorized?: () => void;
  onAuthorizationFailure?: (error: MonitoringError) => void;
};

export function watchMonitoring<T>(
  load: (signal: AbortSignal) => Promise<T>,
  onSnapshot: (state: MonitoringSnapshot<T>) => void,
  { signal, onAuthorized, onAuthorizationFailure, refreshPolicy = "live" }: WatchOptions = {},
) {
  let active = true;
  let started = false;
  const live = refreshPolicy === "live";
  let request: AbortController | null = null;
  let timeout: number | undefined;
  let staleTimer: number | undefined;
  let snapshot = initialSnapshot<T>();

  function publish(next: MonitoringSnapshot<T>) {
    snapshot = next;
    onSnapshot(next);
  }

  function fail(error: MonitoringError) {
    const data = error.canKeepSnapshot ? snapshot.data : null;
    if (data === null) window.clearTimeout(staleTimer);
    publish({ ...snapshot, data, error, loading: false, refreshing: false, stale: data !== null });
    if (error.kind === "unauthenticated" || error.kind === "forbidden")
      onAuthorizationFailure?.(error);
  }

  function finish(current: AbortController) {
    if (!active || request !== current) return false;
    window.clearTimeout(timeout);
    request = null;
    return true;
  }

  function refresh() {
    if (!active || signal?.aborted || request || document.visibilityState === "hidden") return;
    started = true;
    const current = new AbortController();
    request = current;
    publish({
      ...snapshot,
      loading: snapshot.data === null,
      refreshing: snapshot.data !== null,
      stale:
        snapshot.data !== null &&
        (snapshot.stale ||
          (live &&
            snapshot.updatedAt !== null &&
            Date.now() - snapshot.updatedAt >= MONITORING_STALE_MS)),
    });
    timeout = window.setTimeout(() => {
      if (!finish(current)) return;
      current.abort();
      fail(new MonitoringError("timeout"));
    }, MONITORING_TIMEOUT_MS);

    void Promise.resolve()
      .then(() => {
        current.signal.throwIfAborted();
        return load(current.signal);
      })
      .then(
        (data) => {
          if (!finish(current)) return;
          window.clearTimeout(staleTimer);
          if (live) {
            staleTimer = window.setTimeout(
              () => publish({ ...snapshot, stale: true }),
              MONITORING_STALE_MS,
            );
          }
          publish({
            data,
            updatedAt: Date.now(),
            error: null,
            loading: false,
            refreshing: false,
            stale: false,
          });
          onAuthorized?.();
        },
        (error) => {
          if (finish(current)) fail(classifyMonitoringError(error));
        },
      );
  }

  const onVisible = () => {
    if (document.visibilityState === "visible" && (live || !started)) refresh();
  };
  const timer = live ? window.setInterval(refresh, MONITORING_POLL_MS) : undefined;
  function stop() {
    active = false;
    request?.abort();
    request = null;
    window.clearTimeout(timeout);
    window.clearTimeout(staleTimer);
    window.clearInterval(timer);
    signal?.removeEventListener("abort", stop);
    document.removeEventListener("visibilitychange", onVisible);
  }

  signal?.addEventListener("abort", stop, { once: true });
  document.addEventListener("visibilitychange", onVisible);
  refresh();
  return { refresh, stop };
}

export function useMonitoringEndpoint<T>(
  queryKey: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  refreshPolicy: WatchOptions["refreshPolicy"] = "live",
) {
  const access = useContext(MonitoringAccess);
  if (!access) throw new Error("Monitoring endpoints require an operator session");
  const { signal, checking, blocked } = useSyncExternalStore(access.subscribe, access.getSnapshot);
  const blockedError = queryKey === null ? undefined : blocked.get(queryKey);
  const [result, setResult] = useState<{
    key: string;
    signal: AbortSignal;
    snapshot: MonitoringSnapshot<T>;
  }>();
  const refreshRef = useRef<() => void>(() => {});
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  }, [load]);

  useLayoutEffect(() => {
    // A hidden tab can change queries without a watcher publishing its initial snapshot.
    setResult(undefined);
    if (queryKey === null || checking || blockedError) return;
    const watcher = watchMonitoring(
      (requestSignal) => loadRef.current(requestSignal),
      (snapshot) => setResult({ key: queryKey, signal, snapshot }),
      {
        signal,
        refreshPolicy,
        onAuthorized: () => access.authorized(queryKey),
        onAuthorizationFailure: (error) => access.authorizationFailed(queryKey, error, signal),
      },
    );
    refreshRef.current = watcher.refresh;
    return () => {
      watcher.stop();
      refreshRef.current = () => {};
    };
  }, [access, queryKey, signal, checking, blockedError, refreshPolicy]);

  const refresh = useCallback(() => {
    if (queryKey === null) return;
    if (blockedError) access.retry(queryKey);
    else refreshRef.current();
  }, [access, blockedError, queryKey]);
  const snapshot =
    !checking && !blockedError && result?.key === queryKey && result.signal === signal
      ? result.snapshot
      : initialSnapshot<T>();

  return {
    ...snapshot,
    error: checking ? null : (blockedError ?? snapshot.error),
    loading: queryKey !== null && (checking || (!blockedError && snapshot.loading)),
    checking,
    refresh,
  };
}
