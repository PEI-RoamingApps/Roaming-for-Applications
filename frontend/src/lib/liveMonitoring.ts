import { monitoringApi } from "./monitoringApi";
import {
  parseCurrentUsage,
  parseMonitoringScope,
  parseNodeUsage,
  parseZoneCapacityOverview,
} from "./monitoringValidation";
import type {
  CurrentUsage,
  MonitoringScope,
  NodeUsage,
  ZoneCapacityOverview,
} from "../types/monitoringApi";

// Display units follow docs/ui-principles.md §4.1: vCPU and IEC bytes with one decimal place.
const resourceNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const fractionalCpu = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const tinyCpu = new Intl.NumberFormat("en", { maximumSignificantDigits: 2 });

export const loadScope = async (signal: AbortSignal): Promise<MonitoringScope> =>
  parseMonitoringScope(await monitoringApi.listZones({ signal }));
export const loadOperatorUsage = async (signal: AbortSignal): Promise<CurrentUsage> =>
  parseCurrentUsage(await monitoringApi.getOperatorResourceUsage({ signal }));
export const loadZoneCapacity = async (signal: AbortSignal): Promise<ZoneCapacityOverview> =>
  parseZoneCapacityOverview(await monitoringApi.listZoneCapacity({ signal }));

export async function loadZoneUsage(zoneId: string, signal: AbortSignal) {
  return parseCurrentUsage(await monitoringApi.getZoneResourceUsage(zoneId, { signal }), {
    dimension: "zone",
    zoneId,
  });
}

export async function loadZoneNodes(
  zoneId: string,
  controlPath: string | undefined,
  signal: AbortSignal,
) {
  const response = await monitoringApi.getZoneNodeResourceUsage(zoneId, {
    control_path_ref: controlPath,
    signal,
  });
  return parseNodeUsage(response, zoneId, controlPath);
}

export function nodeCapacityUtilization(
  node: NodeUsage,
  resource: "cpu" | "memory" | "filesystem",
): number | null {
  if (node.status === "unavailable") return null;
  if (resource === "filesystem" && !node.storage_mountpoint) return null;
  const [usageField, capacityField] =
    resource === "cpu"
      ? (["cpu_millicores", "cpu_capacity_millicores"] as const)
      : resource === "memory"
        ? (["memory_bytes", "memory_capacity_bytes"] as const)
        : (["storage_used_bytes", "storage_capacity_bytes"] as const);
  const usage = node[usageField];
  const capacity = node[capacityField];
  if (
    usage == null ||
    capacity == null ||
    !Number.isFinite(usage) ||
    !Number.isFinite(capacity) ||
    usage < 0 ||
    capacity <= 0
  )
    return null;
  for (const field of [usageField, capacityField]) {
    const quality = node.metric_details?.[field]?.status;
    if ((quality ?? node.status) !== "available") return null;
  }
  const percent = (usage / capacity) * 100;
  return Number.isFinite(percent) ? percent : null;
}

export function nodeAllocationEstimate(node: NodeUsage, resource: "cpu" | "memory") {
  const unavailable = { ratio: null, headroom: null };
  if (node.allocation?.status !== "available") return unavailable;
  const metric = node.allocation[resource];
  const requested = metric?.pod_spec_requests;
  const field = resource === "cpu" ? "cpu_allocatable_millicores" : "memory_allocatable_bytes";
  const allocatable = node[field];
  const quality = node.metric_details?.[field]?.status;
  if (
    !metric ||
    requested == null ||
    !Number.isFinite(requested) ||
    requested < 0 ||
    metric.accounted_pods !== metric.scheduled_pods ||
    allocatable == null ||
    !Number.isFinite(allocatable) ||
    allocatable < 0 ||
    (quality
      ? quality !== "available"
      : node.status !== "available" && node.source !== "metrics.k8s.io")
  )
    return unavailable;
  const ratio = allocatable > 0 ? (requested / allocatable) * 100 : null;
  return {
    ratio: Number.isFinite(ratio) ? ratio : null,
    headroom: allocatable - requested,
  };
}

const defaultPressureThresholds = { elevated: 80, high: 90 };
const configuredElevated = Number(import.meta.env.VITE_MONITORING_PRESSURE_ELEVATED);
const configuredHigh = Number(import.meta.env.VITE_MONITORING_PRESSURE_HIGH);
export const pressureThresholds =
  configuredElevated > 0 && configuredHigh > configuredElevated && configuredHigh <= 100
    ? { elevated: configuredElevated, high: configuredHigh }
    : defaultPressureThresholds;

export function utilizationPressure(
  utilization: number | null,
  thresholds = pressureThresholds,
): "unknown" | "normal" | "elevated" | "high" {
  if (utilization === null || !Number.isFinite(utilization) || utilization < 0) return "unknown";
  if (utilization >= thresholds.high) return "high";
  return utilization >= thresholds.elevated ? "elevated" : "normal";
}

export function isAmbiguousScope(scope: MonitoringScope | null): boolean {
  return (
    scope?.ambiguous_provider === true ||
    scope?.zones.some(
      (zone) => zone.metadata.provider != null && zone.metadata.provider !== scope.provider_id,
    ) === true
  );
}

export function verifiedMetric(usage: CurrentUsage | null, key: string): number | null {
  if (usage?.status === "unavailable") return null;
  const value = usage?.metrics[key];
  const coverage = usage?.coverage[key];
  if (
    value === undefined ||
    !coverage ||
    coverage.expected_workloads === 0 ||
    coverage.complete_workloads !== coverage.expected_workloads
  )
    return null;
  return value;
}

export function formatCpu(millicores: number | null): string {
  if (millicores === null) return "Unavailable";
  const vcpu = millicores / 1000;
  const magnitude = Math.abs(vcpu);
  // Keep measured non-zero readings distinguishable from a reported zero.
  const format =
    magnitude > 0 && magnitude < 0.01 ? tinyCpu : magnitude < 1 ? fractionalCpu : resourceNumber;
  return `${format.format(vcpu)} vCPU`;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Unavailable";
  if (bytes >= 1024 ** 3) return `${resourceNumber.format(bytes / 1024 ** 3)} GiB`;
  if (bytes >= 1024 ** 2) return `${resourceNumber.format(bytes / 1024 ** 2)} MiB`;
  if (bytes >= 1024) return `${resourceNumber.format(bytes / 1024)} KiB`;
  return `${bytes} B`;
}

export function serviceInstanceCount(usage: CurrentUsage | null): number | null {
  return usage
    ? new Set(usage.workloads.map((item) => item.service_instance_id.toLowerCase())).size
    : null;
}
