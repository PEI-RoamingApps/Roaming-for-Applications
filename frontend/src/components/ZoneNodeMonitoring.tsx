import { useState } from "react";
import { UtcTime } from "./UtcTime";
import { useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  formatBytes,
  formatCpu,
  loadZoneNodes,
  nodeAllocationEstimate,
  nodeCapacityUtilization,
  pressureThresholds,
  utilizationPressure,
} from "../lib/liveMonitoring";
import type { NodeConditionName, NodeUsage } from "../types/monitoringApi";
import { MonitoringStatus } from "./MonitoringStatus";

const collectionReasons: Record<string, string> = {
  control_path_selection_required:
    "This zone runs on more than one cluster. Choose a cluster to view its nodes.",
  no_active_compute_path: "This zone has no active cluster.",
  control_path_unavailable: "The selected cluster is unavailable. Try another cluster or refresh.",
  adapter_does_not_support_node_metrics: "This cluster does not report node measurements.",
  collection_failed: "Node measurements could not be collected. Refresh to try again.",
  no_nodes_reported: "The selected cluster reported no nodes.",
  no_usable_node_utilization: "No usable node usage measurements were reported.",
  incomplete_node_measurements: "Some node measurements are incomplete or unavailable.",
};

const cpuFields = [
  ["Used", "cpu_millicores"],
  ["Capacity", "cpu_capacity_millicores"],
  ["Allocatable", "cpu_allocatable_millicores"],
] as const;
const memoryFields = [
  ["Used", "memory_bytes"],
  ["Capacity", "memory_capacity_bytes"],
  ["Allocatable", "memory_allocatable_bytes"],
] as const;
const filesystemFields = [
  ["Capacity", "storage_capacity_bytes"],
  ["Used", "storage_used_bytes"],
  ["Free", "storage_free_bytes"],
  ["Available", "storage_available_bytes"],
] as const;
type NodeField = (typeof cpuFields | typeof memoryFields | typeof filesystemFields)[number][1];
const usageFields = new Set<NodeField>([
  "cpu_millicores",
  "memory_bytes",
  "storage_used_bytes",
  "storage_free_bytes",
  "storage_available_bytes",
]);
const percentFormat = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 });
const pressureLabels = {
  unknown: ["Utilization unknown", "bg-zinc-100 text-zinc-700"],
  normal: ["Normal utilization", "bg-emerald-50 text-emerald-900"],
  elevated: ["Elevated utilization", "bg-amber-50 text-amber-950"],
  high: ["High utilization", "bg-red-50 text-red-900"],
} as const;
const conditionLabels: Record<NodeConditionName, string> = {
  Ready: "Ready",
  MemoryPressure: "Memory pressure",
  DiskPressure: "Disk pressure",
  PIDPressure: "PID pressure",
};
const allocationReasons: Record<string, string> = {
  pod_inventory_access_denied: "Pod inventory access denied",
  accounting_budget_exhausted: "Pod accounting deadline reached",
  pod_inventory_limit_exceeded: "Pod inventory size limit reached",
  inconsistent_pod_inventory: "Pod inventory changed or was inconsistent",
  invalid_pod_inventory: "Pod inventory could not be validated",
  pod_inventory_failed: "Pod inventory collection failed",
};

function timestamp(value: string) {
  return <UtcTime value={value} />;
}

