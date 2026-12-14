import type {
  CurrentUsage,
  FederationMonitoringInventory,
  MonitoringScope,
  NodeUsageResponse,
  ZoneCapacityOverview,
} from "../types/monitoringApi";

export class MonitoringValidationError extends Error {
  constructor(message: string) {
    super(`Invalid monitoring response: ${message}`);
    this.name = "MonitoringValidationError";
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usageStatuses = ["available", "partial", "unavailable"];
const capacityStatuses = ["ok", "warning", "overloaded", "unknown"];
const metricStatuses = ["available", "incomplete", "unavailable"];
const lifecycleStates = [
  "creating",
  "active",
  "updating",
  "degraded",
  "failed",
  "terminating",
  "terminated",
  "unknown",
];
const byteFields = [
  "memory_bytes",
  "ephemeral_storage_used_bytes",
  "network_rx_bytes",
  "network_tx_bytes",
];
const resourceKeys = [
  ...byteFields,
  "cpu_millicores",
  "network_rx_bytes_per_second",
  "network_tx_bytes_per_second",
];
const nodeCpuFields = ["cpu_millicores", "cpu_capacity_millicores", "cpu_allocatable_millicores"];
const nodeByteFields = [
  "memory_bytes",
  "memory_capacity_bytes",
  "memory_allocatable_bytes",
  "storage_capacity_bytes",
  "storage_used_bytes",
  "storage_free_bytes",
  "storage_available_bytes",
];
const timestamp =
  /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MonitoringValidationError(name);
  return value as Record<string, unknown>;
}
export function isMonitoringUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}
export function isMonitoringMccMnc(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{3}-?[0-9]{2,3}$/.test(value);
}
function identifier(value: unknown, name: string, seen?: Set<string>): asserts value is string {
  if (!isMonitoringUuid(value)) throw new MonitoringValidationError(name);
  if (!seen) return;
  const id = value.toLowerCase();
  if (seen.has(id)) throw new MonitoringValidationError(`duplicate ${name}`);
  seen.add(id);
}
export function text(value: unknown, name: string): void {
  if (typeof value !== "string") throw new MonitoringValidationError(name);
}
function status(value: unknown, allowed: string[], name: string): void {
  if (typeof value !== "string" || !allowed.includes(value))
    throw new MonitoringValidationError(name);
}
function optionalTimestamp(value: unknown, name: string): void {
  if (value === undefined || value === null) return;
  awareTimestamp(value, name);
}
export function awareTimestamp(value: unknown, name: string): asserts value is string {
  const match = typeof value === "string" && timestamp.exec(value);
  if (!match) throw new MonitoringValidationError(name);
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!year || day < 1 || day > (days[month - 1] ?? 0)) throw new MonitoringValidationError(name);
}
function nullableText(value: unknown, name: string): void {
  if (value !== undefined && value !== null && typeof value !== "string")
    throw new MonitoringValidationError(name);
}
export function measurement(value: unknown, name: string): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new MonitoringValidationError(name);
}
export function count(value: unknown, name: string): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0)
    throw new MonitoringValidationError(name);
}
export function resourceMeasurement(value: unknown, key: string, name: string) {
  if (byteFields.includes(key)) count(value, name);
  else measurement(value, name);
}
function resourceValues(value: Record<string, unknown>, name: string): void {
  for (const key of resourceKeys) {
    if (value[key] != null) resourceMeasurement(value[key], key, `${name}.${key}`);
  }
  nullableText(value.network_rate_window, `${name}.network_rate_window`);
  measurementMetadata(value, name);
}

function measurementMetadata(value: Record<string, unknown>, name: string): void {
  optionalTimestamp(value.observed_at, `${name}.observed_at`);
  optionalTimestamp(value.evaluated_at, `${name}.evaluated_at`);
  nullableText(value.window, `${name}.window`);
  if (value.metric_details !== undefined) metricDetails(value.metric_details, name);
}

export function metricDetails(value: unknown, name: string): void {
  for (const [key, detail] of Object.entries(object(value, `${name}.metric_details`))) {
    const row = object(detail, `${name}.metric_details.${key}`);
    status(row.status, metricStatuses, `${name}.metric_details.${key}.status`);
    nullableText(row.reason, `${name}.metric_details.${key}.reason`);
    optionalTimestamp(
      row.prometheus_sample_at,
      `${name}.metric_details.${key}.prometheus_sample_at`,
    );
  }
}

export function usageStatus(value: unknown, name: string): void {
  status(value, usageStatuses, name);
}

