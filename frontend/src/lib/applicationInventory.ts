import type { CurrentUsage, CurrentWorkload, MonitoredApplication } from "../types/monitoringApi";
import { verifiedMetric } from "./liveMonitoring";

// CPU sums can differ by a rounding error when the same workloads are added in different orders.
const cpuRelativeTolerance = 1e-12;

export const inventoryMetrics = {
  cpu_millicores: "CPU",
  memory_bytes: "Memory",
  ephemeral_storage_used_bytes: "Temporary storage",
} as const;

export type InventoryMetric = keyof typeof inventoryMetrics;
export const inventoryMetricKeys = Object.keys(inventoryMetrics) as InventoryMetric[];

interface GroupMetric {
  total: number | null;
  measured: number;
  complete: number;
  share: number | null;
}

interface InventoryGroup {
  id: string;
  kind: "application" | "specification";
  name: string;
  version: string;
  providerId: string;
  serviceInstanceCount: number;
  workloadCount: number;
  metrics: Record<InventoryMetric, GroupMetric>;
}

type InstanceIdentity = Pick<InventoryGroup, "id" | "name" | "version" | "providerId"> & {
  application: MonitoredApplication | null;
};

/** Numeric readings a workload sample can carry. */
export type SampleMetric =
  | InventoryMetric
  | "network_rx_bytes"
  | "network_tx_bytes"
  | "network_rx_bytes_per_second"
  | "network_tx_bytes_per_second";

export function measuredWorkloadMetric(row: CurrentWorkload, key: SampleMetric): number | null {
  const { sample } = row;
  const amount = sample?.[key];
  if (
    row.reason != null ||
    !sample ||
    sample.status === "unavailable" ||
    amount == null ||
    sample.metric_details?.[key]?.status === "unavailable" ||
    sample.metric_coverage?.[key]?.measured_pods === 0
  )
    return null;
  return amount;
}

export function verifiedWorkloadMetric(row: CurrentWorkload, key: InventoryMetric): number | null {
  const amount = measuredWorkloadMetric(row, key);
  const { sample } = row;
  if (
    row.identity_verified === false ||
    amount === null ||
    !sample ||
    sample.metric_details?.[key]?.status === "incomplete"
  ) {
    return null;
  }

  const coverage = sample.metric_coverage?.[key];
  if (coverage) {
    return coverage.expected_pods > 0 &&
      coverage.complete_pods === coverage.expected_pods &&
      (sample.pod_count == null || coverage.expected_pods === sample.pod_count)
      ? amount
      : null;
  }

  // The legacy Kubernetes Metrics API supplies actual CPU/memory PodMetrics records.
  const pods = sample.pods ?? [];
  const verifiedLegacySample =
    sample.source === "metrics.k8s.io" &&
    !Object.keys(sample.metric_coverage ?? {}).length &&
    key !== "ephemeral_storage_used_bytes" &&
    sample.status === "available" &&
    pods.length > 0 &&
    pods.length === sample.pod_count &&
    new Set(pods.map((pod) => pod.name)).size === pods.length &&
    pods.every((pod) => pod[key] != null);
  return verifiedLegacySample ? amount : null;
}

function sameApplication(a: MonitoredApplication, b: MonitoredApplication): boolean {
  return (
    a.app_registration_id.toLowerCase() === b.app_registration_id.toLowerCase() &&
    a.app_id.toLowerCase() === b.app_id.toLowerCase() &&
    a.name === b.name
  );
}

function instanceIdentity(rows: CurrentWorkload[]): InstanceIdentity | null {
  const inventories = rows.flatMap(({ inventory }) => (inventory ? [inventory] : []));
  const [inventory] = inventories;
  if (!inventory || inventories.length !== rows.length) return null;
  const specId = inventory.service_specification_id.toLowerCase();
  if (
    inventories.some(
      (entry) =>
        entry.service_specification_id.toLowerCase() !== specId ||
        entry.app_provider_id !== inventory.app_provider_id,
    )
  ) {
    return null;
  }

  const applications = inventories.flatMap(({ application }) => (application ? [application] : []));
  const [application] = applications;
  const canonical =
    application &&
    inventories.every((entry) => entry.origin === "local") &&
    applications.every((entry) => sameApplication(entry, application));
  return {
    id: specId,
    providerId: inventory.app_provider_id,
    name: inventory.service_specification_name,
    version: inventory.service_specification_version,
    application: canonical ? application : null,
  };
}

function agreesWithOperatorTotal(key: InventoryMetric, total: number, denominator: number) {
  return key === "cpu_millicores"
    ? Math.abs(total - denominator) <= denominator * cpuRelativeTolerance
    : total === denominator;
}

function consumptionShare(key: InventoryMetric, total: number | null, denominator: number | null) {
  if (total === null || denominator === null || denominator <= 0) return null;
  if (total <= denominator) return total / denominator;
  return agreesWithOperatorTotal(key, total, denominator) ? 1 : null;
}

export function workloadMetricCoverage(rows: CurrentWorkload[], key: InventoryMetric) {
  const verified = rows
    .map((row) => verifiedWorkloadMetric(row, key))
    .filter((value) => value !== null);
  const complete = verified.length;
  const measured = rows.filter((row) => measuredWorkloadMetric(row, key) !== null).length;
  const sum =
    complete > 0 && complete === rows.length
      ? verified.reduce((total, value) => total + value, 0)
      : null;
  const total = sum !== null && Number.isFinite(sum) ? sum : null;
  return { complete, measured, total };
}

