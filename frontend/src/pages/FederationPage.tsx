import type { ReactNode } from "react";
import { UtcTime } from "../components/UtcTime";
import { FederationIndicators } from "../components/FederationIndicators";
import {
  ExpiryLabel,
  FederationStatusLabel,
  HealthCheckLabel,
} from "../components/FederationStatusLabel";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { useMonitoringEndpoint, type MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  inventoryMetricKeys,
  inventoryMetrics,
  workloadMetricCoverage,
} from "../lib/applicationInventory";
import {
  federationCount,
  federationPartners,
  summarizeIncomingFederation,
} from "../lib/federationMonitoring";
import type { PartnerFederation } from "../lib/federationApi";
import { formatBytes, formatCpu, isAmbiguousScope, loadOperatorUsage } from "../lib/liveMonitoring";
import type { FederationMonitoringInventory, MonitoringScope } from "../types/monitoringApi";

function Table({
  title,
  headings,
  children,
  numeric = false,
}: {
  title: string;
  headings: string[];
  children: ReactNode;
  /** Right-aligns every column after the first (docs/ui-principles.md §4.3). */
  numeric?: boolean;
}) {
  return (
    <div className="table-shell mt-3" role="region" aria-label={title} tabIndex={0}>
      <table className={`data-table federation-table${numeric ? " numeric-columns" : ""}`}>
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            {headings.map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Timestamp({ value }: { value: string }) {
  return <UtcTime value={value} />;
}

export function FederationPage({
  scope,
  federation,
  states,
}: {
  scope: MonitoringEndpoint<MonitoringScope>;
  federation: MonitoringEndpoint<FederationMonitoringInventory>;
  states: MonitoringEndpoint<PartnerFederation[]>;
}) {
  const providerId = isAmbiguousScope(scope.data) ? undefined : scope.data?.provider_id;
  const usage = useMonitoringEndpoint(
    providerId ? `federation-usage:${providerId}` : null,
    loadOperatorUsage,
  );
  const local =
    providerId && usage.data?.dimension_id === providerId && !usage.error ? usage.data : null;
  const inventory = federation.error ? null : federation.data;
  const partners = federationPartners(inventory);
  const federations = new Map(states.data?.map((item) => [item.partner.id.toLowerCase(), item]));
  // The federation status read lists the same registry, so it stands in when the inventory fails.
  const registry = inventory?.partners ?? states.data?.map((item) => item.partner) ?? null;
  const registryComplete = inventory?.partners_complete ?? true;
  const incoming = local && summarizeIncomingFederation(local, inventory);
  const incomingCount = incoming
    ? federationCount(incoming.incoming.length, incoming.unknown.length === 0)
    : "Unavailable";

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Federation Monitoring</h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            Partner registry and federation status, locally monitored incoming deployments, and
            recorded outgoing instances.
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={scope.checking || federation.checking || usage.checking || states.checking}
          onClick={() => {
            scope.refresh();
            federation.refresh();
            usage.refresh();
            states.refresh();
          }}
        >
          Refresh
        </button>
      </header>
      {!providerId && <MonitoringStatus label="operator scope" endpoint={scope} />}
      {isAmbiguousScope(scope.data) && (
        <p role="status" className="mt-2 text-sm">
          Local operator identity is ambiguous.
        </p>
      )}
      <FederationIndicators endpoint={federation} incoming={incomingCount} />

      <section className="mt-8" aria-labelledby="partners-title">
        <h2 id="partners-title" className="section-title">
          Registered partners
        </h2>
        <MonitoringStatus label="federation status" endpoint={states} />
        {!registry ? (
          <p className="mt-2 text-sm">Partner registry unavailable.</p>
        ) : registry.length === 0 ? (
          <p className="mt-2 text-sm">
            {registryComplete
              ? "No registered partners."
              : "No partners in the partial registry view."}
          </p>
        ) : (
          <Table
            title="Registered partners"
            headings={[
              "Partner",
              "MCC/MNC",
              "Registry status",
              "Federation",
              "Valid until",
              "Last health check",
            ]}
          >
            {registry.map((partner) => {
              const state = federations.get(partner.id.toLowerCase());
              return (
                <tr key={partner.id}>
                  <th scope="row">
                    <a className="text-link" href={`#/federation/${partner.id}`}>
                      {partner.name || "Name unavailable"}
                    </a>
                    <details className="identifier-disclosure">
                      <summary>Partner ID</summary>
                      <code>{partner.id}</code>
                    </details>
                  </th>
                  <td>{partner.mcc_mnc}</td>
                  <td className="capitalize">{partner.status}</td>
                  <td>{state ? <FederationStatusLabel status={state.status} /> : "Unavailable"}</td>
                  <td>{state ? <ExpiryLabel federation={state} /> : "Unavailable"}</td>
                  <td>{state ? <HealthCheckLabel federation={state} /> : "Unavailable"}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>

      <section className="mt-8" aria-labelledby="incoming-title">
        <h2 id="incoming-title" className="section-title">
          Incoming monitored instances
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          This list covers workloads in local monitoring scope.
        </p>
        <MonitoringStatus label="local workload usage" endpoint={usage} />
        {usage.data && providerId && usage.data.dimension_id !== providerId && (
          <p role="status" className="mt-2 text-sm">
            Usage provider differs from the reported monitoring scope.
          </p>
        )}
        {!incoming ? (
          <p className="mt-2 text-sm">Incoming monitoring inventory unavailable.</p>
        ) : incoming.incoming.length === 0 ? (
          <p className="mt-2 text-sm">No incoming instances confirmed among monitored workloads.</p>
        ) : (
          <Table
            title="Incoming monitored instances"
            headings={["Service instance", "Partner", "Service state", "Local zone"]}
          >
            {incoming.incoming.map(({ id, zoneId, inventory: record, partner, issue }) => (
              <tr key={id}>
                <th scope="row">
                  {record?.service_instance_ref || "Reference unavailable"}
                  <details className="identifier-disclosure">
                    <summary>Instance and specification IDs</summary>
                    <div>{id}</div>
                    <div>{record?.service_specification_id}</div>
                  </details>
                </th>
                <td>
                  {partner ? partner.name || "Name unavailable" : issue}
                  <div className="text-xs text-zinc-600">{record?.federation_partner_ref}</div>
                </td>
                <td className="capitalize">{record?.service_instance_state ?? "Unknown"}</td>
                <td>{scope.data?.zones.find(({ id: zone }) => zone === zoneId)?.name ?? zoneId}</td>
              </tr>
            ))}
          </Table>
        )}
        {!!incoming?.unknown.length && (
          <details className="mt-3 text-sm text-zinc-700">
            <summary>
              {incoming.unknown.length} monitored service{" "}
              {incoming.unknown.length === 1 ? "instance" : "instances"} with unknown or conflicting
              origin
            </summary>
            <ul className="mt-2 space-y-1">
              {incoming.unknown.map(({ id, inventory: record }) => (
                <li className="break-all" key={id}>
                  {record?.service_instance_ref && `${record.service_instance_ref} · `}
                  {id}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="mt-8" aria-labelledby="incoming-usage-title">
        <h2 id="incoming-usage-title" className="section-title">
          Local usage by incoming partner
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Verified measurements for attributed local workloads. Each metric requires complete
          coverage of those workloads.
        </p>
        {!incoming || !inventory ? (
          <p className="mt-2 text-sm">Incoming partner usage unavailable.</p>
        ) : incoming.usageByPartner.length === 0 ? (
          <p className="mt-2 text-sm">
            No monitored workloads could be attributed to a registered partner.
          </p>
        ) : (
          <Table
            title="Local usage by incoming partner"
            numeric
            headings={[
              "Partner",
              "Monitored instances",
              ...inventoryMetricKeys.map((key) => inventoryMetrics[key]),
            ]}
          >
            {incoming.usageByPartner.map(({ partner, instances, workloads }) => (
              <tr key={partner.id}>
                <th scope="row">{partner.name || partner.mcc_mnc}</th>
                <td>{instances}</td>
                {inventoryMetricKeys.map((key) => {
                  const { total, measured, complete } = workloadMetricCoverage(workloads, key);
                  return (
                    <td key={key}>
                      {key === "cpu_millicores" ? formatCpu(total) : formatBytes(total)}
                      <div className="text-xs text-zinc-600">
                        {complete}/{workloads.length} workloads complete · {measured} measured
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section className="mt-8 pb-10" aria-labelledby="outgoing-title">
        <h2 id="outgoing-title" className="section-title">
          Outgoing instances
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Status is recorded by the federation registry. Remote resource measurements are
          unavailable.
        </p>
        {!inventory ? (
          <p className="mt-2 text-sm">Outgoing inventory unavailable.</p>
        ) : inventory.outgoing.length === 0 ? (
          <p className="mt-2 text-sm">
            {inventory.outgoing_complete
              ? "No recorded outgoing instances."
              : "No outgoing instances confirmed in the partial inventory."}
          </p>
        ) : (
          <Table
            title="Outgoing instances"
            headings={["Instance", "Partner", "Status", "Created", "Updated"]}
          >
            {inventory.outgoing.map((row) => {
              const partner = partners.get(row.partner_op_id.toLowerCase());
              return (
                <tr key={row.service_instance_id}>
                  <th scope="row">
                    <details className="identifier-disclosure">
                      <summary>Instance identifiers</summary>
                      <div>Instance {row.service_instance_id}</div>
                      <div>Specification {row.service_specification_id}</div>
                      <div>Provider {row.app_provider_id}</div>
                      <div>Zone {row.zone_id}</div>
                    </details>
                  </th>
                  <td>
                    {partner ? (
                      partner.name || partner.mcc_mnc
                    ) : (
                      <>
                        Unresolved partner
                        <details className="identifier-disclosure">
                          <summary>Partner ID</summary>
                          <code>{row.partner_op_id}</code>
                        </details>
                      </>
                    )}
                  </td>
                  <td className="capitalize">{row.state}</td>
                  <td>
                    <Timestamp value={row.created_at} />
                  </td>
                  <td>
                    <Timestamp value={row.updated_at} />
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>
    </>
  );
}
