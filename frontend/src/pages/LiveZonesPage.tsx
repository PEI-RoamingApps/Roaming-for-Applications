import { Fragment, useEffect, useState } from "react";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { StatusLabel, type StatusTone } from "../components/StatusLabel";
import { ZoneDomains } from "../components/ZoneDomains";
import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import { formatCpu } from "../lib/liveMonitoring";
import {
  capacityDataStatus,
  capacityReason,
  displayStatus,
  memoryBytes,
  memoryFormatter,
  percentLabel,
  reservedPercent,
  resourceStatus,
  summarizeZoneCapacity,
  thresholdsText,
  warningThreshold,
  type CapacityTotals,
} from "../lib/zoneCapacity";
import type {
  MonitoringScope,
  ZoneCapacity,
  ZoneCapacityOverview,
  ZoneCapacityStatus,
} from "../types/monitoringApi";

// Words from docs/ui-principles.md §3.1 and colours from §6.2.
const capacityStatuses: Record<ZoneCapacityStatus, { label: string; tone: StatusTone }> = {
  ok: { label: "Normal", tone: "ok" },
  warning: { label: "Elevated", tone: "warning" },
  overloaded: { label: "Overloaded", tone: "error" },
  unknown: { label: "Capacity unavailable", tone: "neutral" },
};

// Most pressing first, so the summary answers "is any zone overloaded, and which?" (§1).
const summaryOrder: { status: ZoneCapacityStatus; count: string }[] = [
  { status: "overloaded", count: "overloaded" },
  { status: "warning", count: "elevated" },
  { status: "ok", count: "normal" },
  { status: "unknown", count: "unavailable" },
];

function partialText(summary: ReturnType<typeof summarizeZoneCapacity>): string {
  const parts = [
    summary.statuses.unknown > 0 &&
      `${summary.statuses.unknown} ${summary.statuses.unknown === 1 ? "zone" : "zones"} could not be read`,
    summary.partialZones > 0 &&
      `${summary.partialZones} ${summary.partialZones === 1 ? "zone is" : "zones are"} missing some nodes`,
  ].filter(Boolean);
  return parts.length ? ` Partial data: ${parts.join(" and ")}.` : "";
}

function CapacitySummary({
  zones,
  scopeZones,
  endpoint,
}: {
  zones: ZoneCapacity[];
  scopeZones: MonitoringScope["zones"];
  endpoint: MonitoringEndpoint<ZoneCapacityOverview>;
}) {
  const summary = summarizeZoneCapacity(zones);
  const byId = new Map(scopeZones.map((zone) => [zone.id.toLowerCase(), zone]));
  const reported = zones.filter((zone) => byId.has(zone.zone_id.toLowerCase())).length;
  const notReported = scopeZones.length - reported;

  return (
    <section className="mt-7" aria-labelledby="capacity-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="capacity-title" className="eyebrow-title">
          Zone capacity
        </h2>
        <MonitoringStatus
          label="zone capacity"
          endpoint={endpoint}
          usageStatus={capacityDataStatus(zones)}
        />
      </div>
      <ul className="capacity-status-list mt-3">
        {summaryOrder.map(({ status, count }) => {
          const group = zones.filter((zone) => displayStatus(zone) === status);
          if (status === "unknown" && group.length === 0) return null;
          return (
            <li key={status}>
              <StatusLabel
                label={`${group.length} ${count}`}
                tone={capacityStatuses[status].tone}
              />
              {status !== "ok" &&
                group.map((zone, index) => {
                  const scopeZone = byId.get(zone.zone_id.toLowerCase());
                  return (
                    <Fragment key={zone.zone_id}>
                      {index === 0 ? ": " : ", "}
                      <a href={`#/zones/${scopeZone?.id ?? zone.zone_id}`} className="text-link">
                        {scopeZone?.name ?? zone.zone_name}
                      </a>
                    </Fragment>
                  );
                })}
            </li>
          );
        })}
        {notReported > 0 && <li className="text-zinc-600">{notReported} not reported</li>}
      </ul>
      <p className="mt-2 text-xs text-zinc-600">
        Reserved is what running workloads requested from Kubernetes; available is allocatable minus
        reserved, what new workloads can still reserve. {thresholdsText(zones)} Node badges in zone
        details compare used with capacity instead.
        {partialText(summary)}
      </p>
    </section>
  );
}

