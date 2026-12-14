import { useState } from "react";
import { useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import type { ApplicationSummary } from "../lib/developerMonitoring";
import {
  loadDeveloperUsage,
  resourceKeys,
  type Measurement,
  type Resource,
} from "../lib/developerUsage";
import { historicalMetrics, formatHistoricalValue, historyTime } from "../lib/historicalMonitoring";
import { ResourceHistoryChart } from "./HistoricalCharts";
import { MonitoringStatus } from "./MonitoringStatus";
import { StatusLabel } from "./StatusLabel";

export function MeasurementValue({ metric, item }: { metric: Resource; item?: Measurement }) {
  if (!item || item.value === null)
    return <span className="text-sm text-zinc-600">Unavailable</span>;
  return (
    <div className="grid gap-1">
      <span className="font-semibold tabular-nums">
        {formatHistoricalValue(metric, item.value)}
      </span>
      <span className="text-xs">
        {item.quality === "verified" ? (
          <StatusLabel tone="ok" label="Verified" />
        ) : (
          <StatusLabel tone="warning" label="Provisional" />
        )}
        {" · "}
        {item.measured_workloads}/{item.expected_workloads} workloads
        {item.missing_instances > 0 && ` · ${item.missing_instances} unavailable`}
      </span>
    </div>
  );
}

export function ApplicationHistory({ summary }: { summary: ApplicationSummary }) {
  const appId = summary.app.appId;
  const [hours, setHours] = useState(1);
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const history = useMonitoringEndpoint(
    `developer-history:${appId}:${hours}`,
    (signal) => loadDeveloperUsage(appId, signal, hours),
    "on-demand",
  );
  const { data } = history;
  const names = new Map(
    summary.instances.map((instance) => [instance.appInstanceId.toLowerCase(), instance.name]),
  );
  const ids = Object.keys(data?.instances ?? {});
  const label = (id: string) =>
    id ? `${names.get(id) ?? "Instance"} · ${id.slice(0, 8)}` : "Application total";
  const first = ids.includes(primary) ? primary : "";
  const second = ids.includes(secondary) && secondary !== first ? secondary : "";
  const selected = second ? [first, second] : [first];
  const grid = (data?.totals ?? []).map((row) => ({ time: Date.parse(row.timestamp!) }));
  const measurementAt = (id: string, index: number, metric: Resource) =>
    id ? data?.instances[id]?.readings[index]?.[metric] : data?.totals[index]?.[metric];
  const hasMeasurements = grid.some((_, index) =>
    selected.some((id) =>
      resourceKeys.some((metric) => measurementAt(id, index, metric)?.value != null),
    ),
  );
  const unavailable = selected.filter((id) => id && data?.instances[id]?.reason);
  const allUnavailable =
    selected.length > 0 && selected.every((id) => Boolean(id && data?.instances[id]?.reason));
  return (
    <section className="mt-8" aria-labelledby="usage-history">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title" id="usage-history">
          Consumption history
        </h2>
        <button
          type="button"
          className="text-button"
          onClick={history.refresh}
          disabled={history.loading || history.refreshing || history.checking}
        >
          Refresh history
        </button>
      </div>
      <div className="zone-filters mt-3">
        <label>
          Show
          <select
            value={first}
            onChange={(event) => {
              setPrimary(event.target.value);
              if (event.target.value === secondary) setSecondary("");
            }}
          >
            <option value="">Application total</option>
            {ids.map((id) => (
              <option key={id} value={id}>
                {label(id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Compare with
          <select
            value={second}
            onChange={(event) => setSecondary(event.target.value)}
            disabled={!ids.some((id) => id !== first)}
          >
            <option value="">None</option>
            {ids
              .filter((id) => id !== first)
              .map((id) => (
                <option key={id} value={id}>
                  {label(id)}
                </option>
              ))}
          </select>
        </label>
        <label>
          Period
          <select value={hours} onChange={(event) => setHours(Number(event.target.value))}>
            <option value="1">Last hour</option>
            <option value="6">Last 6 hours</option>
            <option value="24">Last 24 hours</option>
          </select>
        </label>
      </div>
      <MonitoringStatus label="consumption history" endpoint={history} />
      {data && (
        <>
          {unavailable.map((id) => (
            <p key={id} className="mt-2 text-sm text-amber-900">
              {label(id)} · History unavailable
            </p>
          ))}
          {grid.length === 0 || !hasMeasurements ? (
            allUnavailable ? null : (
              <p className="empty-table mt-3">
                {grid.length === 0
                  ? "History unavailable for this period."
                  : "No measurements for this period. Try another period or refresh."}
              </p>
            )
          ) : (
            <>
              <p className="mt-2 text-xs text-zinc-600">
                {historyTime(grid[0].time)} to {historyTime(grid[grid.length - 1].time)} UTC · Gaps
                indicate unavailable measurements.
              </p>
              <div className="history-chart-grid mt-4">
                {resourceKeys.map((metric) => (
                  <ResourceHistoryChart
                    key={metric}
                    title={historicalMetrics[metric].name}
                    grid={grid}
                    lines={selected.map((id, index) => ({
                      key: id || "total",
                      metric,
                      name: label(id),
                      color: index ? "#b45309" : historicalMetrics[metric].color,
                      values: grid.map((_, n) => {
                        const item = measurementAt(id, n, metric);
                        return {
                          verified: item?.quality === "verified" ? item.value : null,
                          provisional: item?.quality === "provisional" ? item.value : null,
                          quality:
                            item?.quality === "provisional" ? "Incomplete coverage" : "Unavailable",
                        };
                      }),
                    }))}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
