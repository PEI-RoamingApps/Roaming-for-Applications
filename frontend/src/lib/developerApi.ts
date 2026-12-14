import type {
  AppDeployment,
  AppInstance,
  Application,
  DeveloperAlert,
  DeveloperNotificationFailure,
  DeveloperOperation,
  EdgeCloudZone,
} from "../types/developerApi";
import { parseComponentEndpointInfo } from "./applicationEndpoints";
import { MonitoringApiError } from "./monitoringApi";
import { awareTimestamp, MonitoringValidationError, object, text } from "./monitoringValidation";
import { oegRequest } from "./oegRequest";

export const APPLICATIONS_URL = "/api/oeg/edge-application-management/v0.1alpha1";
const DEVELOPER_URL = "/api/oeg/platform/v1/developer";
const ALERT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const NOTIFICATION_WINDOW_DAYS = 7;
const NOTIFICATION_LIMIT = 50;
const notificationReasons = [
  "http_error",
  "timeout",
  "unreachable",
  "gone",
  "credential_expired",
  "credential_revoked",
  "credential_unusable",
  "failed",
];

export type DeveloperActivity = { alerts: DeveloperAlert[]; operations: DeveloperOperation[] };
export type DeveloperMonitoring = {
  apps: Application[];
  instances: AppInstance[];
  deployments: AppDeployment[];
  zones: EdgeCloudZone[];
  /** Null when it could not be loaded: the rest of the page still works. */
  activity: DeveloperActivity | null;
  /** Notifications not delivered in the last week; null when they could not be loaded. */
  notifications: DeveloperNotificationFailure[] | null;
};

/** Checks that the answer is a list whose rows carry these text fields. */
function rows<T>(value: unknown, name: string, fields: (keyof T & string)[]): T[] {
  if (!Array.isArray(value)) throw new MonitoringValidationError(name);
  return value.map((item) => {
    const row = object(item, name);
    for (const field of fields) text(row[field], `${name}.${field}`);
    return row as T;
  });
}

function lists(row: object, name: string, fields: string[]): void {
  for (const field of fields)
    if (!Array.isArray((row as Record<string, unknown>)[field]))
      throw new MonitoringValidationError(`${name}.${field}`);
}

function oneOf(value: unknown, allowed: string[], name: string): void {
  if (typeof value !== "string" || !allowed.includes(value))
    throw new MonitoringValidationError(name);
}

function parseOperations(value: unknown): DeveloperOperation[] {
  const operations = rows<DeveloperOperation>(value, "operation", ["operation_id"]);
  for (const operation of operations) {
    oneOf(operation.operation_type, ["deploy", "scale", "terminate"], "operation.type");
    oneOf(
      operation.status,
      ["PENDING", "IN_PROGRESS", "COMPLETED", "PARTIALLY_COMPLETED", "FAILED"],
      "operation.status",
    );
    if (operation.started_at !== null) awareTimestamp(operation.started_at, "operation.started_at");
    if (operation.completed_at !== null)
      awareTimestamp(operation.completed_at, "operation.completed_at");
    rows(operation.instances, "operation.instance", ["app_instance_id", "edge_cloud_zone_id"]);
  }
  return operations;
}

function parseAlerts(value: unknown): DeveloperAlert[] {
  const alerts = rows<DeveloperAlert>(value, "alert", ["alert_id", "kind", "title"]);
  for (const alert of alerts) awareTimestamp(alert.first_seen_at, "alert.first_seen_at");
  return alerts;
}