function groupMetric(
  rows: CurrentWorkload[],
  key: InventoryMetric,
  denominator: number | null,
): GroupMetric {
  const metric = workloadMetricCoverage(rows, key);
  return { ...metric, share: consumptionShare(key, metric.total, denominator) };
}

export function distinctWorkloads(rows: CurrentWorkload[]): CurrentWorkload[] {
  return [...new Map(rows.map((row) => [row.capability_instance_id.toLowerCase(), row])).values()];
}

export function workloadsByServiceInstance(workloads: CurrentWorkload[]) {
  const instances = new Map<string, CurrentWorkload[]>();
  for (const row of workloads) {
    const id = row.service_instance_id.toLowerCase();
    const previous = instances.get(id);
    if (previous) previous.push(row);
    else instances.set(id, [row]);
  }
  return instances;
}

export function summarizeApplicationInventory(usage: CurrentUsage) {
  const workloads = distinctWorkloads(usage.workloads);
  const instances = workloadsByServiceInstance(workloads);

  const grouped = new Map<
    string,
    { identity: InstanceIdentity; rows: CurrentWorkload[]; serviceInstanceCount: number }
  >();
  let incoming = 0;
  let unknownOrigin = 0;
  let ungrouped = 0;

  for (const rows of instances.values()) {
    const partner = rows[0].inventory?.federation_partner_ref;
    if (
      partner &&
      rows.every(
        ({ inventory }) =>
          inventory?.origin === "incoming_federated" &&
          inventory.federation_partner_ref === partner,
      )
    ) {
      incoming++;
    } else if (!rows.every(({ inventory }) => inventory?.origin === "local")) {
      unknownOrigin++;
    }

    const identity = instanceIdentity(rows);
    if (!identity) {
      ungrouped++;
      continue;
    }
    const key = JSON.stringify([identity.id, identity.providerId]);
    const group = grouped.get(key);
    if (group) {
      const { application } = group.identity;
      if (
        application &&
        (!identity.application || !sameApplication(application, identity.application))
      ) {
        group.identity.application = null;
      }
      group.serviceInstanceCount++;
      group.rows.push(...rows);
    } else {
      grouped.set(key, { identity, rows: [...rows], serviceInstanceCount: 1 });
    }
  }

  // Use the operator total only if every workload contributes the same verified metric.
  const denominators = new Map(
    inventoryMetricKeys.map((key) => {
      const reported = verifiedMetric(usage, key);
      const computed = workloadMetricCoverage(workloads, key).total;
      const matches =
        reported !== null && computed !== null && agreesWithOperatorTotal(key, computed, reported);
      return [key, matches ? reported : null] as const;
    }),
  );
  const groups: InventoryGroup[] = [...grouped.values()].map(
    ({ identity: { application, ...identity }, rows, serviceInstanceCount }) => ({
      ...identity,
      kind: application ? "application" : "specification",
      id: application?.app_registration_id.toLowerCase() ?? identity.id,
      name: application?.name ?? identity.name,
      serviceInstanceCount,
      workloadCount: rows.length,
      metrics: {
        cpu_millicores: groupMetric(
          rows,
          "cpu_millicores",
          denominators.get("cpu_millicores") ?? null,
        ),
        memory_bytes: groupMetric(rows, "memory_bytes", denominators.get("memory_bytes") ?? null),
        ephemeral_storage_used_bytes: groupMetric(
          rows,
          "ephemeral_storage_used_bytes",
          denominators.get("ephemeral_storage_used_bytes") ?? null,
        ),
      },
    }),
  );
  return {
    groups,
    applications: groups.filter((group) => group.kind === "application").length,
    specifications: groups.filter((group) => group.kind === "specification").length,
    serviceInstances: instances.size,
    incoming,
    unknownOrigin,
    ungrouped,
  };
}

export function compareVerifiedUsage(a: number | null, b: number | null): number {
  if (a === null) return b === null ? 0 : 1;
  return b === null ? -1 : b - a;
}

export type ResourceReading =
  | { kind: "verified"; value: number }
  | { kind: "partial"; value: number; measured: number; expected: number }
  | { kind: "unavailable"; measured: number | null; expected: number | null };

/**
 * Reading for an aggregate card. A verified total wins. Otherwise, when some workloads
 * were measured, the sum of their readings is a lower bound ("at least"): missing
 * workloads can only add consumption. Workloads whose identity is not verified are
 * excluded so the bound never includes consumption that may belong elsewhere.
 * See docs/ui-principles.md §5.2.
 */
export function resourceReading(usage: CurrentUsage | null, key: SampleMetric): ResourceReading {
  const verified = verifiedMetric(usage, key);
  if (verified !== null) return { kind: "verified", value: verified };
  const coverage = usage?.coverage[key];
  const expected = coverage?.expected_workloads ?? null;
  const unavailable = {
    kind: "unavailable" as const,
    measured: coverage?.measured_workloads ?? null,
    expected,
  };
  if (!usage || usage.status === "unavailable" || !expected) return unavailable;
  const values = distinctWorkloads(usage.workloads)
    .filter((row) => row.identity_verified !== false)
    .map((row) => measuredWorkloadMetric(row, key))
    .filter((value): value is number => value !== null && Number.isFinite(value) && value >= 0);
  const sum = values.reduce((total, value) => total + value, 0);
  if (!values.length || !Number.isFinite(sum)) return unavailable;
  return { kind: "partial", value: sum, measured: values.length, expected };
}