function CapacityBar({
  label,
  resource,
  format,
  zone,
}: {
  label: string;
  resource: CapacityTotals;
  format: (value: number) => string;
  zone: ZoneCapacity;
}) {
  const percent = reservedPercent(resource);
  const tone = capacityStatuses[resourceStatus(resource, zone)].tone;
  return (
    <div>
      <p className="flex flex-wrap justify-between gap-x-2 text-xs text-zinc-600">
        <span className="font-medium text-zinc-900">
          {label}
          {percent !== null && ` · ${percentLabel(percent)}`}
        </span>
        <span>
          {format(resource.allocated)} of {format(resource.total)} reserved ·{" "}
          {format(resource.available)} available
        </span>
      </p>
      <div className="capacity-bar mt-1.5" aria-hidden="true">
        <div
          className={`capacity-bar-fill capacity-bar-fill-${tone}`}
          style={{ inlineSize: `${Math.min(percent ?? 0, 100)}%` }}
        />
        {[warningThreshold(zone), zone.overloaded_threshold].map(
          (share) =>
            share != null && (
              <span
                key={share}
                className="capacity-bar-marker"
                style={{ insetInlineStart: `${share * 100}%` }}
              />
            ),
        )}
      </div>
    </div>
  );
}

function ZoneCapacityBlock({
  capacity,
  state,
}: {
  capacity: ZoneCapacity | undefined;
  state: string;
}) {
  if (!capacity)
    return (
      <p className="live-zone-capacity-note text-sm text-zinc-600">
        {state === "active"
          ? "Capacity not reported for this zone."
          : "Capacity is reported for active zones only."}
      </p>
    );
  const status = capacityStatuses[displayStatus(capacity)];
  const reason = capacityReason(capacity.reason);
  // A zone with no counted node has no figures to show, only why (§5.1).
  if (capacity.status === "unknown")
    return (
      <p className="live-zone-capacity-note text-sm text-zinc-600">
        <StatusLabel label={status.label} tone={status.tone} />{" "}
        {reason && <span className="ml-1">{reason[0].toUpperCase() + reason.slice(1)}.</span>}
      </p>
    );
  const memory = memoryBytes(capacity.memory_mb);
  const formatMemory = memoryFormatter([memory.total, memory.allocated, memory.available]);
  return (
    <div className="live-zone-capacity">
      <p className="text-sm">
        <StatusLabel label={status.label} tone={status.tone} />{" "}
        <span className="ml-1 text-zinc-600">
          {percentLabel(capacity.utilization * 100)} reserved
        </span>
      </p>
      <CapacityBar
        label="CPU"
        resource={capacity.cpu_millicores}
        format={formatCpu}
        zone={capacity}
      />
      <CapacityBar label="Memory" resource={memory} format={formatMemory} zone={capacity} />
      {!capacity.complete && (
        <p className="live-zone-capacity-note text-xs text-zinc-600">
          <span className="status-label data-status-warning">
            <span aria-hidden="true">◐</span> Partial data
          </span>{" "}
          based on {capacity.nodes_counted} of {capacity.nodes_reported} nodes
          {reason && ` because ${reason}`}.
        </p>
      )}
    </div>
  );
}