function CapacityPressure({ utilization }: { utilization: number | null }) {
  const [label, style] = pressureLabels[utilizationPressure(utilization)];
  return (
    <div>
      <dt className="text-xs text-zinc-600">Used / capacity</dt>
      <dd>{utilization === null ? "Unavailable" : `${percentFormat.format(utilization)}%`}</dd>
      <dd>
        <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${style}`}>{label}</span>
        {utilization !== null && (
          <div className={`mt-1 h-1 w-20 overflow-hidden rounded-full ${style}`} aria-hidden="true">
            <div
              className="h-full bg-current"
              style={{ width: `${Math.min(100, utilization)}%` }}
            />
          </div>
        )}
        {utilization !== null && utilization > 100 && (
          <span className="text-xs text-zinc-600">Above reported capacity</span>
        )}
      </dd>
    </div>
  );
}

function AllocationMetrics({ node, type }: { node: NodeUsage; type: "cpu" | "memory" }) {
  const metric = node.allocation?.[type];
  const format = type === "cpu" ? formatCpu : formatBytes;
  const { ratio, headroom } = nodeAllocationEstimate(node, type);
  return (
    <>
      <div>
        <dt className="text-xs text-zinc-600">Reserved (Pod requests)</dt>
        <dd>{format(metric?.pod_spec_requests ?? null)}</dd>
        {metric && (
          <dd className="text-xs text-zinc-600">
            {metric.accounted_pods}/{metric.scheduled_pods} scheduled pods accounted for
            {metric.unsupported_pods > 0 && ` · ${metric.unsupported_pods} unsupported`}
          </dd>
        )}
      </div>
      <div>
        <dt className="text-xs text-zinc-600">Limits (sum of container limits)</dt>
        <dd>{format(metric?.configured_container_limit_sum ?? null)}</dd>
        {metric && (
          <dd className="text-xs text-zinc-600">
            {metric.containers_with_limit}/{metric.containers} containers with a finite limit
            {metric.invalid_container_limits > 0 && ` · ${metric.invalid_container_limits} invalid`}
            {metric.pods_with_pod_limit > 0 &&
              ` · ${metric.pods_with_pod_limit} pods with a separate pod-level limit`}
          </dd>
        )}
      </div>
      <div>
        <dt className="text-xs text-zinc-600">Reserved / allocatable</dt>
        <dd>{ratio === null ? "Unavailable" : `${percentFormat.format(ratio)}%`}</dd>
      </div>
      <div>
        <dt className="text-xs text-zinc-600">Available to reserve (estimate)</dt>
        <dd className={headroom !== null && headroom < 0 ? "text-red-900" : undefined}>
          {headroom === null
            ? format(null)
            : headroom < 0
              ? `−${format(-headroom)} · Overcommitted`
              : format(headroom)}
        </dd>
      </div>
    </>
  );
}

function NodeMetric({
  node,
  label,
  field,
  showSampleTime = false,
}: {
  node: NodeUsage;
  label: string;
  field: NodeField;
  showSampleTime?: boolean;
}) {
  const details = node.metric_details?.[field];
  const available =
    details?.status !== "unavailable" && (node.status !== "unavailable" || !usageFields.has(field));
  const value = available ? (node[field] ?? null) : null;
  const format = field.includes("millicores") ? formatCpu : formatBytes;
  return (
    <div>
      <dt className="text-xs text-zinc-600">{label}</dt>
      <dd>
        {format(value)}
        {value !== null && details?.status === "incomplete" && (
          <span className="text-xs text-zinc-600"> · Incomplete</span>
        )}
        {showSampleTime && details?.prometheus_sample_at && (
          <div className="text-xs text-zinc-600">
            Sample {timestamp(details.prometheus_sample_at)}
          </div>
        )}
      </dd>
    </div>
  );
}

function NodeResources({ node, type }: { node: NodeUsage; type: "cpu" | "memory" }) {
  const fields = type === "cpu" ? cpuFields : memoryFields;
  const utilization = nodeCapacityUtilization(node, type);
  return (
    <>
      <dl className="space-y-2">
        <CapacityPressure utilization={utilization} />
        {fields.map(([label, field]) => (
          <NodeMetric key={field} node={node} label={label} field={field} />
        ))}
      </dl>
      <details className="cell-disclosure mt-2">
        <summary>Reservations and sample times</summary>
        <dl className="mt-2 space-y-2">
          <AllocationMetrics node={node} type={type} />
          {fields.map(([label, field]) =>
            node.metric_details?.[field]?.prometheus_sample_at ? (
              <div key={field}>
                <dt className="text-xs text-zinc-600">{label} sample</dt>
                <dd className="text-xs">
                  {timestamp(node.metric_details[field]!.prometheus_sample_at!)}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      </details>
    </>
  );
}

function NodeTable({ nodes }: { nodes: NodeUsage[] }) {
  return (
    <div
      className="table-shell mt-3"
      tabIndex={0}
      role="region"
      aria-label="Infrastructure nodes table"
    >
      <table className="data-table">
        <caption className="sr-only">
          Measurements and capacity for nodes in the selected cluster
        </caption>
        <thead>
          <tr>
            <th scope="col">Node</th>
            <th scope="col">Status</th>
            <th scope="col">CPU</th>
            <th scope="col">Memory</th>
            <th scope="col">Node filesystem</th>
          </tr>
        </thead>
        <tbody>
          {nodes.map((node) => (
            <tr key={node.name}>
              <th scope="row" className="break-all font-medium">
                {node.name}
              </th>
              <td>
                <span className="capitalize">
                  {node.status === "available" ? "Measured" : node.status}
                </span>
                {(["MemoryPressure", "DiskPressure", "PIDPressure"] as const).map((name) =>
                  node.conditions?.[name]?.status === "True" ? (
                    <div key={name} className="data-status data-status-warning">
                      <span aria-hidden="true">▲</span> {conditionLabels[name]}
                    </div>
                  ) : null,
                )}
                {node.conditions?.Ready && node.conditions.Ready.status !== "True" && (
                  <div className="data-status data-status-warning">
                    <span aria-hidden="true">▲</span> Not ready
                  </div>
                )}
                <details className="cell-disclosure mt-2">
                  <summary>Details</summary>
                  <div className="mt-1 text-xs text-zinc-600">
                    {node.source && <div>Source {node.source}</div>}
                    {node.observed_at && <div>Observed {timestamp(node.observed_at)}</div>}
                    {node.evaluated_at && <div>Evaluated {timestamp(node.evaluated_at)}</div>}
                    {node.window && <div>Sample window {node.window}</div>}
                    {!node.observed_at && !node.evaluated_at && (
                      <div>Observation time unavailable</div>
                    )}
                    {node.allocation?.status === "available" ? (
                      <div className="mt-2">
                        Pod API snapshot{" "}
                        {node.allocation.observed_at && timestamp(node.allocation.observed_at)}
                      </div>
                    ) : (
                      <div className="mt-2">
                        Pod allocation unavailable
                        {node.allocation?.reason &&
                          Object.hasOwn(allocationReasons, node.allocation.reason) &&
                          ` · ${allocationReasons[node.allocation.reason]}`}
                      </div>
                    )}
                    {node.conditions && Object.entries(node.conditions).length > 0 && (
                      <div className="mt-2">
                        <strong>Kubernetes conditions</strong>
                        {Object.entries(node.conditions).map(([name, condition]) => (
                          <div key={name}>
                            {conditionLabels[name as NodeConditionName]} {condition.status}
                            {condition.last_transition_at && (
                              <> · {timestamp(condition.last_transition_at)}</>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </details>
              </td>
              <td>
                <NodeResources node={node} type="cpu" />
              </td>
              <td>
                <NodeResources node={node} type="memory" />
              </td>
              <td>
                <dl className="space-y-2">
                  <CapacityPressure utilization={nodeCapacityUtilization(node, "filesystem")} />
                  {filesystemFields.map(([label, field]) => (
                    <NodeMetric key={field} node={node} label={label} field={field} />
                  ))}
                  <div>
                    <dt className="text-xs text-zinc-600">Mountpoint</dt>
                    <dd className="break-all">{node.storage_mountpoint ?? "Unavailable"}</dd>
                  </div>
                </dl>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ZoneNodeMonitoring({ zoneId }: { zoneId: string }) {
  const [selection, setSelection] = useState<{ path: string; refs: string[] }>();
  const controlPath = selection?.path;
  const endpoint = useMonitoringEndpoint(
    JSON.stringify(["zone-nodes", zoneId, controlPath ?? null]),
    (signal) => loadZoneNodes(zoneId, controlPath, signal),
  );
  const { data } = endpoint;
  // Keep the last validated choices visible while switching paths. The scope gate remounts this panel after authorization invalidation.
  const refs = data?.control_path_refs ?? selection?.refs ?? [];
  const reason = data?.reason;
  const description =
    reason && Object.hasOwn(collectionReasons, reason) ? collectionReasons[reason] : null;

  return (
    <section className="mt-8" aria-labelledby="zone-node-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="zone-node-title" className="section-title">
            Infrastructure nodes
          </h2>
          <p className="mt-1 max-w-prose text-sm text-zinc-600">
            Nodes of the cluster that runs this zone. A cluster can serve several zones, so these
            figures can include other zones. Badges compare used with capacity: elevated from{" "}
            {pressureThresholds.elevated}%, high from {pressureThresholds.high}%.
          </p>
          <MonitoringStatus label="node monitoring" endpoint={endpoint} />
        </div>
        <button
          type="button"
          className="secondary-button"
          aria-label="Refresh nodes"
          disabled={endpoint.checking || endpoint.loading || endpoint.refreshing}
          onClick={endpoint.refresh}
        >
          Refresh
        </button>
      </div>

      {refs.length > 1 ? (
        <div className="zone-filters mt-3">
          <label>
            Cluster
            <select
              value={controlPath ?? ""}
              onChange={(event) => {
                const path = event.target.value;
                setSelection(path ? { path, refs } : undefined);
              }}
            >
              <option value="">Choose a cluster</option>
              {refs.map((ref) => (
                <option value={ref} key={ref}>
                  {ref}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        data?.control_path_ref && (
          <p className="mt-3 break-all text-sm text-zinc-600">
            Cluster <strong>{data.control_path_ref}</strong>
          </p>
        )
      )}

      {controlPath && endpoint.error?.kind === "not-found" && (
        <button type="button" className="text-button mt-2" onClick={() => setSelection(undefined)}>
          Reload clusters
        </button>
      )}
      {data && (
        <>
          <p className="mt-3 text-sm text-zinc-700">
            <span className="font-medium">
              {data.status === "available"
                ? "All nodes measured"
                : data.status === "partial"
                  ? "Partial data"
                  : "Unavailable"}
            </span>
            {description && <> · {description}</>}
          </p>
          {data.nodes.length ? (
            <NodeTable nodes={data.nodes} />
          ) : (
            !description && <p className="empty-table mt-3">No nodes were reported.</p>
          )}
        </>
      )}
    </section>
  );
}
