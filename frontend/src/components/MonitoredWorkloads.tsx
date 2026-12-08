import { useState } from "react";
import {
  compareVerifiedUsage,
  inventoryMetricKeys,
  inventoryMetrics,
  verifiedWorkloadMetric,
  type InventoryMetric,
} from "../lib/applicationInventory";
import { formatBytes, formatCpu } from "../lib/liveMonitoring";
import type { CurrentWorkload, WorkloadOrigin } from "../types/monitoringApi";

const origins: Record<WorkloadOrigin, string> = {
  local: "Locally originated",
  incoming_federated: "Incoming federated",
  unknown: "Unknown origin",
};

const reasons: Partial<Record<string, string>> = {
  ambiguous_workload_identity: "Ambiguous workload identity. Excluded from operator totals.",
  workload_identity_unavailable: "Workload identity unavailable.",
  control_path_unavailable: "Monitoring control path unavailable.",
  adapter_does_not_support_metrics: "The adapter does not report metrics.",
  collection_failed: "Measurement collection failed.",
  prometheus_collection_failed: "Prometheus collection failed.",
  incomplete_prometheus_measurements: "Some Prometheus measurements are incomplete.",
  no_prometheus_measurements: "No Prometheus measurements are available.",
  no_running_pods: "No running pods were reported.",
  missing_pod_samples: "Some pods have no samples.",
};

function labelReason(reason: string) {
  return Object.hasOwn(reasons, reason)
    ? reasons[reason]
    : "Monitoring reported a collection or attribution issue.";
}

function MeasurementTime({ label, value }: { label: string; value: string }) {
  return (
    <div>
      {label} <time dateTime={value}>{new Date(value).toLocaleString()}</time>
    </div>
  );
}

function WorkloadMetric({ row, metric }: { row: CurrentWorkload; metric: InventoryMetric }) {
  const { sample } = row;
  if (!sample) return <td>No sample</td>;

  const detail = sample.metric_details?.[metric];
  const coverage = sample.metric_coverage?.[metric];
  const value = sample[metric];
  const unavailable =
    sample.status === "unavailable" ||
    detail?.status === "unavailable" ||
    coverage?.measured_pods === 0;
  const format = metric === "cpu_millicores" ? formatCpu : formatBytes;
  const label =
    unavailable || value === null
      ? "Unavailable"
      : value === undefined
        ? "Not reported"
        : format(value);
  const podTimes = sample.pods?.flatMap((pod) => {
    const time = pod.metric_details?.[metric]?.prometheus_sample_at;
    return time ? [{ name: pod.name, time }] : [];
  });

  return (
    <td>
      <span className="font-medium">{label}</span>
      {!unavailable && value != null && (
        <div className="text-xs text-zinc-600">
          {verifiedWorkloadMetric(row, metric) === null
            ? "Provisional reading"
            : "Verified reading"}
        </div>
      )}
      {detail?.reason && <div className="text-xs text-zinc-600">{labelReason(detail.reason)}</div>}
      {coverage && (
        <div className="text-xs text-zinc-600">
          {coverage.measured_pods}/{coverage.expected_pods} pods measured ·{" "}
          {coverage.complete_pods ?? "—"}/{coverage.expected_pods} complete
        </div>
      )}
      <div className="text-xs text-zinc-600">
        {detail?.prometheus_sample_at && (
          <MeasurementTime label="Metric sample" value={detail.prometheus_sample_at} />
        )}
        {!!podTimes?.length && (
          <details>
            <summary>Pod metric sample times</summary>
            {podTimes.map(({ name, time }) => (
              <MeasurementTime key={name} label={name} value={time} />
            ))}
          </details>
        )}
      </div>
    </td>
  );
}

function workloadName({ inventory }: CurrentWorkload) {
  return inventory?.capability_ref || "Workload";
}

function WorkloadIdentity({ row }: { row: CurrentWorkload }) {
  const { inventory } = row;
  const { application } = inventory ?? {};
  return (
    <th scope="row">
      <div>{workloadName(row)}</div>
      {inventory && (
        <div className="text-xs text-zinc-600">
          {application
            ? `Application · ${application.name || "Name unavailable"}`
            : `Service specification · ${inventory.service_specification_name || "Name unavailable"}`}
          {inventory.service_specification_version &&
            ` · ${inventory.service_specification_version}`}
        </div>
      )}
      <details className="mt-1 text-xs text-zinc-600">
        <summary>Identifiers</summary>
        <dl className="break-all font-normal">
          <dt>Capability instance ID</dt>
          <dd>{row.capability_instance_id}</dd>
          <dt>Service instance ID</dt>
          <dd>{row.service_instance_id}</dd>
          {inventory && (
            <>
              <dt>Service specification ID</dt>
              <dd>{inventory.service_specification_id}</dd>
            </>
          )}
          {application && (
            <>
              <dt>Application registration ID</dt>
              <dd>{application.app_registration_id}</dd>
              <dt>Application ID</dt>
              <dd>{application.app_id}</dd>
            </>
          )}
        </dl>
      </details>
    </th>
  );
}

