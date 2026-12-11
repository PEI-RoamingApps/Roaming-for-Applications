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
import {
  resourceReading,
  summarizeApplicationInventory,
  type ResourceReading,
  type SampleMetric,
} from "../lib/applicationInventory";
import { DataStatus } from "../components/DataStatus";
import { federationCount, summarizeIncomingFederation } from "../lib/federationMonitoring";
import {
  formatBytes,
  formatCpu,
  isAmbiguousScope,
  loadOperatorUsage,
} from "../lib/liveMonitoring";
import type {
  CurrentUsage,
  FederationMonitoringInventory,
  MonitoringScope,
} from "../types/monitoringApi";

function ResourceValue({
  reading,
  format,
}: {
  reading: ResourceReading;
  format: (value: number | null) => string;
}) {
  if (reading.kind === "unavailable")
    return (
      <>
        <dd className="metric-value metric-unavailable">Unavailable</dd>
        <dd className="metric-note">
          {reading.expected
            ? `No measurements for ${reading.expected.toLocaleString()} ${
                reading.expected === 1 ? "workload" : "workloads"
              }`
            : "No workloads reported"}
        </dd>
      </>
    );
  if (reading.kind === "partial")
    return (
      <>
        <dd className="metric-value">
          <span className="sr-only">At least </span>
          <span aria-hidden="true">≥ </span>
          {format(reading.value)}
        </dd>
        <dd className="metric-note">
          <span className="data-status data-status-warning">
            <span aria-hidden="true">◐</span> Partial data
          </span>{" "}
          · based on {reading.measured} of {reading.expected} workloads
        </dd>
      </>
    );
  return <dd className="metric-value">{format(reading.value)}</dd>;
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
  const rate = (value: number | null) => (value === null ? "Unavailable" : `${formatBytes(value)}/s`);
  const resources: [string, SampleMetric, (value: number | null) => string][] = [
    ["CPU", "cpu_millicores", formatCpu],
    ["Memory", "memory_bytes", formatBytes],
    ["Temporary storage", "ephemeral_storage_used_bytes", formatBytes],
  ];
  const network: [string, SampleMetric, (value: number | null) => string][] = [
    ["Receive rate", "network_rx_bytes_per_second", rate],
    ["Transmit rate", "network_tx_bytes_per_second", rate],
    ["Received", "network_rx_bytes", formatBytes],
    ["Transmitted", "network_tx_bytes", formatBytes],
  ];
  const inventoryStats = [
    { title: "Zones", value: scope.data && !ambiguous ? scope.data.zones.length : "Unavailable" },
    { title: "Instances", value: inventory?.serviceInstances ?? "Unavailable" },
    { title: "Workloads", value: current?.workloads.length ?? "Unavailable" },
    {
      title: "Applications",
      value: inventory && (inventory.groups.length > 0 || !inventory.serviceInstances)
        ? inventory.groups.length
        : "Unavailable",
    },
    {
      title: "Partner instances",
      value: incoming
        ? federationCount(incoming.incoming.length, incoming.unknown.length === 0)
        : "Unavailable",
      note: incoming && incoming.unknown.length
        ? `${incoming.unknown.length} with unknown origin`
        : "Hosted here for federation partners",
    },
  ];
  const withheld = ambiguous || mismatchedProvider;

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
            Operator{" "}
            <strong>{scope.data?.provider_id ?? usage.data?.dimension_id ?? "Unavailable"}</strong>
          </p>
          <DataStatus
            snapshot={usage}
            usageStatus={current?.status}
            state={withheld ? "unavailable" : undefined}
          />
        </div>
        <button
          type="button"
          className="secondary-button"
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
      {(scope.error || usage.error || withheld) && (
        <div
          role="status"
          className="monitoring-warning mt-5"
        >
          {ambiguous && (
            <p>
              Operator identity is ambiguous: this session matches more than one operator, so
              totals are hidden. Contact the platform administrator.
            </p>
          )}
          {mismatchedProvider && (
            <p>
              Usage data belongs to a different operator than your zones, so it is hidden. Refresh,
              and contact the platform administrator if this persists.
            </p>
          )}
          {scope.error && <p>Zones. {scope.error.message}</p>}
          {usage.error && <p>Resource usage. {usage.error.message}</p>}
        </div>
      )}
      <section className="overview-section mt-6" aria-labelledby="resources-title">
        <h2 id="resources-title" className="section-title">
          Resource usage
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Measured consumption of the workloads running in your zones.
        </p>
        <dl className="overview-resources mt-3">
          {resources.map(([label, key, format]) => (
            <div key={key}>
              <dt className="metric-title">{label}</dt>
              <ResourceValue reading={resourceReading(current, key)} format={format} />
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-zinc-600">
          Capacity is reported per cluster.{" "}
          <a href="#/zones" className="text-button">Open a zone</a> to compare usage with node
          capacity.
        </p>
      </section>
      <section className="overview-section mt-8" aria-labelledby="statistics-title">
        <h2 id="statistics-title" className="section-title">Inventory</h2>
        <div className="overview-inventory mt-3">
          {inventoryStats.map((metric) => (
            <MetricCard key={metric.title} metric={metric} />
          ))}
        </div>
      </section>
      <div className="overview-insights">
        <div className="overview-history">{history}</div>
        {federation && <div className="overview-federation"><FederationIndicators endpoint={federation} overview /></div>}
      </div>
      <div className="overview-applications"><MonitoredApplications inventory={inventory} /></div>
      <section className="overview-section mt-8" aria-labelledby="network-title">
        <h2 id="network-title" className="section-title">Network</h2>
        <dl className="overview-network mt-3">
          {network.map(([label, key, format]) => (
            <div key={key}>
              <dt className="metric-title">{label}</dt>
              <ResourceValue reading={resourceReading(current, key)} format={format} />
            </div>
          ))}
        </dl>
      </section>
      <details className="overview-workloads mt-8">
        <summary>Workload details</summary>
        <MonitoredWorkloads workloads={current?.workloads ?? null} />
      </details>
    </>
  );
}
