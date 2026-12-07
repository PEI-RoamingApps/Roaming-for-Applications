import type { CurrentUsage, MonitoringScope } from "../types/monitoringApi";

export class MonitoringValidationError extends Error {
  constructor(message: string) {
    super(`Invalid monitoring response: ${message}`);
    this.name = "MonitoringValidationError";
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usageStatuses = ["available", "partial", "unavailable"];
const metricStatuses = ["available", "incomplete", "unavailable"];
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
const timestamp =
  /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MonitoringValidationError(name);
  return value as Record<string, unknown>;
}
function identifier(value: unknown, name: string, seen?: Set<string>): void {
  if (typeof value !== "string" || !uuid.test(value)) throw new MonitoringValidationError(name);
  if (!seen) return;
  const id = value.toLowerCase();
  if (seen.has(id)) throw new MonitoringValidationError(`duplicate ${name}`);
  seen.add(id);
}
function text(value: unknown, name: string): void {
  if (typeof value !== "string") throw new MonitoringValidationError(name);
}
function status(value: unknown, allowed: string[], name: string): void {
  if (typeof value !== "string" || !allowed.includes(value))
    throw new MonitoringValidationError(name);
}
function optionalTimestamp(value: unknown, name: string): void {
  if (value === undefined || value === null) return;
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
function measurement(value: unknown, name: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new MonitoringValidationError(name);
}
function count(value: unknown, name: string): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0)
    throw new MonitoringValidationError(name);
}
function resourceMeasurement(value: unknown, key: string, name: string) {
  if (byteFields.includes(key)) count(value, name);
  else measurement(value, name);
}
function resourceValues(value: Record<string, unknown>, name: string): void {
  for (const key of resourceKeys) {
    if (value[key] != null) resourceMeasurement(value[key], key, `${name}.${key}`);
  }
  for (const key of ["observed_at", "evaluated_at"])
    optionalTimestamp(value[key], `${name}.${key}`);
  for (const key of ["window", "network_rate_window"]) nullableText(value[key], `${name}.${key}`);
  if (value.metric_details !== undefined) {
    for (const [key, detail] of Object.entries(
      object(value.metric_details, `${name}.metric_details`),
    )) {
      const row = object(detail, `${name}.metric_details.${key}`);
      status(row.status, metricStatuses, `${name}.metric_details.${key}.status`);
      nullableText(row.reason, `${name}.metric_details.${key}.reason`);
      optionalTimestamp(
        row.prometheus_sample_at,
        `${name}.metric_details.${key}.prometheus_sample_at`,
      );
    }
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

export function parseCurrentUsage(value: unknown): CurrentUsage {
  const usage = object(value, "usage");
  if (usage.dimension !== "operator") throw new MonitoringValidationError("dimension");
  if (typeof usage.dimension_id !== "string" || !usage.dimension_id.trim())
    throw new MonitoringValidationError("dimension_id");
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
    if (!("control_path_ref" in row) || !("external_id" in row))
      throw new MonitoringValidationError("workload identifiers");
    nullableText(row.control_path_ref, "control_path_ref");
    nullableText(row.external_id, "external_id");
    nullableText(row.reason, "workload.reason");
    if (row.sample !== undefined && row.sample !== null) {
      const sample = object(row.sample, "sample");
      text(sample.namespace, "sample.namespace");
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
