import type {
  AppDeployment,
  AppInstance,
  Application,
  DeveloperAlert,
  DeveloperOperation,
  EdgeCloudZone,
  FailureReason,
} from "../types/developerApi";

/**
 * Developer application monitoring (issue 8.2), built only from the CAMARA Edge
 * Application Management data the developer can already read: applications,
 * instances, deployments and zones. Resource usage arrives with developer resource
 * monitoring (issue 3.5).
 */

/** One status per application, worst first (docs/ui-principles.md §5.1). */
export type AppHealth = "attention" | "in-progress" | "running" | "not-deployed" | "unknown";

export const APP_HEALTH_ORDER: AppHealth[] = [
  "attention",
  "in-progress",
  "running",
  "unknown",
  "not-deployed",
];

export type MonitoredInstance = AppInstance & {
  appName: string;
  zoneName: string;
  /** The operator that runs the zone (CAMARA edgeCloudProvider). */
  operator: string;
};

export type ApplicationSummary = {
  app: Application;
  health: AppHealth;
  instances: MonitoredInstance[];
  deployments: AppDeployment[];
  ready: number;
  failed: number;
  inProgress: number;
  operators: string[];
  zones: string[];
};

export type MonitoringTotals = {
  applications: number;
  deployedApplications: number;
  readyInstances: number;
  totalInstances: number;
  failedInstances: number;
  inProgressInstances: number;
};

const UNKNOWN_OPERATOR = "Unknown operator";

export function presentInstances(
  instances: AppInstance[],
  apps: Application[],
  zones: EdgeCloudZone[],
): MonitoredInstance[] {
  const appsById = new Map(apps.map((app) => [app.appId, app]));
  const zonesById = new Map(zones.map((zone) => [zone.edgeCloudZoneId, zone]));
  return instances.map((instance) => {
    const zone = instance.edgeCloudZoneId ? zonesById.get(instance.edgeCloudZoneId) : undefined;
    return {
      ...instance,
      appName: appsById.get(instance.appId)?.name ?? instance.appId,
      zoneName: zone?.edgeCloudZoneName ?? instance.edgeCloudZoneId ?? "Not placed",
      operator: zone?.edgeCloudProvider || UNKNOWN_OPERATOR,
    };
  });
}

function healthOf(instances: MonitoredInstance[]): AppHealth {
  if (instances.length === 0) return "not-deployed";
  if (instances.some((instance) => instance.status === "failed")) return "attention";
  if (
    instances.some(
      (instance) => instance.status === "instantiating" || instance.status === "terminating",
    )
  )
    return "in-progress";
  if (instances.some((instance) => instance.status === "ready")) return "running";
  return "unknown";
}

const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));

export function summarizeApplications(
  apps: Application[],
  instances: MonitoredInstance[],
  deployments: AppDeployment[],
): ApplicationSummary[] {
  return apps
    .map((app) => {
      const own = instances.filter((instance) => instance.appId === app.appId);
      return {
        app,
        health: healthOf(own),
        instances: own,
        deployments: deployments.filter((deployment) => deployment.appId === app.appId),
        ready: own.filter((instance) => instance.status === "ready").length,
        failed: own.filter((instance) => instance.status === "failed").length,
        inProgress: own.filter(
          (instance) => instance.status === "instantiating" || instance.status === "terminating",
        ).length,
        operators: unique(own.map((instance) => instance.operator)),
        zones: unique(own.map((instance) => instance.zoneName)),
      };
    })
    .sort(
      (a, b) =>
        APP_HEALTH_ORDER.indexOf(a.health) - APP_HEALTH_ORDER.indexOf(b.health) ||
        a.app.name.localeCompare(b.app.name),
    );
}

export function monitoringTotals(summaries: ApplicationSummary[]): MonitoringTotals {
  return summaries.reduce<MonitoringTotals>(
    (totals, summary) => ({
      applications: totals.applications + 1,
      deployedApplications: totals.deployedApplications + (summary.instances.length > 0 ? 1 : 0),
      readyInstances: totals.readyInstances + summary.ready,
      totalInstances: totals.totalInstances + summary.instances.length,
      failedInstances: totals.failedInstances + summary.failed,
      inProgressInstances: totals.inProgressInstances + summary.inProgress,
    }),
    {
      applications: 0,
      deployedApplications: 0,
      readyInstances: 0,
      totalInstances: 0,
      failedInstances: 0,
      inProgressInstances: 0,
    },
  );
}

