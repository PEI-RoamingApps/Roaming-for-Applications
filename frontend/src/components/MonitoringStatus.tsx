import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";

export function MonitoringStatus({
  label,
  endpoint,
}: {
  label: string;
  endpoint: MonitoringEndpoint<unknown>;
}) {
  const { checking, loading, refreshing, data, stale, error, updatedAt } = endpoint;
  return (
    <div className="mt-2 text-sm text-zinc-600">
      {checking ? (
        <p role="status">Checking monitoring access…</p>
      ) : loading ? (
        <p role="status">Loading {label}…</p>
      ) : null}
      {error && (
        <p role="status" className="text-amber-900">
          {error.message}
        </p>
      )}
      {data !== null && (
        <p className="text-xs">
          {stale && <strong>Stale data · </strong>}
          {refreshing && "Refreshing · "}
          {updatedAt !== null && (
            <>
              Last successful {label} response{" "}
              <time dateTime={new Date(updatedAt).toISOString()}>
                {new Date(updatedAt).toLocaleString()}
              </time>
            </>
          )}
        </p>
      )}
    </div>
  );
}
