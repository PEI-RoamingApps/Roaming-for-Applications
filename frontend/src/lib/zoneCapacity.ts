import type {
  ResourceCapacity,
  UsageStatus,
  ZoneCapacity,
  ZoneCapacityStatus,
} from "../types/monitoringApi";
import { pressureThresholds } from "./liveMonitoring";

/** The SRM reports memory in decimal megabytes. */
export const BYTES_PER_MB = 1_000_000;

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;
const oneDecimal = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** SRM capacity figures: `total` is allocatable, `allocated` is reserved by pod requests. */
export type CapacityTotals = { total: number; allocated: number; available: number };

export type CapacitySummary = {
  statuses: Record<ZoneCapacityStatus, number>;
  /** Zones counted from only some of their nodes. */
  partialZones: number;
};

const reasons: Record<string, string> = {
  pod_accounting_disabled: "pod accounting is turned off",
  pod_inventory_failed: "the pod inventory could not be read",
  pod_inventory_access_denied: "pod inventory access was denied",
  pod_inventory_limit_exceeded: "the pod inventory size limit was reached",
  inconsistent_pod_inventory: "the pod inventory changed or was inconsistent",
  invalid_pod_inventory: "the pod inventory could not be validated",
  accounting_budget_exhausted: "the pod accounting deadline was reached",
  pod_allocation_unavailable: "a node's reserved resources could not be read",
  unaccounted_pods: "some pods could not be accounted for",
  allocatable_unavailable: "a node did not report its allocatable resources",
  collection_unavailable: "the live reading did not finish in time",
  collection_failed: "the reading failed",
  zone_unavailable: "the zone could not be read",
  control_path_unavailable: "a cluster of the zone could not be reached",
  adapter_does_not_support_node_metrics: "the cluster does not report node metrics",
  no_nodes_reported: "no nodes were reported",
  no_active_compute_path: "the zone has no active cluster",
};

type Thresholds = Pick<ZoneCapacity, "warning_threshold" | "overloaded_threshold">;

/**
 * The SRM's warning threshold, or the dashboard's elevated level (§6.2) when the SRM sends none,
 * so 80–90% reads as elevated here as on the node view. Null when it would not come first.
 */
export function warningThreshold(zone: Thresholds): number | null {
  const share = zone.warning_threshold ?? pressureThresholds.elevated / 100;
  return share < zone.overloaded_threshold ? share : null;
}

/** The zone status to show: overloaded and unknown come from the SRM, elevated as above. */
export function displayStatus(zone: ZoneCapacity): ZoneCapacityStatus {
  if (zone.status === "overloaded" || zone.status === "unknown") return zone.status;
  const warning = warningThreshold(zone);
  return warning !== null && zone.utilization >= warning ? "warning" : "ok";
}

export function memoryBytes(resource: ResourceCapacity): CapacityTotals {
  return {
    total: resource.total * BYTES_PER_MB,
    allocated: resource.allocated * BYTES_PER_MB,
    available: resource.available * BYTES_PER_MB,
  };
}

/**
 * Counts zones by status. CPU and memory are not added across zones: zones that share a cluster
 * each report all of its nodes, so a sum would count them twice.
 */
export function summarizeZoneCapacity(zones: ZoneCapacity[]): CapacitySummary {
  const summary: CapacitySummary = {
    statuses: { ok: 0, warning: 0, overloaded: 0, unknown: 0 },
    partialZones: 0,
  };
  for (const zone of zones) {
    summary.statuses[displayStatus(zone)] += 1;
    if (zone.status !== "unknown" && !zone.complete) summary.partialZones += 1;
  }
  return summary;
}

/** Data state of the summary in the shared vocabulary (docs/ui-principles.md §5.1). */
export function capacityDataStatus(zones: ZoneCapacity[]): UsageStatus | undefined {
  if (zones.length > 0 && zones.every((zone) => zone.status === "unknown")) return "unavailable";
  return zones.some((zone) => !zone.complete) ? "partial" : undefined;
}

/** Reserved share in percent, or null when there is nothing allocatable to compare with. */
export function reservedPercent(resource: CapacityTotals): number | null {
  if (resource.total <= 0) return null;
  const percent = (resource.allocated / resource.total) * 100;
  return Number.isFinite(percent) ? percent : null;
}

/** Whole percent, rounded down so a value just under a threshold never reads as on it. */
export function percentLabel(percent: number): string {
  // The small margin undoes float error, such as 0.57 * 100 = 56.99999999999999.
  const floor = (value: number) => Math.floor(value + 1e-9);
  if (percent > 0 && percent < 1) return `${oneDecimal.format(floor(percent * 10) / 10)}%`;
  return `${floor(percent)}%`;
}

/** One memory unit for a whole set of values, picked from the largest (§4.1). */
export function memoryFormatter(values: number[]): (bytes: number) => string {
  const useGib = Math.max(0, ...values) >= GIB;
  return (bytes) =>
    useGib ? `${oneDecimal.format(bytes / GIB)} GiB` : `${oneDecimal.format(bytes / MIB)} MiB`;
}

/** Status of one resource against the zone's thresholds, to show which one fills up. */
export function resourceStatus(resource: CapacityTotals, zone: Thresholds): ZoneCapacityStatus {
  if (resource.total <= 0) return "unknown";
  // Shares, as the SRM compares them: 0.7 * 100 is 70.00000000000001, so 70% would miss it.
  const share = resource.allocated / resource.total;
  if (share >= zone.overloaded_threshold) return "overloaded";
  const warning = warningThreshold(zone);
  return warning !== null && share >= warning ? "warning" : "ok";
}

/** One sentence on the thresholds in use. */
export function thresholdsText(zones: ZoneCapacity[]): string {
  const overloaded = new Set(zones.map((zone) => zone.overloaded_threshold));
  const warning = new Set(zones.map((zone) => warningThreshold(zone)));
  if (overloaded.size !== 1 || warning.size !== 1)
    return "Thresholds differ by zone; the marks on each bar show them.";
  const [overloadedShare] = overloaded;
  const [warningShare] = warning;
  const overloadedText = `overloaded from ${Math.round(overloadedShare * 100)}% reserved`;
  return warningShare === null
    ? `A zone is ${overloadedText}.`
    : `A zone is elevated from ${Math.round(warningShare * 100)}% reserved and ${overloadedText}.`;
}

export function capacityReason(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return reasons[reason] ?? reason.replaceAll("_", " ");
}
