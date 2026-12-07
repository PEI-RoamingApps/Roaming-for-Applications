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
          className="mt-2 text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]"
        >
          {zone.name}
        </h1>
        <p className="mt-1 break-all font-mono text-xs text-zinc-600">{zone.id}</p>
        <p className="mt-1 text-sm text-zinc-600">Lifecycle {zone.state}</p>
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
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <MetricCard
            metric={{
              title: "Monitored service instances",
              value: serviceInstanceCount(usage)?.toLocaleString() ?? "Unavailable",
              icon: "server",
              note: "Distinct service instance identifiers",
            }}
          />
          <MetricCard
            metric={{
              title: "Monitored workloads",
              value: usage?.workloads.length.toLocaleString() ?? "Unavailable",
              icon: "apps",
              note: "Capability workloads in the inventory",
            }}
          />
        </div>
        <div className="resource-monitor-grid">
          {workloadMetrics.map(([label, key]) => {
            const value = verifiedMetric(usage, key);
            const coverage = usage?.coverage[key];
            const rate = key.endsWith("_per_second");
            const reading = key === "cpu_millicores" ? formatCpu(value) : formatBytes(value);
            return (
              <article className="resource-monitor-card" key={key}>
                <h3 className="text-sm font-medium text-zinc-700">{label}</h3>
                <p className="mt-2 text-xl font-medium">
                  {reading}
                  {rate && value !== null && "/s"}
                </p>
                <p className="mt-1 text-xs text-zinc-600">
                  {coverage
                    ? `${coverage.complete_workloads}/${coverage.expected_workloads} workloads complete · ${coverage.measured_workloads} measured`
                    : "Coverage unavailable"}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <ZoneNodeMonitoring zoneId={zone.id} />
      <section className="mt-8" aria-labelledby="zone-history-title">
        <h2 id="zone-history-title" className="section-title">
          Resource history
        </h2>
        <div className="chart-card mt-3">
          <p className="text-sm text-zinc-600">Historical charts are pending integration.</p>
        </div>
      </section>
      <MonitoredWorkloads workloads={usage?.workloads ?? null} />
    </>
  );
}
