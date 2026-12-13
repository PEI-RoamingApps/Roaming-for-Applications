import {
  awareTimestamp,
  isMonitoringUuid,
  MonitoringValidationError,
  object,
} from "./monitoringValidation";
import { oegRequest } from "./oegRequest";

export const resourceKeys = ["cpu_millicores", "memory_bytes"] as const;
export type Resource = (typeof resourceKeys)[number];
export type Measurement = {
  value: number | null;
  quality: "verified" | "provisional" | "unavailable";
  expected_workloads: number;
  measured_workloads: number;
  complete_workloads: number;
  missing_instances: number;
};
export type Reading = Record<Resource, Measurement> & { timestamp: string | null };
export type InstanceUsage = {
  zone_id: string;
  operator_id: string | null;
  reason: "unverified_deployment" | "remote_or_unverified_zone" | "no_workloads" | null;
  readings: Reading[];
};
export type DeveloperUsage = {
  app_id: string;
  step_seconds: number | null;
  instances: Record<string, InstanceUsage>;
  totals: Reading[];
};

function check(valid: unknown): asserts valid {
  if (!valid) throw new MonitoringValidationError("application resource usage");
}

function validateMeasurement(raw: unknown) {
  const item = object(raw, "measurement");
  const {
    value,
    quality,
    expected_workloads: expected,
    measured_workloads: measured,
    complete_workloads: complete,
    missing_instances: missing,
  } = item;
  for (const n of [expected, measured, complete, missing])
    check(typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
  check(Number(complete) <= Number(measured) && Number(measured) <= Number(expected));
  if (value === null) {
    check(quality === "unavailable" && measured === 0);
    return;
  }
  check(typeof value === "number" && Number.isFinite(value) && value >= 0 && measured !== 0);
  check(quality === (expected === complete && missing === 0 ? "verified" : "provisional"));
}

type Range = { start: number; end: number; step: number };
export function parseDeveloperUsage(raw: unknown, appId: string, range?: Range): DeveloperUsage {
  const data = object(raw, "application");
  check(isMonitoringUuid(data.app_id) && data.app_id.toLowerCase() === appId.toLowerCase());
  check(data.step_seconds === (range?.step ?? null));
  const count = range ? 1 + (range.end - range.start) / (range.step * 1000) : 1;
  function readings(raw: unknown, length: number) {
    check(Array.isArray(raw) && raw.length === length);
    raw.forEach((value, index) => {
      const row = object(value, "reading");
      if (row.timestamp !== null || range) awareTimestamp(row.timestamp, "timestamp");
      if (range)
        check(Date.parse(String(row.timestamp)) === range.start + index * range.step * 1000);
      for (const metric of resourceKeys) validateMeasurement(row[metric]);
    });
  }
  let hasSeries = false;
  for (const [id, value] of Object.entries(object(data.instances, "instances"))) {
    const item = object(value, "instance");
    check(isMonitoringUuid(id) && isMonitoringUuid(item.zone_id));
    check(item.operator_id === null || typeof item.operator_id === "string");
    check(
      [null, "unverified_deployment", "remote_or_unverified_zone", "no_workloads"].includes(
        item.reason as string | null,
      ),
    );
    readings(item.readings, item.reason === null ? count : 0);
    if (item.reason === null) hasSeries = true;
  }
  readings(data.totals, range && !hasSeries ? 0 : count);
  return data as DeveloperUsage;
}

export async function loadDeveloperUsage(appId: string, signal: AbortSignal, hours?: number) {
  check(isMonitoringUuid(appId));
  const base = `/api/oeg/platform/v1/developer/applications/${appId}/resource-usage`;
  if (!hours) return parseDeveloperUsage(await oegRequest("GET", base, signal), appId);
  const step = hours === 1 ? 60 : hours === 6 ? 300 : 900;
  const end = Math.floor(Date.now() / (step * 1000)) * step * 1000;
  const start = end - hours * 3600000;
  const params = new URLSearchParams({
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    step_seconds: String(step),
  });
  return parseDeveloperUsage(await oegRequest("GET", `${base}/history?${params}`, signal), appId, {
    start,
    end,
    step,
  });
}
