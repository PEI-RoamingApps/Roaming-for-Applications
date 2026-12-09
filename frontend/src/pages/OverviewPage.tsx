import { useMemo, type ReactNode } from "react";
import { HistoricalMonitoring } from "../components/HistoricalMonitoring";
import { FederationIndicators } from "../components/FederationIndicators";
import { MonitoredApplications } from "../components/MonitoredApplications";
import { MonitoredWorkloads } from "../components/MonitoredWorkloads";
import { MetricCard } from "../components/MetricCard";
import {
  useMonitoringEndpoint,
  type MonitoringEndpoint,
  type MonitoringSnapshot,
} from "../hooks/useMonitoringEndpoint";
import { summarizeApplicationInventory } from "../lib/applicationInventory";
import { federationCount, summarizeIncomingFederation } from "../lib/federationMonitoring";
import {
  formatBytes,
  formatCpu,
  isAmbiguousScope,
  loadOperatorUsage,
  verifiedMetric,
} from "../lib/liveMonitoring";
import type {
  CurrentUsage,
  FederationMonitoringInventory,
  MonitoringScope,
} from "../types/monitoringApi";

function quality(state: MonitoringSnapshot<unknown>): string {
  if (state.loading) return "Loading";
  if (state.error) return state.data ? "Stale · refresh failed" : "Unavailable";
  if (state.stale) return "Stale";
  return state.data ? "Current" : "Unavailable";
}

function Coverage({ usage, metric }: { usage: CurrentUsage | null; metric: string }) {
  const row = usage?.coverage[metric];
  return (
    <span>
      {row
        ? `${row.complete_workloads}/${row.expected_workloads} complete · ${row.measured_workloads} measured`
        : "Coverage unavailable"}
    </span>
  );
}

type Endpoint<T> = MonitoringSnapshot<T> & { refresh: () => void; checking: boolean };

export function OverviewPage({
  scope,
  federation,
}: {
  scope: Endpoint<MonitoringScope>;
  federation: MonitoringEndpoint<FederationMonitoringInventory>;
}) {
  const usage = useMonitoringEndpoint(
    isAmbiguousScope(scope.data) ? null : "operator-usage",
    loadOperatorUsage,
  );
  const provider = scope.data?.provider_id;
  const ambiguous =
    isAmbiguousScope(scope.data) ||
    (!!provider && !!usage.data && usage.data.dimension_id !== provider);
  return (
    <OverviewContent
      scope={scope}
      usage={usage}
      federation={federation}
      history={
        <HistoricalMonitoring
          target={provider && !ambiguous ? { dimension: "operator", id: provider } : null}
          unavailableMessage={
            ambiguous ? "Operator history requires an unambiguous provider scope." : undefined
          }
          historyHref="#/history"
          overview
        />
      }
    />
  );
}

