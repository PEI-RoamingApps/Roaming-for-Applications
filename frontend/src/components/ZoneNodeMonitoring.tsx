import { useState } from "react";
import { useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  formatBytes,
  formatCpu,
  loadZoneNodes,
  nodeCapacityUtilization,
} from "../lib/liveMonitoring";
import type { NodeUsage } from "../types/monitoringApi";
import { MonitoringStatus } from "./MonitoringStatus";

const collectionReasons: Record<string, string> = {
  control_path_selection_required: "Select a control path to view its nodes.",
  no_active_compute_path: "This zone has no active compute control path.",
  control_path_unavailable: "The selected control path is unavailable.",
  adapter_does_not_support_node_metrics: "The selected adapter does not report node measurements.",
  collection_failed: "Node measurement collection failed.",
  no_nodes_reported: "The selected control path returned no nodes.",
  no_usable_node_utilization: "No usable node usage measurements were reported.",
  incomplete_node_measurements: "Some node measurements are incomplete or unavailable.",
};

const cpuFields = [
  ["Usage", "cpu_millicores"],
  ["Capacity", "cpu_capacity_millicores"],
  ["Allocatable", "cpu_allocatable_millicores"],
] as const;
const memoryFields = [
  ["Usage", "memory_bytes"],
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

function timestamp(value: string) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}

function NodeMetric({ node, label, field }: { node: NodeUsage; label: string; field: NodeField }) {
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
        {details?.prometheus_sample_at && (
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
    <dl className="space-y-2">
      {fields.map(([label, field]) => (
        <NodeMetric key={field} node={node} label={label} field={field} />
      ))}
      <div>
        <dt className="text-xs text-zinc-600">Usage / node capacity</dt>
        <dd>{utilization === null ? "Unavailable" : `${percentFormat.format(utilization)}%`}</dd>
      </div>
    </dl>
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
          Measurements and capacity for nodes in the selected control path
        </caption>
        <thead>
          <tr>
            <th scope="col">Node</th>
            <th scope="col">Measurement status and time</th>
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
                <span className="capitalize">{node.status}</span>
                <div className="mt-1 text-xs text-zinc-600">
                  {node.source && <div>Source {node.source}</div>}
                  {node.observed_at && <div>Observed {timestamp(node.observed_at)}</div>}
                  {node.evaluated_at && <div>Evaluated {timestamp(node.evaluated_at)}</div>}
                  {node.window && <div>Sample window {node.window}</div>}
                  {!node.observed_at && !node.evaluated_at && (
                    <div>Observation time unavailable</div>
                  )}
                </div>
              </td>
              <td>
                <NodeResources node={node} type="cpu" />
              </td>
              <td>
                <NodeResources node={node} type="memory" />
              </td>
              <td>
                <dl className="space-y-2">
                  <div>
                    <dt className="text-xs text-zinc-600">Mountpoint</dt>
                    <dd className="break-all">{node.storage_mountpoint ?? "Unavailable"}</dd>
                  </div>
                  {filesystemFields.map(([label, field]) => (
                    <NodeMetric key={field} node={node} label={label} field={field} />
                  ))}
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
            A control path may serve multiple zones. These measurements describe its nodes and
            filesystems.
          </p>
          <MonitoringStatus label="node monitoring" endpoint={endpoint} />
        </div>
        <button
          type="button"
          className="text-button"
          disabled={endpoint.checking || endpoint.loading || endpoint.refreshing}
          onClick={endpoint.refresh}
        >
          Refresh nodes
        </button>
      </div>

      {refs.length > 1 ? (
        <div className="zone-filters mt-3">
          <label>
            Control path
            <select
              value={controlPath ?? ""}
              onChange={(event) => {
                const path = event.target.value;
                setSelection(path ? { path, refs } : undefined);
              }}
            >
              <option value="">Choose a control path</option>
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
            Control path <strong>{data.control_path_ref}</strong>
          </p>
        )
      )}

      {controlPath && endpoint.error?.kind === "not-found" && (
        <button type="button" className="text-button mt-2" onClick={() => setSelection(undefined)}>
          Reload control paths
        </button>
      )}
      {data && (
        <>
          <p className="mt-3 text-sm text-zinc-700">
            <span className="font-medium capitalize">{data.status}</span>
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