export function LiveZonesPage({
  scope,
  capacity,
}: {
  scope: MonitoringEndpoint<MonitoringScope>;
  capacity: MonitoringEndpoint<ZoneCapacityOverview>;
}) {
  const [search, setSearch] = useState("");
  const [lifecycle, setLifecycle] = useState("");
  const [capacityStatus, setCapacityStatus] = useState("");
  const zones = scope.data?.zones;
  const capacities = capacity.data?.zones;
  const hasCapacity = !!capacities?.length;
  const capacityByZone = new Map(capacities?.map((item) => [item.zone_id.toLowerCase(), item]));
  const capacityKey = (zoneId: string) => {
    const entry = capacityByZone.get(zoneId.toLowerCase());
    return entry ? displayStatus(entry) : "missing";
  };
  // A filter the user can no longer see must not come back on its own after a failed refresh.
  useEffect(() => {
    if (!hasCapacity) setCapacityStatus("");
  }, [hasCapacity]);
  const states = [...new Set(zones?.map((zone) => zone.state))].sort();
  const term = search.trim().toLowerCase();
  const visible = zones
    ?.filter(
      (zone) =>
        (lifecycle === "" || zone.state === lifecycle) &&
        // The filter only applies while capacity is on screen, so a failed refresh hides nothing.
        (capacityStatus === "" || !hasCapacity || capacityKey(zone.id) === capacityStatus) &&
        (zone.name.toLowerCase().includes(term) || zone.id.toLowerCase().includes(term)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <header
        className="page-header"
        aria-labelledby="zones-title"
      >
        <div>
          <h1
            id="zones-title"
            className="page-title"
          >
            Availability Zones
          </h1>
          {zones && (
            <p className="mt-2 text-sm text-zinc-600">
              {zones.length.toLocaleString()} {zones.length === 1 ? "zone" : "zones"}
            </p>
          )}
          <MonitoringStatus label="zone scope" endpoint={scope} />
          {/* Once the summary shows, its own section carries the capacity status. */}
          {!hasCapacity && <MonitoringStatus label="zone capacity" endpoint={capacity} />}
          {capacity.data && !hasCapacity && (
            <p className="mt-1 text-sm text-zinc-600">
              No zone capacity reported. Capacity is reported for active zones only.
            </p>
          )}
        </div>
        <button
          type="button"
          className="secondary-button"
          aria-label="Refresh zones"
          disabled={scope.checking || scope.loading || scope.refreshing}
          onClick={() => {
            scope.refresh();
            capacity.refresh();
          }}
        >
          Refresh
        </button>
      </header>

      {hasCapacity && capacities && zones && (
        <CapacitySummary zones={capacities} scopeZones={zones} endpoint={capacity} />
      )}

      {zones && (
        <section className="mt-8 pb-10" aria-labelledby="local-zones-heading">
          <h2 id="local-zones-heading" className="section-title">
            Local Availability Zones
          </h2>
          {zones.length === 0 ? (
            <p className="empty-table mt-3">No local Availability Zones were reported.</p>
          ) : (
            <>
              <div className={`zone-filters mt-3 ${hasCapacity ? "zone-filters-capacity" : ""}`}>
                <label>
                  Search zones
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name or UUID"
                  />
                </label>
                <label>
                  Status
                  <select value={lifecycle} onChange={(event) => setLifecycle(event.target.value)}>
                    <option value="">All states</option>
                    {lifecycle && !states.includes(lifecycle) && (
                      <option value={lifecycle}>{lifecycle}</option>
                    )}
                    {states.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>
                </label>
                {hasCapacity && (
                  <label>
                    Capacity status
                    <select
                      value={capacityStatus}
                      onChange={(event) => setCapacityStatus(event.target.value)}
                    >
                      <option value="">All capacity statuses</option>
                      {(Object.keys(capacityStatuses) as ZoneCapacityStatus[]).map((key) => (
                        <option key={key} value={key}>
                          {capacityStatuses[key].label}
                        </option>
                      ))}
                      <option value="missing">Not reported</option>
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setSearch("");
                    setLifecycle("");
                    setCapacityStatus("");
                  }}
                >
                  Reset filters
                </button>
              </div>
              {(search || lifecycle || capacityStatus) && (
                <p className="mt-3 text-sm text-zinc-600" role="status">
                  {visible?.length ?? 0} of {zones.length} zones
                </p>
              )}
              {visible?.length === 0 ? (
                <p className="empty-table">No Availability Zones match these filters.</p>
              ) : (
                <div className="zone-grid live-zone-list mt-3">
                  {visible?.map((zone) => (
                    <article
                      className="zone-card live-zone-row"
                      key={zone.id}
                      aria-labelledby={`zone-${zone.id}`}
                    >
                      <div>
                        <h3 id={`zone-${zone.id}`}>
                          <a
                            href={`#/zones/${zone.id}`}
                            className="zone-name-link"
                            aria-label={`View details for ${zone.name}`}
                          >
                            {zone.name}
                          </a>
                        </h3>
                        <details className="identifier-disclosure">
                          <summary>Zone ID</summary>
                          <code>{zone.id}</code>
                        </details>
                      </div>
                      <p className="text-sm text-zinc-600">
                        Status <span className="font-medium capitalize text-zinc-900">{zone.state}</span>
                      </p>
                      <div>
                        <h4 className="mb-1 text-xs font-medium text-zinc-600">Associated domains</h4>
                        <ZoneDomains domains={zone.domains} />
                      </div>
                      {hasCapacity && (
                        <ZoneCapacityBlock
                          capacity={capacityByZone.get(zone.id.toLowerCase())}
                          state={zone.state}
                        />
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