function workloadInventory(value: unknown): void {
  if (value == null) return;
  const inventory = object(value, "workload.inventory");
  const specificationId = inventory.service_specification_id;
  identifier(specificationId, "inventory.service_specification_id");
  for (const key of [
    "service_specification_name",
    "service_specification_version",
    "service_instance_ref",
    "capability_ref",
    "app_provider_id",
  ]) {
    text(inventory[key], `inventory.${key}`);
  }
  status(inventory.service_instance_state, lifecycleStates, "inventory.service_instance_state");
  status(inventory.capability_state, lifecycleStates, "inventory.capability_state");
  status(inventory.origin, ["local", "incoming_federated", "unknown"], "inventory.origin");
  const partner = inventory.federation_partner_ref;
  if (inventory.origin === "incoming_federated") {
    if (typeof partner !== "string" || !partner.trim())
      throw new MonitoringValidationError("inventory.federation_partner_ref");
  } else if (partner != null) {
    throw new MonitoringValidationError("inventory.federation_partner_ref");
  }
  if (inventory.application != null) {
    const application = object(inventory.application, "inventory.application");
    const registrationId = application.app_registration_id;
    identifier(registrationId, "application.app_registration_id");
    identifier(application.app_id, "application.app_id");
    text(application.name, "application.name");
    if (
      inventory.origin !== "local" ||
      registrationId.toLowerCase() !== specificationId.toLowerCase()
    )
      throw new MonitoringValidationError(
        "application registration does not match local specification",
      );
  }
}

export function parseMonitoringScope(value: unknown): MonitoringScope {
  const scope = object(value, "scope");
  if (typeof scope.provider_id !== "string" || !scope.provider_id.trim())
    throw new MonitoringValidationError("provider_id");
  if (typeof scope.ambiguous_provider !== "boolean" || !Array.isArray(scope.zones))
    throw new MonitoringValidationError("scope fields");
  const zoneIds = new Set<string>();
  for (const item of scope.zones) {
    const zone = object(item, "zone");
    identifier(zone.id, "zone.id", zoneIds);
    text(zone.name, "zone.name");
    text(zone.state, "zone.state");
    object(zone.metadata, "zone.metadata");
    if (zone.domains !== undefined) {
      if (!Array.isArray(zone.domains)) throw new MonitoringValidationError("zone.domains");
      for (const item of zone.domains) {
        const domain = object(item, "domain");
        identifier(domain.id, "domain.id");
        text(domain.name, "domain.name");
        text(domain.kind, "domain.kind");
        text(domain.state, "domain.state");
        if (domain.metadata !== undefined) object(domain.metadata, "domain.metadata");
      }
    }
  }
  return value as MonitoringScope;
}

export function parseFederationInventory(value: unknown): FederationMonitoringInventory {
  const inventory = object(value, "federation inventory");
  if (
    typeof inventory.provider_id !== "string" ||
    !inventory.provider_id.trim() ||
    typeof inventory.partners_complete !== "boolean" ||
    typeof inventory.outgoing_complete !== "boolean" ||
    !Array.isArray(inventory.partners) ||
    inventory.partners.length > 500 ||
    !Array.isArray(inventory.outgoing) ||
    inventory.outgoing.length > 2000
  )
    throw new MonitoringValidationError("federation inventory fields");
  count(inventory.outgoing_conflicts, "outgoing_conflicts");
  if (inventory.outgoing_complete && inventory.outgoing_conflicts > 0) {
    throw new MonitoringValidationError("outgoing conflicts require partial inventory");
  }
  const partners = new Set<string>();
  for (const item of inventory.partners) {
    const row = object(item, "registered partner");
    identifier(row.id, "partner.id", partners);
    text(row.name, "partner.name");
    if (!isMonitoringMccMnc(row.mcc_mnc)) throw new MonitoringValidationError("partner.mcc_mnc");
    status(row.status, ["pending", "active", "suspended", "decommissioned"], "partner.status");
  }
  const instances = new Set<string>();
  for (const item of inventory.outgoing) {
    const row = object(item, "outgoing instance");
    identifier(row.service_instance_id, "outgoing.service_instance_id", instances);
    identifier(row.service_specification_id, "outgoing.service_specification_id");
    identifier(row.zone_id, "outgoing.zone_id");
    identifier(row.partner_op_id, "outgoing.partner_op_id");
    if (inventory.partners_complete && !partners.has(row.partner_op_id.toLowerCase()))
      throw new MonitoringValidationError("outgoing instance partner is missing");
    if (typeof row.app_provider_id !== "string" || !row.app_provider_id.trim())
      throw new MonitoringValidationError("outgoing.app_provider_id");
    status(row.state, ["creating", "active", "failed", "terminated"], "outgoing.state");
    awareTimestamp(row.created_at, "outgoing.created_at");
    awareTimestamp(row.updated_at, "outgoing.updated_at");
    if (row.terminated_at !== null) awareTimestamp(row.terminated_at, "outgoing.terminated_at");
    if (
      (row.state === "terminated") !== (row.terminated_at !== null) ||
      Date.parse(row.updated_at) < Date.parse(row.created_at) ||
      (row.terminated_at !== null &&
        (Date.parse(row.terminated_at) < Date.parse(row.created_at) ||
          Date.parse(row.terminated_at) > Date.parse(row.updated_at)))
    )
      throw new MonitoringValidationError("outgoing lifecycle times");
  }
  return value as FederationMonitoringInventory;
}

