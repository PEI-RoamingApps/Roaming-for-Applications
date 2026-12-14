import type {
  CurrentUsage,
  MonitoringScope,
  NodeUsage,
  NodeUsageResponse,
  ZoneCapacity,
  ZoneCapacityOverview,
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

export const allocationWorker: NodeUsage = {
  ...worker,
  cpu_millicores: 3200,
  storage_used_bytes: 15000,
  metric_details: {
    ...worker.metric_details,
    cpu_allocatable_millicores: { status: "available" },
    storage_used_bytes: { status: "available" },
    storage_capacity_bytes: { status: "available" },
  },
  conditions: {
    DiskPressure: { status: "False", last_transition_at: observedAt },
  },
  allocation: {
    source: "kubernetes_pod_api",
    status: "available",
    observed_at: evaluatedAt,
    cpu: {
      pod_spec_requests: 4000,
      configured_container_limit_sum: 0,
      scheduled_pods: 2,
      accounted_pods: 2,
      unsupported_pods: 0,
      containers: 3,
      containers_with_limit: 1,
      invalid_container_limits: 0,
      pods_with_pod_limit: 0,
    },
    memory: {
      pod_spec_requests: null,
      configured_container_limit_sum: null,
      scheduled_pods: 2,
      accounted_pods: 1,
      unsupported_pods: 1,
      containers: 3,
      containers_with_limit: 0,
      invalid_container_limits: 0,
      pods_with_pod_limit: 1,
    },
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

export function zoneCapacity(overrides: Partial<ZoneCapacity> = {}): ZoneCapacity {
  return {
    zone_id: localZone,
    zone_ref: "south",
    zone_name: "South Cluster",
    status: "warning",
    utilization: 0.83125,
    warning_threshold: 0.8,
    overloaded_threshold: 0.9,
    cpu_millicores: { total: 16000, allocated: 13300, available: 2700 },
    memory_mb: { total: 15963.648, allocated: 6100, available: 9863.648 },
    nodes_reported: 1,
    nodes_counted: 1,
    complete: true,
    reason: null,
    updated_at: evaluatedAt,
    ...overrides,
  };
}

// Only active zones are summarized, so the zone in maintenance has no entry.
export const zoneCapacities: ZoneCapacityOverview = { zones: [zoneCapacity()] };
