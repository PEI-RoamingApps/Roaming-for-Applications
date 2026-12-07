import { formatBytes, formatCpu } from "../lib/liveMonitoring";
import type { CurrentWorkload } from "../types/monitoringApi";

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

function WorkloadMetric({
  row,
  metric,
}: {
  row: CurrentWorkload;
  metric: "cpu_millicores" | "memory_bytes";
}) {
  const { sample } = row;
  if (!sample) return <td>No sample</td>;

  const detail = sample.metric_details?.[metric];
  const coverage = sample.metric_coverage?.[metric];
  const value = sample[metric];
  const unavailable =
    sample.status === "unavailable" ||
    detail?.status === "unavailable" ||
    coverage?.measured_pods === 0;
  const incompleteCoverage =
    coverage && (coverage.complete_pods == null || coverage.complete_pods < coverage.expected_pods);
  const provisional =
    !!row.reason ||
    detail?.status === "incomplete" ||
    incompleteCoverage ||
    (sample.status === "partial" && !coverage && detail?.status !== "available");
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
          {provisional
            ? "Provisional reading"
            : detail?.status === "available"
              ? "Available"
              : "Reported reading"}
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

export function MonitoredWorkloads({ workloads }: { workloads: CurrentWorkload[] | null }) {
  return (
    <section className="mt-8 pb-10" aria-labelledby="workloads-title">
      <h2 id="workloads-title" className="section-title">
        Monitored workloads
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Reported capability and service instance identifiers with their CPU and memory samples.
      </p>
      {!workloads ? (
        <p className="mt-4 text-sm text-zinc-600">Workload inventory unavailable.</p>
      ) : workloads.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600">No monitored workloads were returned.</p>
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
                <th scope="col">Capability instance ID</th>
                <th scope="col">Service instance ID</th>
                <th scope="col">Sample status and time</th>
                <th scope="col">CPU sample</th>
                <th scope="col">Memory sample</th>
              </tr>
            </thead>
            <tbody>
              {workloads.map((row) => (
                <tr key={row.capability_instance_id}>
                  <th scope="row" className="font-mono text-xs">
                    {row.capability_instance_id}
                  </th>
                  <td className="font-mono text-xs">{row.service_instance_id}</td>
                  <td>
                    <span className="capitalize">{row.sample?.status ?? "Unavailable"}</span>
                    {row.reason && (
                      <div className="text-xs text-zinc-600">{labelReason(row.reason)}</div>
                    )}
                    {row.sample?.reason && (
                      <div className="text-xs text-zinc-600">{labelReason(row.sample.reason)}</div>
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
                  <WorkloadMetric row={row} metric="cpu_millicores" />
                  <WorkloadMetric row={row} metric="memory_bytes" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
