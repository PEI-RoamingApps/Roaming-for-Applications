import { HistoricalMonitoring } from "../components/HistoricalMonitoring";
import { MonitoringStatus } from "../components/MonitoringStatus";
import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import type { HistoryTarget } from "../lib/historyQuery";
import { isAmbiguousScope } from "../lib/liveMonitoring";
import type { MonitoringScope } from "../types/monitoringApi";

export function HistoryPage({
  scope,
  zoneId,
}: {
  scope: MonitoringEndpoint<MonitoringScope>;
  zoneId: string;
}) {
  const zones = scope.data?.zones;
  const zone = zones?.find((item) => item.id.toLowerCase() === zoneId);
  const ambiguous = isAmbiguousScope(scope.data);
  const target: HistoryTarget | null = zoneId
    ? zone
      ? { dimension: "zone", id: zone.id }
      : null
    : scope.data && !ambiguous
      ? { dimension: "operator", id: scope.data.provider_id }
      : null;
  let message: string | undefined;
  if (scope.checking) message = "Checking monitoring access…";
  else if (zoneId && zones && !zone)
    message = "This zone is absent from the monitoring scope. Select a local zone.";
  else if (!zoneId && ambiguous)
    message = "Operator history is unavailable while provider identity is ambiguous.";
  else if (scope.error && !scope.data) message = "History requires the local monitoring scope.";

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]">
            History
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            View resource measurements and compare time periods.
          </p>
          {(scope.error || scope.stale) && (
            <MonitoringStatus label="monitoring scope" endpoint={scope} />
          )}
          {scope.error && (
            <button
              className="text-button mt-2"
              type="button"
              onClick={scope.refresh}
              disabled={scope.checking || scope.loading || scope.refreshing}
            >
              Refresh scope
            </button>
          )}
        </div>
        <label className="grid gap-1 text-xs text-zinc-600">
          Monitoring scope
          <select
            className="rounded border border-zinc-300 bg-white px-3 py-2 text-sm"
            value={zone?.id ?? zoneId}
            onChange={(event) => {
              window.location.hash = event.target.value
                ? `#/history/${event.target.value}`
                : "#/history";
            }}
          >
            <option value="">
              Operator{scope.data && !ambiguous ? ` · ${scope.data.provider_id}` : ""}
            </option>
            {zoneId && !zone && <option value={zoneId}>Selected zone unavailable</option>}
            {zones?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </header>
      <HistoricalMonitoring target={target} unavailableMessage={message} full />
    </>
  );
}
