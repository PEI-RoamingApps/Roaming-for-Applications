import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import type { UsageStatus } from "../types/monitoringApi";
import { DataStatus } from "./DataStatus";

export function MonitoringStatus({
  label,
  endpoint,
  usageStatus,
}: {
  label: string;
  endpoint: MonitoringEndpoint<unknown>;
  usageStatus?: UsageStatus | null;
}) {
  const { checking, loading, data, error } = endpoint;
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
      {data !== null && <DataStatus snapshot={endpoint} usageStatus={usageStatus} />}
    </div>
  );
}
