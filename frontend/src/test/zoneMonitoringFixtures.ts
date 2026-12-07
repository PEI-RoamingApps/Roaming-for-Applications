import type {
  CurrentUsage,
  MonitoringScope,
  NodeUsage,
  NodeUsageResponse,
} from "../types/monitoringApi";
import {
  evaluatedAt,
  localZone,
  metricSampleAt,
  observedAt,
  scope,
  usage,
} from "./monitoringFixtures";

export const secondZone = "14a82fa2-4bed-42ae-8fa4-da718bdf7cc7";
export const missingZone = "e09a1603-c4de-41d9-84e6-9d6f5c15800a";
export const controlPath = "compute/main";
export const secondPath = "edge + west";

export const zoneScope: MonitoringScope = {
  ...scope,
  zones: [
    {
      ...scope.zones[0],
      name: "South Cluster",
      domains: [
        {
          id: "72999238-8ccf-4129-8d86-4e424ae7b50c",
          name: "Compute South",
          kind: "compute",
          state: "active",
        },
      ],
    },
    { id: secondZone, name: "North Cluster", state: "maintenance", metadata: {}, domains: [] },
  ],
};

export function zoneUsage(zoneId = localZone): CurrentUsage {
  return {
    ...usage,
    dimension: "zone",
    dimension_id: zoneId,
    workloads: usage.workloads.map((workload) => ({ ...workload, zone_id: zoneId })),
  };
}

export const worker: NodeUsage = {
  name: "south-worker",
  uid: "node-south-01",
  source: "prometheus",
  status: "partial",
  observed_at: observedAt,
  evaluated_at: evaluatedAt,
  window: "2m",
  cpu_millicores: 0,
  cpu_capacity_millicores: 4000,
  cpu_allocatable_millicores: 3800,
  memory_bytes: 4096,
  memory_capacity_bytes: null,
  storage_mountpoint: "/var/lib",
  storage_capacity_bytes: 16384,
  storage_used_bytes: 8192,
  storage_free_bytes: 8192,
  storage_available_bytes: 6144,
  metric_details: {
    cpu_millicores: { status: "available", prometheus_sample_at: metricSampleAt },
    cpu_capacity_millicores: { status: "available" },
    memory_bytes: { status: "available" },
    memory_capacity_bytes: { status: "unavailable" },
  },
};

export function nodeUsage(
  zoneId = localZone,
  path = controlPath,
  refs = [path],
): NodeUsageResponse {
  return {
    zone_id: zoneId,
    scope: "control_path",
    control_path_refs: refs,
    control_path_ref: path,
    status: "partial",
    reason: "incomplete_node_measurements",
    nodes: [{ ...worker, name: zoneId === localZone ? worker.name : "north-worker" }],
  };
}

export const pathChoices: NodeUsageResponse = {
  zone_id: localZone,
  scope: "control_path",
  control_path_refs: [controlPath, secondPath],
  status: "unavailable",
  reason: "control_path_selection_required",
  nodes: [],
};
