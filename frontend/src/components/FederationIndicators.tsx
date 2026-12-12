import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import { federationCount } from "../lib/federationMonitoring";
import type { FederationMonitoringInventory } from "../types/monitoringApi";
import { MonitoringStatus } from "./MonitoringStatus";

export function FederationIndicators({
  endpoint,
  incoming,
  overview = false,
}: {
  endpoint: MonitoringEndpoint<FederationMonitoringInventory>;
  incoming?: number | string;
  overview?: boolean;
}) {
  const inventory = endpoint.error ? null : endpoint.data;
  const counts = [
    [
      "Registered partners",
      inventory && federationCount(inventory.partners.length, inventory.partners_complete),
    ],
    [
      "Active registrations",
      inventory &&
        federationCount(
          inventory.partners.filter(({ status }) => status === "active").length,
          inventory.partners_complete,
        ),
    ],
    [
      "Confirmed outgoing active instances",
      inventory &&
        federationCount(
          inventory.outgoing.filter(({ state }) => state === "active").length,
          inventory.outgoing_complete,
        ),
    ],
  ];
  if (incoming !== undefined) counts.push(["Confirmed incoming monitored instances", incoming]);

  return (
    <section className="mt-8" aria-labelledby="federation-indicators">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="federation-indicators" className="section-title">
          Federation inventory
        </h2>
        {overview && (
          <a className="text-button" href="#/federation">
            View federation monitoring
          </a>
        )}
      </div>
      {(inventory?.partners_complete === false || inventory?.outgoing_complete === false) && (
        <p role="status" className="mt-2 text-sm text-amber-900">
          Federation inventory is partial.
          {!!inventory.outgoing_conflicts &&
            ` ${inventory.outgoing_conflicts} conflicting outgoing records or identities were excluded.`}
        </p>
      )}
      <MonitoringStatus label="federation inventory" endpoint={endpoint} />
      <dl className="metric-summary mt-3">
        {counts.map(([label, count]) => (
          <div key={label}>
            <dt className="metric-title">{label}</dt>
            <dd className={count === null || count === "Unavailable" ? "metric-value metric-unavailable" : "metric-value"}>{count ?? "Unavailable"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-zinc-600">
        {overview
          ? "Partner status is recorded by the registry. Open Federation for each partner's federation status."
          : "Counts come from the registry. Federation status and health checks are listed per partner below."}
      </p>
    </section>
  );
}
