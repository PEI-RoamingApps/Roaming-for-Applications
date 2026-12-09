import { HistoricalMonitoring } from "../components/HistoricalMonitoring";
import { MetricCard } from "../components/MetricCard";
import { MonitoredWorkloads } from "../components/MonitoredWorkloads";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { ZoneDomains } from "../components/ZoneDomains";
import { ZoneNodeMonitoring } from "../components/ZoneNodeMonitoring";
import { useMonitoringEndpoint, type MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  formatBytes,
  formatCpu,
  loadZoneUsage,
  serviceInstanceCount,
  verifiedMetric,
} from "../lib/liveMonitoring";
import { isMonitoringUuid } from "../lib/monitoringValidation";
import type { MonitoringScope, MonitoringZone } from "../types/monitoringApi";

const workloadMetrics = [
  ["CPU usage", "cpu_millicores"],
  ["Memory usage", "memory_bytes"],
  ["Ephemeral storage used", "ephemeral_storage_used_bytes"],
  ["Network bytes received", "network_rx_bytes"],
  ["Network bytes transmitted", "network_tx_bytes"],
  ["Network receive rate", "network_rx_bytes_per_second"],
  ["Network transmit rate", "network_tx_bytes_per_second"],
] as const;

export function LiveZoneDetailsRoute({
  zoneId,
  zone,
  scope,
}: {
  zoneId: string;
  zone: MonitoringZone | undefined;
  scope: MonitoringEndpoint<MonitoringScope>;
}) {
  if (zone) return <LiveZoneDetailsPage key={zone.id} zone={zone} scope={scope} />;
  const valid = isMonitoringUuid(zoneId);
  const missing = valid && scope.data !== null;
  const title = !valid
    ? "Invalid zone identifier"
    : missing
      ? "Zone not found"
      : "Availability Zone";

  return (
    <section className="empty-state" aria-labelledby="zone-lookup-title">
      <a href="#/zones" className="text-button">
        <span aria-hidden="true">←</span> Availability Zones
      </a>
      <h1 id="zone-lookup-title" className="mt-2 text-2xl font-semibold">
        {title}
      </h1>
      {!valid ? (
        <p className="mt-2 text-zinc-600">Open a zone from the list or use its UUID.</p>
      ) : (
        <>
          {missing && (
            <p className="mt-2 text-zinc-600">
              This zone is absent from the {scope.stale ? "last successful" : "current"} monitoring
              scope.
            </p>
          )}
          <MonitoringStatus label="zone scope" endpoint={scope} />
          <button
            type="button"
            className="primary-button mt-4"
            disabled={scope.checking || scope.loading || scope.refreshing}
            onClick={scope.refresh}
          >
            Refresh zones
          </button>
        </>
      )}
    </section>
  );
}

function LiveZoneDetailsPage({
  zone,
  scope,
}: {
  zone: MonitoringZone;
  scope: MonitoringEndpoint<MonitoringScope>;
}) {
  const endpoint = useMonitoringEndpoint(`zone-usage:${zone.id}`, (signal) =>
    loadZoneUsage(zone.id, signal),
  );
  const usage = endpoint.data;

  return (
    <>
      <header aria-labelledby="zone-detail-title">
        <a href="#/zones" className="text-button">
          <span aria-hidden="true">←</span> Availability Zones
        </a>
        <h1
          id="zone-detail-title"
          className="page-title mt-2"
        >
          {zone.name}
        </h1>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-4 text-sm">
          <p className="text-zinc-600">Lifecycle <span className="font-medium capitalize">{zone.state}</span></p>
          <details className="identifier-disclosure">
            <summary>Zone ID</summary>
            <code>{zone.id}</code>
          </details>
        </div>
        {(scope.stale || scope.error) && <MonitoringStatus label="zone scope" endpoint={scope} />}
      </header>

      <section className="mt-6" aria-labelledby="zone-domains-title">
        <h2 id="zone-domains-title" className="section-title mb-2">
          Associated domains
        </h2>
        <ZoneDomains domains={zone.domains} />
      </section>
      <section className="mt-8" aria-labelledby="zone-usage-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="zone-usage-title" className="section-title">
              Zone workload consumption
            </h2>
            <MonitoringStatus label="zone workload usage" endpoint={endpoint} />
            {usage && (
              <p className="mt-1 text-sm text-zinc-600">
                <span className="capitalize">{usage.status}</span> workload measurements
              </p>
            )}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={endpoint.checking || (endpoint.refreshing && scope.refreshing)}
            onClick={() => {
              scope.refresh();
              endpoint.refresh();
            }}
          >
            Refresh zone
          </button>
        </div>
        <div className="metric-summary zone-summary mt-3">
          <MetricCard
            metric={{
              title: "Monitored service instances",
              value: serviceInstanceCount(usage)?.toLocaleString() ?? "Unavailable",
            }}
          />
          <MetricCard
            metric={{
              title: "Monitored workloads",
              value: usage?.workloads.length.toLocaleString() ?? "Unavailable",
            }}
          />
        </div>
        <dl className="reading-grid mt-3">
          {workloadMetrics.map(([label, key]) => {
            const value = verifiedMetric(usage, key);
            const coverage = usage?.coverage[key];
            const rate = key.endsWith("_per_second");
            const reading = key === "cpu_millicores" ? formatCpu(value) : formatBytes(value);
            return (
              <div key={key}>
                <dt className="metric-title">{label}</dt>
                <dd className={value === null ? "metric-value metric-unavailable" : "metric-value"}>
                  {reading}
                  {rate && value !== null && "/s"}
                </dd>
                <dd className="metric-note">
                  {coverage
                    ? `${coverage.complete_workloads}/${coverage.expected_workloads} workloads complete · ${coverage.measured_workloads} measured`
                    : "Coverage unavailable"}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <ZoneNodeMonitoring zoneId={zone.id} />
      <HistoricalMonitoring
        target={{ dimension: "zone", id: zone.id }}
        historyHref={`#/history/${zone.id}`}
      />
      <MonitoredWorkloads workloads={usage?.workloads ?? null} />
    </>
  );
}