export function parseNotificationFailures(value: unknown): DeveloperNotificationFailure[] {
  const failures = rows<DeveloperNotificationFailure>(value, "notification", [
    "delivery_id",
    "api_family",
    "sink",
    "operation_id",
    "operation_type",
  ]);
  for (const failure of failures) {
    oneOf(failure.state, ["failed", "gone", "skipped"], "notification.state");
    oneOf(failure.reason, notificationReasons, "notification.reason");
    if (failure.attempted_at !== null)
      awareTimestamp(failure.attempted_at, "notification.attempted_at");
    if (
      failure.http_status !== null &&
      !(
        Number.isInteger(failure.http_status) &&
        failure.http_status >= 100 &&
        failure.http_status < 600
      )
    )
      throw new MonitoringValidationError("notification.http_status");
    if (!Number.isInteger(failure.attempt) || failure.attempt < 1)
      throw new MonitoringValidationError("notification.attempt");
    if (failure.app_name !== null) text(failure.app_name, "notification.app_name");
    if (failure.app_id !== null) text(failure.app_id, "notification.app_id");
  }
  return failures;
}

async function loadNotifications(
  signal: AbortSignal,
): Promise<DeveloperNotificationFailure[] | null> {
  const query = new URLSearchParams({
    since: new Date(Date.now() - NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    limit: String(NOTIFICATION_LIMIT),
  });
  try {
    return parseNotificationFailures(
      await oegRequest("GET", `${DEVELOPER_URL}/notification-failures?${query}`, signal),
    );
  } catch (error) {
    // Same as activity: only a lost session hides the whole page.
    if (signal.aborted || (error instanceof MonitoringApiError && error.status === 401))
      throw error;
    return null;
  }
}

async function loadActivity(signal: AbortSignal): Promise<DeveloperActivity | null> {
  const since = new URLSearchParams({
    since: new Date(Date.now() - ALERT_WINDOW_MS).toISOString(),
  });
  try {
    const [alerts, operations] = await Promise.all([
      oegRequest("GET", `${DEVELOPER_URL}/alerts?${since}`, signal).then(parseAlerts),
      oegRequest("GET", `${DEVELOPER_URL}/operations`, signal).then(parseOperations),
    ]);
    return { alerts, operations };
  } catch (error) {
    // A lost session hides everything; any other failure only hides this part.
    if (signal.aborted || (error instanceof MonitoringApiError && error.status === 401))
      throw error;
    return null;
  }
}

async function loadDeployments(signal: AbortSignal): Promise<AppDeployment[]> {
  try {
    const deployments = rows<AppDeployment>(
      await oegRequest("GET", `${APPLICATIONS_URL}/deployments`, signal),
      "deployment",
      ["appDeploymentId", "appDeploymentName", "appId"],
    );
    for (const row of deployments) lists(row, "deployment", ["edgeCloudZones", "appInstances"]);
    return deployments;
  } catch (error) {
    // OEG answers 501 where multi-zone deployments are not implemented.
    if (error instanceof MonitoringApiError && error.status === 501) return [];
    throw error;
  }
}

/** Everything the signed-in developer may see about their own applications. */
export async function loadDeveloperMonitoring(signal: AbortSignal): Promise<DeveloperMonitoring> {
  const read = (path: string) => oegRequest("GET", `${APPLICATIONS_URL}${path}`, signal);
  const [apps, instances, deployments, zones, activity, notifications] = await Promise.all([
    read("/apps").then((body) => rows<Application>(body, "application", ["appId", "name"])),
    read("/appinstances").then((body) => {
      const instances = rows<AppInstance>(body, "instance", [
        "appInstanceId",
        "appId",
        "name",
        "status",
      ]);
      for (const instance of instances) {
        instance.componentEndpointInfo = parseComponentEndpointInfo(
          instance.componentEndpointInfo,
          "instance.componentEndpointInfo",
        );
      }
      return instances;
    }),
    loadDeployments(signal),
    read("/edge-cloud-zones").then((body) =>
      rows<EdgeCloudZone>(body, "zone", ["edgeCloudZoneId", "edgeCloudZoneName"]),
    ),
    loadActivity(signal),
    loadNotifications(signal),
  ]);
  return { apps, instances, deployments, zones, activity, notifications };
}