export type MonitoringFilters = {
  app: string;
  operator: string;
  zone: string;
  health: string;
};

export const NO_FILTERS: MonitoringFilters = { app: "", operator: "", zone: "", health: "" };

/** Filters narrow the instances first, so every count and list agrees with them. */
export function filterSummaries(
  summaries: ApplicationSummary[],
  filters: MonitoringFilters,
): ApplicationSummary[] {
  const narrowed = summaries
    .filter((summary) => !filters.app || summary.app.appId === filters.app)
    .map((summary) => {
      if (!filters.operator && !filters.zone) return summary;
      const instances = summary.instances.filter(
        (instance) =>
          (!filters.operator || instance.operator === filters.operator) &&
          (!filters.zone || instance.edgeCloudZoneId === filters.zone),
      );
      return {
        ...summarizeApplications([summary.app], instances, summary.deployments)[0],
      };
    })
    .filter((summary) => (!filters.operator && !filters.zone) || summary.instances.length > 0);
  return filters.health
    ? narrowed.filter((summary) => summary.health === filters.health)
    : narrowed;
}

export type PresentedOperation = DeveloperOperation & {
  appName: string;
  zoneNames: string[];
  operators: string[];
};

export function presentOperations(
  operations: DeveloperOperation[],
  zones: EdgeCloudZone[],
): PresentedOperation[] {
  const zonesById = new Map(zones.map((zone) => [zone.edgeCloudZoneId, zone]));
  return operations.map((operation) => {
    const ids = operation.instances.map((i) => i.edge_cloud_zone_id);
    return {
      ...operation,
      appName: operation.app_name ?? "Unknown application",
      zoneNames: unique(ids.map((id) => zonesById.get(id)?.edgeCloudZoneName ?? id)),
      operators: unique(ids.map((id) => zonesById.get(id)?.edgeCloudProvider || UNKNOWN_OPERATOR)),
    };
  });
}

/**
 * Operations follow the same filters as the applications table: one of the visible
 * applications and, for a zone or operator, an instance there. Only deploy operations
 * list their instances, so those two filters leave the others out.
 */
export function filterOperations(
  operations: PresentedOperation[],
  filters: MonitoringFilters,
  visibleAppIds: Set<string>,
): PresentedOperation[] {
  if (!Object.values(filters).some(Boolean)) return operations;
  return operations.filter(
    (operation) =>
      operation.app_id !== null &&
      visibleAppIds.has(operation.app_id) &&
      (!filters.operator || operation.operators.includes(filters.operator)) &&
      (!filters.zone || operation.instances.some((i) => i.edge_cloud_zone_id === filters.zone)),
  );
}

/** Why each instance's deployment failed, by instance id. */
export function failureReasons(operations: DeveloperOperation[]): Map<string, FailureReason> {
  const reasons = new Map<string, FailureReason>();
  for (const operation of operations) {
    if (!operation.failure_reason) continue;
    for (const instance of operation.instances)
      reasons.set(instance.app_instance_id, operation.failure_reason);
  }
  return reasons;
}

export type AttentionAlert = {
  alert: DeveloperAlert;
  operation: PresentedOperation | null;
};

/**
 * Alerts the list of failed instances does not already cover. A failed deployment shows
 * up as its failed instances, and needs nothing more once those are deleted.
 */
export function attentionAlerts(
  alerts: DeveloperAlert[],
  operations: PresentedOperation[],
  visible: PresentedOperation[],
  filtered: boolean,
): AttentionAlert[] {
  const byId = new Map(operations.map((o) => [o.operation_id, o]));
  const visibleIds = new Set(visible.map((o) => o.operation_id));
  return alerts
    .map((alert) => ({
      alert,
      operation: byId.get(alert.operation_id ?? "") ?? null,
    }))
    .filter(
      ({ alert, operation }) =>
        (!filtered || (operation !== null && visibleIds.has(operation.operation_id))) &&
        (alert.kind === "operation_slow" || operation?.operation_type !== "deploy"),
    );
}

export function operationDuration(operation: DeveloperOperation, now: number | null): string {
  const running = operation.status === "PENDING" || operation.status === "IN_PROGRESS";
  const end = operation.completed_at ? Date.parse(operation.completed_at) : running ? now : null;
  if (!operation.started_at || end === null) return "—";
  const seconds = Math.max(0, Math.round((end - Date.parse(operation.started_at)) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes} min ${seconds % 60} s`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
