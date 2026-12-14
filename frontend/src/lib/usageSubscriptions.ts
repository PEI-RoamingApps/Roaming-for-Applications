import type { NotificationFailureReason } from "../types/developerApi";
import {
  awareTimestamp,
  isMonitoringUuid,
  MonitoringValidationError,
  object,
  text,
} from "./monitoringValidation";
import { oegRequest } from "./oegRequest";

const URL = "/api/oeg/platform/v1/developer/usage-subscriptions";
const metrics = ["cpu_millicores", "memory_bytes"] as const;
const levels = ["unknown", "below", "above"] as const;
const reasons = [
  "http_error",
  "timeout",
  "unreachable",
  "gone",
  "credential_expired",
  "credential_revoked",
  "credential_unusable",
  "failed",
];

export type UsageMetric = (typeof metrics)[number];
export type UsageLevel = (typeof levels)[number];

/** A developer's subscription to an application's CPU or memory total (issue 6.3). */
export type UsageSubscription = {
  subscription_id: string;
  app_id: string;
  metric: UsageMetric;
  threshold: number;
  /** Scheme, host, port and path only. */
  sink: string;
  created_at: string;
  /** The level last notified; unknown until the first measurement. */
  level: UsageLevel;
  last_value: number | null;
  last_checked_at: string | null;
  last_notification: {
    attempted_at: string;
    delivered: boolean;
    reason: NotificationFailureReason | null;
    http_status: number | null;
  } | null;
};

export type NewUsageSubscription = {
  app_id: string;
  metric: UsageMetric;
  threshold: number;
  sink: string;
};

function oneOf<T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    throw new MonitoringValidationError(name);
  return value as T;
}

function number(value: unknown, name: string, nullable = false): number | null {
  if (nullable && value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new MonitoringValidationError(name);
  return value;
}

export function parseUsageSubscription(value: unknown): UsageSubscription {
  const row = object(value, "usage subscription");
  if (!isMonitoringUuid(row.subscription_id))
    throw new MonitoringValidationError("usage subscription id");
  text(row.app_id, "usage subscription app");
  text(row.sink, "usage subscription sink");
  awareTimestamp(row.created_at, "usage subscription created_at");
  if (row.last_checked_at !== null)
    awareTimestamp(row.last_checked_at, "usage subscription last_checked_at");
  let last: UsageSubscription["last_notification"] = null;
  if (row.last_notification !== null) {
    const result = object(row.last_notification, "usage subscription last notification");
    awareTimestamp(result.attempted_at, "usage notification attempted_at");
    if (typeof result.delivered !== "boolean")
      throw new MonitoringValidationError("usage notification delivered");
    last = {
      attempted_at: result.attempted_at,
      delivered: result.delivered,
      reason:
        result.reason === null
          ? null
          : (oneOf(
              result.reason,
              reasons,
              "usage notification reason",
            ) as NotificationFailureReason),
      http_status: number(result.http_status, "usage notification status", true),
    };
  }
  return {
    subscription_id: row.subscription_id,
    app_id: row.app_id as string,
    metric: oneOf(row.metric, metrics, "usage subscription metric"),
    threshold: number(row.threshold, "usage subscription threshold")!,
    sink: row.sink as string,
    created_at: row.created_at,
    level: oneOf(row.level, levels, "usage subscription level"),
    last_value: number(row.last_value, "usage subscription last value", true),
    last_checked_at: row.last_checked_at as string | null,
    last_notification: last,
  };
}

export async function loadUsageSubscriptions(signal: AbortSignal): Promise<UsageSubscription[]> {
  const body = await oegRequest("GET", URL, signal);
  if (!Array.isArray(body)) throw new MonitoringValidationError("usage subscriptions");
  return body.map(parseUsageSubscription);
}

export async function createUsageSubscription(
  subscription: NewUsageSubscription,
  signal: AbortSignal,
): Promise<UsageSubscription> {
  return parseUsageSubscription(await oegRequest("POST", URL, signal, subscription));
}

export async function deleteUsageSubscription(id: string, signal: AbortSignal): Promise<void> {
  if (!isMonitoringUuid(id)) throw new MonitoringValidationError("usage subscription id");
  await oegRequest("DELETE", `${URL}/${id}`, signal);
}

/** The developer enters CPU in cores and memory in MiB; OEG stores millicores and bytes. */
export const metricUnits: Record<UsageMetric, { label: string; unit: string; factor: number }> = {
  cpu_millicores: { label: "CPU", unit: "cores", factor: 1000 },
  memory_bytes: { label: "Memory", unit: "MiB", factor: 1024 * 1024 },
};

export function formatUsage(metric: UsageMetric, value: number): string {
  const { unit, factor } = metricUnits[metric];
  const shown = value / factor;
  return `${shown.toLocaleString("en", { maximumFractionDigits: shown < 10 ? 2 : 0 })} ${unit}`;
}