export function parseCurrentUsage(
  value: unknown,
  expected: { dimension: "operator" } | { dimension: "zone"; zoneId: string } = {
    dimension: "operator",
  },
): CurrentUsage {
  const usage = object(value, "usage");
  if (usage.dimension !== expected.dimension) throw new MonitoringValidationError("dimension");
  if (typeof usage.dimension_id !== "string" || !usage.dimension_id.trim())
    throw new MonitoringValidationError("dimension_id");
  const expectedZone = expected.dimension === "zone" ? expected.zoneId.toLowerCase() : undefined;
  if (expectedZone !== undefined) {
    identifier(usage.dimension_id, "dimension_id");
    if (usage.dimension_id.toLowerCase() !== expectedZone)
      throw new MonitoringValidationError("dimension_id does not match the requested zone");
  }
  status(usage.status, usageStatuses, "status");
  nullableText(usage.reason, "reason");
  if (!Array.isArray(usage.workloads)) throw new MonitoringValidationError("workloads");

  const metrics = object(usage.metrics, "metrics");
  const coverageByMetric = object(usage.coverage, "coverage");
  for (const [key, item] of Object.entries(coverageByMetric)) {
    const coverage = object(item, `coverage.${key}`);
    const { expected_workloads, measured_workloads, complete_workloads } = coverage;
    count(expected_workloads, `coverage.${key}.expected_workloads`);
    count(measured_workloads, `coverage.${key}.measured_workloads`);
    count(complete_workloads, `coverage.${key}.complete_workloads`);
    if (
      expected_workloads !== usage.workloads.length ||
      complete_workloads > measured_workloads ||
      measured_workloads > expected_workloads
    )
      throw new MonitoringValidationError(`coverage.${key}`);
  }
  for (const [key, amount] of Object.entries(metrics)) {
    resourceMeasurement(amount, key, `metrics.${key}`);
    if (!resourceKeys.includes(key)) continue;
    const coverage = object(coverageByMetric[key], `coverage.${key}`);
    if (!usage.workloads.length || coverage.complete_workloads !== coverage.expected_workloads)
      throw new MonitoringValidationError(`metrics.${key} coverage`);
  }

  const workloadIds = new Set<string>();
  for (const item of usage.workloads) {
    const row = object(item, "workload");
    identifier(row.capability_instance_id, "capability_instance_id", workloadIds);
    identifier(row.service_instance_id, "service_instance_id");
    identifier(row.zone_id, "workload.zone_id");
    if (expectedZone !== undefined && row.zone_id.toLowerCase() !== expectedZone)
      throw new MonitoringValidationError("workload.zone_id does not match the requested zone");
    if (!("control_path_ref" in row) || !("external_id" in row))
      throw new MonitoringValidationError("workload identifiers");
    nullableText(row.control_path_ref, "control_path_ref");
    nullableText(row.external_id, "external_id");
    nullableText(row.reason, "workload.reason");
    if (row.identity_verified != null && typeof row.identity_verified !== "boolean")
      throw new MonitoringValidationError("workload.identity_verified");
    if (row.identity_verified === true && (row.sample == null || row.reason != null))
      throw new MonitoringValidationError("workload verified identity");
    workloadInventory(row.inventory);
    if (row.sample !== undefined && row.sample !== null) {
      const sample = object(row.sample, "sample");
      text(sample.namespace, "sample.namespace");
      if (sample.resource_identity != null || row.identity_verified === true) {
        const identity = object(sample.resource_identity, "sample.resource_identity");
        identifier(identity.cluster_uid, "cluster_uid");
        if (identity.namespace !== sample.namespace)
          throw new MonitoringValidationError("sample.resource_identity namespace");
        const controllers = Object.entries(object(identity.controllers, "controllers"));
        if (!controllers.length || controllers.length > 32)
          throw new MonitoringValidationError("controller count");
        const uids = new Set<string>();
        for (const [name, uid] of controllers) {
          if (!name || name.length > 253) throw new MonitoringValidationError("controller name");
          identifier(uid, "controller UID", uids);
        }
      }
      text(sample.source, "sample.source");
      status(sample.status, usageStatuses, "sample.status");
      nullableText(sample.reason, "sample.reason");
      if (sample.pod_count !== undefined && sample.pod_count !== null)
        count(sample.pod_count, "sample.pod_count");
      resourceValues(sample, "sample");
      if (sample.metric_coverage !== undefined) {
        for (const [key, item] of Object.entries(
          object(sample.metric_coverage, "sample.metric_coverage"),
        )) {
          const coverage = object(item, `sample.metric_coverage.${key}`);
          const { expected_pods, measured_pods, complete_pods } = coverage;
          count(expected_pods, "expected_pods");
          count(measured_pods, "measured_pods");
          if (complete_pods != null) count(complete_pods, "complete_pods");
          if (
            measured_pods > expected_pods ||
            (typeof complete_pods === "number" && complete_pods > measured_pods)
          )
            throw new MonitoringValidationError(`sample.metric_coverage.${key}`);
        }
      }
      if (sample.pods !== undefined) {
        if (!Array.isArray(sample.pods)) throw new MonitoringValidationError("sample.pods");
        for (const item of sample.pods) {
          const pod = object(item, "pod");
          text(pod.name, "pod.name");
          nullableText(pod.uid, "pod.uid");
          nullableText(pod.node_name, "pod.node_name");
          resourceValues(pod, "pod");
        }
      }
    }
  }
  return value as CurrentUsage;
}

