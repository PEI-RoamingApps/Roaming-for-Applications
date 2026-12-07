import { monitoringApi } from "./monitoringApi";
import { parseCurrentUsage, parseMonitoringScope } from "./monitoringValidation";
import type { CurrentUsage, MonitoringScope } from "../types/monitoringApi";

export const loadScope = async (signal: AbortSignal): Promise<MonitoringScope> =>
  parseMonitoringScope(await monitoringApi.listZones({ signal }));
export const loadOperatorUsage = async (signal: AbortSignal): Promise<CurrentUsage> =>
  parseCurrentUsage(await monitoringApi.getOperatorResourceUsage({ signal }));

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
  return millicores === null
    ? "Unavailable"
    : `${new Intl.NumberFormat("en", { maximumSignificantDigits: 5 }).format(millicores)} mCPU`;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Unavailable";
  if (bytes >= 1024 ** 3)
    return `${new Intl.NumberFormat("en", { maximumSignificantDigits: 5 }).format(bytes / 1024 ** 3)} GiB`;
  if (bytes >= 1024 ** 2)
    return `${new Intl.NumberFormat("en", { maximumSignificantDigits: 5 }).format(bytes / 1024 ** 2)} MiB`;
  if (bytes >= 1024)
    return `${new Intl.NumberFormat("en", { maximumSignificantDigits: 5 }).format(bytes / 1024)} KiB`;
  return `${bytes} B`;
}

export function serviceInstanceCount(usage: CurrentUsage | null): number | null {
  return usage
    ? new Set(usage.workloads.map((item) => item.service_instance_id.toLowerCase())).size
    : null;
}
