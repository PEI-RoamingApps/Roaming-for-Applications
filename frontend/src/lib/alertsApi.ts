import {
  awareTimestamp,
  isMonitoringUuid,
  MonitoringValidationError,
  object,
  text,
} from "./monitoringValidation";
import { oegRequest } from "./oegRequest";

const BASE_URL = "/api/oeg/platform/v1/alerts";

export const alertKinds = [
  "operation_failed",
  "instance_failed",
  "operation_slow",
  "partner_unavailable",
] as const;
export const alertSeverities = ["critical", "warning", "info"] as const;
export const alertStatuses = ["active", "acknowledged", "resolved"] as const;

export type AlertKind = (typeof alertKinds)[number];
export type AlertSeverity = (typeof alertSeverities)[number];
export type AlertStatus = (typeof alertStatuses)[number];

/** An operator alert as OEG returns it (issue 6.2). */
export type OperatorAlert = {
  alert_id: string;
  kind: AlertKind;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  detail: string | null;
  tenant_id: string | null;
  app_provider_id: string | null;
  operation_id: string | null;
  resource_id: string | null;
  partner_id: string | null;
  context: Record<string, unknown>;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
};

/** Open alerts need action; resolved ones are the recent record. */
export type AlertView = "open" | "resolved";

function oneOf<T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    throw new MonitoringValidationError(name);
  return value as T;
}

function optionalText(value: unknown, name: string): string | null {
  if (value === null || value === undefined) return null;
  text(value, name);
  return value as string;
}

function optionalTimestamp(value: unknown, name: string): string | null {
  if (value === null || value === undefined) return null;
  awareTimestamp(value, name);
  return value;
}

export function parseAlert(value: unknown): OperatorAlert {
  const row = object(value, "alert");
  if (!isMonitoringUuid(row.alert_id)) throw new MonitoringValidationError("alert.alert_id");
  text(row.title, "alert.title");
  awareTimestamp(row.first_seen_at, "alert.first_seen_at");
  awareTimestamp(row.last_seen_at, "alert.last_seen_at");
  if (
    typeof row.occurrences !== "number" ||
    !Number.isInteger(row.occurrences) ||
    row.occurrences < 1
  )
    throw new MonitoringValidationError("alert.occurrences");
  const context =
    row.context === null || row.context === undefined ? {} : object(row.context, "alert.context");
  return {
    alert_id: row.alert_id,
    kind: oneOf(row.kind, alertKinds, "alert.kind"),
    severity: oneOf(row.severity, alertSeverities, "alert.severity"),
    status: oneOf(row.status, alertStatuses, "alert.status"),
    title: row.title as string,
    detail: optionalText(row.detail, "alert.detail"),
    tenant_id: optionalText(row.tenant_id, "alert.tenant_id"),
    app_provider_id: optionalText(row.app_provider_id, "alert.app_provider_id"),
    operation_id: optionalText(row.operation_id, "alert.operation_id"),
    resource_id: optionalText(row.resource_id, "alert.resource_id"),
    partner_id: optionalText(row.partner_id, "alert.partner_id"),
    context,
    occurrences: row.occurrences,
    first_seen_at: row.first_seen_at,
    last_seen_at: row.last_seen_at,
    acknowledged_at: optionalTimestamp(row.acknowledged_at, "alert.acknowledged_at"),
    acknowledged_by: optionalText(row.acknowledged_by, "alert.acknowledged_by"),
    resolved_at: optionalTimestamp(row.resolved_at, "alert.resolved_at"),
  };
}

export function parseAlerts(value: unknown): OperatorAlert[] {
  if (!Array.isArray(value)) throw new MonitoringValidationError("alerts");
  return value.map(parseAlert);
}

/** OEG lists newest first and defaults to open alerts (active and acknowledged). */
export async function loadAlerts(view: AlertView, signal: AbortSignal): Promise<OperatorAlert[]> {
  const query = view === "resolved" ? "?status=resolved" : "";
  return parseAlerts(await oegRequest("GET", `${BASE_URL}${query}`, signal));
}

export async function changeAlert(
  alertId: string,
  action: "acknowledge" | "resolve",
  signal: AbortSignal,
): Promise<OperatorAlert> {
  if (!isMonitoringUuid(alertId)) throw new MonitoringValidationError("alert.alert_id");
  return parseAlert(await oegRequest("POST", `${BASE_URL}/${alertId}/${action}`, signal));
}

const severityOrder: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };

/** Active before acknowledged, then by severity, then the most recent signal first. */
export function sortOpenAlerts(alerts: OperatorAlert[]): OperatorAlert[] {
  return [...alerts].sort(
    (a, b) =>
      Number(a.status === "acknowledged") - Number(b.status === "acknowledged") ||
      severityOrder[a.severity] - severityOrder[b.severity] ||
      Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at),
  );
}

export const kindLabels: Record<AlertKind, string> = {
  operation_failed: "Operation failed",
  instance_failed: "Instance failed",
  operation_slow: "Operation slow",
  partner_unavailable: "Partner unavailable",
};