export function MonitoredWorkloads({ workloads }: { workloads: CurrentWorkload[] | null }) {
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState("");
  const [lifecycle, setLifecycle] = useState("");
  const [sort, setSort] = useState("");
  const search = query.trim().toLowerCase();
  const states = [
    ...new Set(workloads?.map((row) => row.inventory?.service_instance_state ?? "unknown")),
  ].sort();
  const visible = workloads?.filter((row) => {
    const { inventory } = row;
    return (
      (!origin || origin === (inventory?.origin ?? "unknown")) &&
      (!lifecycle || lifecycle === (inventory?.service_instance_state ?? "unknown")) &&
      (!search ||
        [
          row.capability_instance_id,
          row.service_instance_id,
          inventory?.service_specification_id,
          inventory?.service_specification_name,
          inventory?.service_instance_ref,
          inventory?.capability_ref,
          inventory?.app_provider_id,
          inventory?.federation_partner_ref,
          inventory?.application?.name,
          inventory?.application?.app_id,
          inventory?.application?.app_registration_id,
        ].some((value) => value?.toLowerCase().includes(search)))
    );
  });
  if (sort === "name") visible?.sort((a, b) => workloadName(a).localeCompare(workloadName(b)));
  const sortMetric = inventoryMetricKeys.find((metric) => metric === sort);
  if (sortMetric)
    visible?.sort((a, b) =>
      compareVerifiedUsage(
        verifiedWorkloadMetric(a, sortMetric),
        verifiedWorkloadMetric(b, sortMetric),
      ),
    );

  return (
    <section className="mt-8 pb-10" aria-labelledby="workloads-title">
      <h2 id="workloads-title" className="section-title">
        Monitored workloads
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Service and capability inventory with measurement coverage.
      </p>
      {!workloads ? (
        <p className="mt-4 text-sm text-zinc-600">Workload inventory unavailable.</p>
      ) : workloads.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600">No monitored workloads were returned.</p>
      ) : (
        <>
          <div className="workload-filters mt-4 sm:grid-cols-2 xl:grid-cols-4">
            <label>
              Search workloads
              <input
                type="search"
                className="min-h-11 rounded-lg border border-zinc-300 bg-white px-3"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label>
              Origin
              <select value={origin} onChange={(event) => setOrigin(event.target.value)}>
                <option value="">All origins</option>
                {Object.entries(origins).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Service state
              <select value={lifecycle} onChange={(event) => setLifecycle(event.target.value)}>
                <option value="">All states</option>
                {states.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort workloads
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="">Reported order</option>
                <option value="name">Workload name</option>
                {inventoryMetricKeys.map((metric) => (
                  <option key={metric} value={metric}>
                    Verified {inventoryMetrics[metric]} usage
                  </option>
                ))}
              </select>
            </label>
          </div>
          {visible?.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">No workloads match these filters.</p>
          ) : (
            <div
              className="table-shell mt-4"
              tabIndex={0}
              role="region"
              aria-label="Monitored workloads table"
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Workload</th>
                    <th scope="col">Service instance and provider</th>
                    <th scope="col">Origin</th>
                    <th scope="col">Sample status and time</th>
                    <th scope="col">CPU sample</th>
                    <th scope="col">Memory sample</th>
                    <th scope="col">Ephemeral storage sample</th>
                  </tr>
                </thead>
                <tbody>
                  {visible?.map((row) => (
                    <tr key={row.capability_instance_id}>
                      <WorkloadIdentity row={row} />
                      <td>
                        <div>{row.inventory?.service_instance_ref || "Reference unavailable"}</div>
                        <div className="text-xs text-zinc-600">
                          Service {row.inventory?.service_instance_state ?? "state unknown"} ·
                          Capability {row.inventory?.capability_state ?? "state unknown"}
                        </div>
                        <div className="break-all text-xs text-zinc-600">
                          Provider {row.inventory?.app_provider_id || "unavailable"}
                        </div>
                      </td>
                      <td>
                        {origins[row.inventory?.origin ?? "unknown"]}
                        {row.inventory?.federation_partner_ref && (
                          <div className="break-all text-xs text-zinc-600">
                            Partner {row.inventory.federation_partner_ref}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="capitalize">{row.sample?.status ?? "Unavailable"}</span>
                        {row.reason && (
                          <div className="text-xs text-zinc-600">{labelReason(row.reason)}</div>
                        )}
                        {row.sample?.reason && (
                          <div className="text-xs text-zinc-600">
                            {labelReason(row.sample.reason)}
                          </div>
                        )}
                        <div className="text-xs text-zinc-600">
                          {row.sample?.observed_at && (
                            <MeasurementTime label="Observed" value={row.sample.observed_at} />
                          )}
                          {row.sample?.evaluated_at && (
                            <MeasurementTime label="Evaluated" value={row.sample.evaluated_at} />
                          )}
                        </div>
                      </td>
                      {inventoryMetricKeys.map((metric) => (
                        <WorkloadMetric key={metric} row={row} metric={metric} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