function threshold(value: unknown, name: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1)
    throw new MonitoringValidationError(name);
}

function resourceCapacity(value: unknown, name: string): void {
  const resource = object(value, name);
  measurement(resource.total, `${name}.total`);
  measurement(resource.allocated, `${name}.allocated`);
  measurement(resource.available, `${name}.available`);
}

export function parseZoneCapacityOverview(value: unknown): ZoneCapacityOverview {
  const overview = object(value, "zone capacity");
  if (!Array.isArray(overview.zones)) throw new MonitoringValidationError("zone capacity zones");
  const zoneIds = new Set<string>();
  for (const item of overview.zones) {
    const zone = object(item, "zone capacity");
    identifier(zone.zone_id, "capacity zone_id", zoneIds);
    text(zone.zone_ref, "capacity zone_ref");
    text(zone.zone_name, "capacity zone_name");
    status(zone.status, capacityStatuses, "capacity status");
    measurement(zone.utilization, "capacity utilization");
    if (zone.warning_threshold != null) threshold(zone.warning_threshold, "warning_threshold");
    threshold(zone.overloaded_threshold, "overloaded_threshold");
    resourceCapacity(zone.cpu_millicores, "cpu_millicores");
    resourceCapacity(zone.memory_mb, "memory_mb");
    count(zone.nodes_reported, "nodes_reported");
    count(zone.nodes_counted, "nodes_counted");
    if (zone.nodes_counted > zone.nodes_reported)
      throw new MonitoringValidationError("nodes_counted");
    if (typeof zone.complete !== "boolean") throw new MonitoringValidationError("complete");
    nullableText(zone.reason, "capacity reason");
    awareTimestamp(zone.updated_at, "capacity updated_at");
  }
  return value as ZoneCapacityOverview;
}

