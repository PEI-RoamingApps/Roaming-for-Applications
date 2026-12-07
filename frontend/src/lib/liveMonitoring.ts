import { monitoringApi } from "./monitoringApi";
import { parseCurrentUsage, parseMonitoringScope, parseNodeUsage } from "./monitoringValidation";
import type { CurrentUsage, MonitoringScope, NodeUsage } from "../types/monitoringApi";

const resourceNumber = new Intl.NumberFormat("en", { maximumSignificantDigits: 5 });

export const loadScope = async (signal: AbortSignal): Promise<MonitoringScope> =>
  parseMonitoringScope(await monitoringApi.listZones({ signal }));
export const loadOperatorUsage = async (signal: AbortSignal): Promise<CurrentUsage> =>
  parseCurrentUsage(await monitoringApi.getOperatorResourceUsage({ signal }));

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
  resource: "cpu" | "memory",
): number | null {
  if (node.status === "unavailable") return null;
  const [usageField, capacityField] =
    resource === "cpu"
      ? (["cpu_millicores", "cpu_capacity_millicores"] as const)
      : (["memory_bytes", "memory_capacity_bytes"] as const);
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
  return millicores === null ? "Unavailable" : `${resourceNumber.format(millicores)} mCPU`;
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