export function OverviewContent({
  scope,
  usage,
  federation,
  history,
}: {
  scope: Endpoint<MonitoringScope>;
  usage: Endpoint<CurrentUsage>;
  federation?: MonitoringEndpoint<FederationMonitoringInventory>;
  history?: ReactNode;
}) {
  const ambiguous = isAmbiguousScope(scope.data);
  const mismatchedProvider =
    !!scope.data && !!usage.data && usage.data.dimension_id !== scope.data.provider_id;
  const current = ambiguous || mismatchedProvider ? null : usage.data;
  const inventory = useMemo(() => current && summarizeApplicationInventory(current), [current]);
  const incoming = useMemo(
    () => current && !usage.error && summarizeIncomingFederation(current, null),
    [current, usage.error],
  );
  const cpu = verifiedMetric(current, "cpu_millicores");
  const memory = verifiedMetric(current, "memory_bytes");
  const ephemeral = verifiedMetric(current, "ephemeral_storage_used_bytes");
  const rx = verifiedMetric(current, "network_rx_bytes_per_second");
  const tx = verifiedMetric(current, "network_tx_bytes_per_second");
  const rxBytes = verifiedMetric(current, "network_rx_bytes");
  const txBytes = verifiedMetric(current, "network_tx_bytes");
  const metrics = [
    { title: "Local zones", value: scope.data && !ambiguous ? scope.data.zones.length : "Unavailable" },
    { title: "Monitored service instances", value: inventory?.serviceInstances ?? "Unavailable" },
    { title: "Monitored workloads", value: current?.workloads.length ?? "Unavailable" },
    {
      title: "Monitored inventory groups",
      value: inventory && (inventory.groups.length > 0 || !inventory.serviceInstances)
        ? inventory.groups.length
        : "Unavailable",
    },
    {
      title: "Confirmed incoming federated instances",
      value: incoming
        ? federationCount(incoming.incoming.length, incoming.unknown.length === 0)
        : "Unavailable",
      note: incoming && incoming.unknown.length ? `${incoming.unknown.length} with unknown origin` : undefined,
    },
  ];

  return (
    <>
      <header
        className="page-header"
        aria-labelledby="page-title"
      >
        <div>
          <h1
            id="page-title"
            className="page-title"
          >
            Infrastructure Overview
          </h1>
          <p className="mt-2 wrap-anywhere text-sm text-zinc-700">
            Provider{" "}
            <strong>{scope.data?.provider_id ?? usage.data?.dimension_id ?? "Unavailable"}</strong>
            {ambiguous && " · Ambiguous provider scope"}
          </p>
          <p role="status" className="mt-1 text-sm text-zinc-600">
            Scope {quality(scope)} · Usage{" "}
            {ambiguous || mismatchedProvider ? "Unavailable" : quality(usage)}
            {current && ` · ${current.status} data`}
            {usage.stale && " · Stale data"}
            {usage.refreshing && " · Refreshing"}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Last successful usage response{" "}
            {usage.updatedAt !== null ? (
              <time dateTime={new Date(usage.updatedAt).toISOString()}>
                {new Date(usage.updatedAt).toLocaleString()}
              </time>
            ) : (
              "—"
            )}
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            scope.refresh();
            usage.refresh();
            federation?.refresh();
          }}
          disabled={scope.checking || usage.checking || (scope.refreshing && usage.refreshing)}
        >
          Refresh
        </button>
      </header>
      {(scope.checking || usage.checking) && (
        <p role="status" className="mt-5 text-sm text-zinc-600">
          Checking monitoring access…
        </p>
      )}
      {(scope.error || usage.error || ambiguous || mismatchedProvider) && (
        <div
          role="status"
          className="monitoring-warning mt-5"
        >
          {ambiguous && <p>Operator identity is ambiguous. Aggregate usage is unavailable.</p>}
          {mismatchedProvider && <p>Usage provider differs from the reported monitoring scope.</p>}
          {scope.error && <p>Monitoring scope. {scope.error.message}</p>}
          {usage.error && <p>Operator usage. {usage.error.message}</p>}
        </div>
      )}
      <section className="overview-section mt-6" aria-labelledby="statistics-title">
        <h2 id="statistics-title" className="section-title">Infrastructure statistics</h2>
        <div className="overview-kpis mt-3">
          <MetricCard metric={metrics[1]} featured />
          <div className="overview-kpi-support">
            {metrics.filter((_, index) => index !== 1).map((metric) => (
              <MetricCard key={metric.title} metric={metric} />
            ))}
          </div>
        </div>
      </section>
      <section className="overview-section mt-8" aria-labelledby="resources-title">
        <h2 id="resources-title" className="section-title">
          Resource consumption
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Only complete aggregate measurements are shown. Missing values remain unavailable.
        </p>
        <dl className="overview-resources mt-3">
          {[
            ["CPU", formatCpu(cpu), "cpu_millicores"],
            ["Memory", formatBytes(memory), "memory_bytes"],
            ["Ephemeral storage used", formatBytes(ephemeral), "ephemeral_storage_used_bytes"],
          ].map(([label, value, key]) => (
            <div key={key}>
              <dt className="metric-title">{label}</dt>
              <dd className={value === "Unavailable" ? "metric-value metric-unavailable" : "metric-value"}>{value}</dd>
              <dd className="metric-note"><Coverage usage={current} metric={key} /></dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-zinc-600">
          Ephemeral storage is workload temporary storage. Infrastructure capacity and scheduling
          availability are not reported here.
        </p>
      </section>
      <div className="overview-insights">
        <div className="overview-history">{history}</div>
        {federation && <div className="overview-federation"><FederationIndicators endpoint={federation} overview /></div>}
      </div>
      <div className="overview-applications"><MonitoredApplications inventory={inventory} /></div>
      <section className="overview-section mt-8" aria-labelledby="network-title">
        <h2 id="network-title" className="section-title">Network measurements</h2>
        <dl className="overview-network mt-3">
          {[
            ["Receive rate", rx === null ? "Unavailable" : `${formatBytes(rx)}/s`, "network_rx_bytes_per_second"],
            ["Transmit rate", tx === null ? "Unavailable" : `${formatBytes(tx)}/s`, "network_tx_bytes_per_second"],
            ["Bytes received", formatBytes(rxBytes), "network_rx_bytes"],
            ["Bytes transmitted", formatBytes(txBytes), "network_tx_bytes"],
          ].map(([label, value, key]) => (
            <div key={key}>
              <dt className="metric-title">{label}</dt>
              <dd className={value === "Unavailable" ? "metric-value metric-unavailable" : "metric-value"}>{value}</dd>
              <dd className="metric-note"><Coverage usage={current} metric={key} /></dd>
            </div>
          ))}
        </dl>
      </section>
      <details className="overview-workloads mt-8">
        <summary>Detailed workload measurements</summary>
        <MonitoredWorkloads workloads={current?.workloads ?? null} />
      </details>
    </>
  );
}