export function parseNodeUsage(
  value: unknown,
  zoneId: string,
  controlPath?: string,
): NodeUsageResponse {
  const usage = object(value, "node usage");
  identifier(usage.zone_id, "zone_id");
  if (usage.zone_id.toLowerCase() !== zoneId.toLowerCase() || usage.scope !== "control_path")
    throw new MonitoringValidationError("node monitoring scope");

  status(usage.status, usageStatuses, "status");
  nullableText(usage.reason, "reason");
  const refs = usage.control_path_refs;
  if (
    !Array.isArray(refs) ||
    refs.some((ref) => typeof ref !== "string" || !ref.length) ||
    new Set(refs).size !== refs.length
  )
    throw new MonitoringValidationError("control_path_refs");
  const selected = controlPath ?? (refs.length === 1 ? refs[0] : undefined);
  if (
    (usage.control_path_ref ?? undefined) !== selected ||
    (selected !== undefined && !refs.includes(selected))
  )
    throw new MonitoringValidationError("control_path_ref does not match the request");
  if (!Array.isArray(usage.nodes)) throw new MonitoringValidationError("nodes");
  if (selected === undefined && (usage.nodes.length || usage.status !== "unavailable"))
    throw new MonitoringValidationError("node measurements require a selected control path");

  const names = new Set<string>();
  const uids = new Set<string>();
  for (const item of usage.nodes) {
    const node = object(item, "node");
    if (typeof node.name !== "string" || !node.name.trim() || names.has(node.name))
      throw new MonitoringValidationError("invalid or duplicate node name");
    names.add(node.name);
    nullableText(node.uid, "node.uid");
    if (typeof node.uid === "string" && node.uid) {
      if (uids.has(node.uid)) throw new MonitoringValidationError("duplicate node uid");
      uids.add(node.uid);
    }
    text(node.source, "node.source");
    status(node.status, usageStatuses, "node.status");
    nullableText(node.reason, "node.reason");
    nullableText(node.storage_mountpoint, "node.storage_mountpoint");
    measurementMetadata(node, "node");
    if (node.allocation != null) nodeAllocation(node.allocation);
    if (node.conditions !== undefined) nodeConditions(node.conditions);
    for (const key of nodeCpuFields) if (node[key] != null) measurement(node[key], `node.${key}`);
    for (const key of nodeByteFields) if (node[key] != null) count(node[key], `node.${key}`);
  }
  return value as NodeUsageResponse;
}

function nodeConditions(value: unknown) {
  for (const [key, condition] of Object.entries(object(value, "node.conditions"))) {
    status(key, ["Ready", "MemoryPressure", "DiskPressure", "PIDPressure"], "node condition name");
    const row = object(condition, "node condition");
    status(row.status, ["True", "False", "Unknown"], "node condition status");
    optionalTimestamp(row.last_transition_at, "node condition last_transition_at");
  }
}

function nodeAllocation(value: unknown) {
  const allocation = object(value, "node allocation");
  if (allocation.source !== "kubernetes_pod_api")
    throw new MonitoringValidationError("node allocation source");
  status(allocation.status, ["available", "unavailable"], "node allocation status");
  if (allocation.status === "unavailable") {
    if (
      typeof allocation.reason !== "string" ||
      !allocation.reason.trim() ||
      allocation.observed_at != null ||
      allocation.completed_at != null ||
      allocation.cpu != null ||
      allocation.memory != null
    )
      throw new MonitoringValidationError("unavailable node allocation");
    return;
  }
  if (allocation.reason != null) throw new MonitoringValidationError("available node allocation");
  awareTimestamp(allocation.observed_at, "node allocation observation time");
  if (allocation.completed_at != null) {
    awareTimestamp(allocation.completed_at, "node allocation completion time");
    if (Date.parse(allocation.completed_at) < Date.parse(allocation.observed_at))
      throw new MonitoringValidationError("node allocation observation interval");
  }
  for (const resource of ["cpu", "memory"] as const) {
    const metric = object(allocation[resource], `node allocation ${resource}`);
    const {
      scheduled_pods,
      accounted_pods,
      unsupported_pods,
      containers,
      containers_with_limit,
      invalid_container_limits,
      pods_with_pod_limit,
      pod_spec_requests,
      configured_container_limit_sum,
    } = metric;
    count(scheduled_pods, "scheduled_pods");
    count(accounted_pods, "accounted_pods");
    count(unsupported_pods, "unsupported_pods");
    count(containers, "containers");
    count(containers_with_limit, "containers_with_limit");
    count(invalid_container_limits, "invalid_container_limits");
    count(pods_with_pod_limit, "pods_with_pod_limit");
    if (
      accounted_pods + unsupported_pods > scheduled_pods ||
      containers_with_limit + invalid_container_limits > containers ||
      pods_with_pod_limit > scheduled_pods ||
      (pod_spec_requests != null) !== (accounted_pods === scheduled_pods) ||
      (configured_container_limit_sum != null) !==
        (containers_with_limit > 0 && invalid_container_limits === 0)
    )
      throw new MonitoringValidationError("node allocation coverage");
    const validate: (value: unknown, name: string) => void =
      resource === "cpu" ? measurement : count;
    if (pod_spec_requests != null) validate(pod_spec_requests, "pod_spec_requests");
    if (configured_container_limit_sum != null)
      validate(configured_container_limit_sum, "configured_container_limit_sum");
  }
}
