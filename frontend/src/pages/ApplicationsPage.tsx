import { ApplicationHistory, MeasurementValue } from "../components/ApplicationConsumption";
import { loadDeveloperUsage, resourceKeys } from "../lib/developerUsage";
import { historicalMetrics } from "../lib/historicalMonitoring";
import { useEffect, useState, type ReactNode } from "react";
import { ApplicationDeployment } from "../components/ApplicationDeployment";
import { ApplicationRegistration } from "../components/ApplicationRegistration";
import { AccessEndpoints } from "../components/AccessEndpoints";
import { ConfirmApplicationAction } from "../components/ConfirmApplicationAction";
import { DeveloperOperations, failureReasonText } from "../components/DeveloperOperations";
import { NotificationFailures } from "../components/NotificationFailures";
import { UsageSubscriptions } from "../components/UsageSubscriptions";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { useSession } from "../components/SessionGuard";
import { StatusLabel, type StatusTone } from "../components/StatusLabel";
import { UtcTime } from "../components/UtcTime";
import { useHashFilters } from "../hooks/useHashFilters";
import { useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  loadDeveloperMonitoring,
  NOTIFICATION_WINDOW_DAYS,
  type DeveloperMonitoring,
} from "../lib/developerApi";
import {
  terminateDeployment,
  terminateInstance,
  unregisterApplication,
} from "../lib/applicationManagement";
import {
  APP_HEALTH_ORDER,
  attentionAlerts,
  failureReasons,
  filterOperations,
  filterSummaries,
  monitoringTotals,
  NO_FILTERS,
  presentInstances,
  presentOperations,
  summarizeApplications,
  type AppHealth,
  type ApplicationSummary,
  type AttentionAlert,
  type MonitoredInstance,
  type MonitoringFilters,
} from "../lib/developerMonitoring";
import type { FailureReason } from "../types/developerApi";

const healthLabels: Record<AppHealth, { label: string; tone: StatusTone }> = {
  attention: { label: "Needs attention", tone: "error" },
  "in-progress": { label: "In progress", tone: "warning" },
  running: { label: "Running", tone: "ok" },
  "not-deployed": { label: "Not deployed", tone: "neutral" },
  unknown: { label: "Unknown", tone: "neutral" },
};

const instanceLabels: Partial<Record<string, { label: string; tone: StatusTone }>> = {
  ready: { label: "Running", tone: "ok" },
  instantiating: { label: "Starting", tone: "warning" },
  terminating: { label: "Terminating", tone: "warning" },
  failed: { label: "Failed", tone: "error" },
};

const plural = (count: number, noun: string) =>
  `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

function FilterChips({
  filters,
  apps,
  zones,
  onRemove,
  onClear,
}: {
  filters: MonitoringFilters;
  apps: { appId: string; name: string }[];
  zones: { edgeCloudZoneId: string; edgeCloudZoneName: string }[];
  onRemove: (key: keyof MonitoringFilters) => void;
  onClear: () => void;
}) {
  const chips: { key: keyof MonitoringFilters; label: string; value: string }[] = [];
  if (filters.app)
    chips.push({
      key: "app",
      label: "Application",
      value: apps.find((app) => app.appId === filters.app)?.name ?? filters.app,
    });
  if (filters.operator) chips.push({ key: "operator", label: "Operator", value: filters.operator });
  if (filters.zone)
    chips.push({
      key: "zone",
      label: "Zone",
      value:
        zones.find((zone) => zone.edgeCloudZoneId === filters.zone)?.edgeCloudZoneName ??
        filters.zone,
    });
  if (filters.health)
    chips.push({
      key: "health",
      label: "Status",
      value: healthLabels[filters.health as AppHealth]?.label ?? filters.health,
    });
  if (chips.length === 0) return null;
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Active filters"
    >
      <ul className="flex flex-wrap gap-2">
        {chips.map(({ key, label, value }) => (
          <li key={key}>
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700"
              aria-label={`Remove ${label} filter: ${value}`}
              onClick={() => onRemove(key)}
            >
              {label}: {value}
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="text-button" onClick={onClear}>
        Clear all
      </button>
    </div>
  );
}

function ActivityDetails({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="section-disclosure activity-details mt-2">
      <summary className="activity-summary">{summary}</summary>
      {children}
    </details>
  );
}

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All</option>
        {value && !options.some(([option]) => option === value) && (
          <option value={value}>No longer listed</option>
        )}
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Attention({
  instances,
  reasons,
  alerts,
}: {
  instances: MonitoredInstance[];
  reasons: Map<string, FailureReason>;
  alerts: AttentionAlert[];
}) {
  return (
    <section className="monitoring-warning mt-6" aria-labelledby="attention-title">
      <h2 id="attention-title" className="font-semibold">
        <span aria-hidden="true">▲</span> Needs attention
      </h2>
      {instances.length > 0 && (
        <>
          <ul className="mt-2 space-y-1">
            {instances.map((instance) => {
              const reason = reasons.get(instance.appInstanceId);
              return (
                <li key={instance.appInstanceId}>
                  <strong>{instance.name}</strong> of {instance.appName} failed in{" "}
                  {instance.zoneName} ({instance.operator}).
                  {reason && ` ${failureReasonText[reason] ?? ""}`}
                </li>
              );
            })}
          </ul>
          <p className="mt-2">
            Delete the failed instance and deploy it again. If it keeps failing, contact the
            operator of that zone.
          </p>
        </>
      )}
      {alerts.length > 0 && (
        <ul className="mt-2 space-y-1">
          {alerts.map(({ alert, operation }) => (
            <li key={alert.alert_id}>
              <strong>{alert.title}</strong>
              {operation && ` · ${operation.appName}`} · since{" "}
              <UtcTime value={alert.first_seen_at} />.{" "}
              {alert.kind === "operation_slow"
                ? "No action needed yet. This clears when it finishes."
                : "Try again. If it keeps failing, contact the platform operator."}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ApplicationsTable({
  summaries,
  search,
}: {
  summaries: ApplicationSummary[];
  search: string;
}) {
  return (
    <div className="table-shell mt-3" role="region" aria-label="Applications" tabIndex={0}>
      <table className="data-table federation-table">
        <caption className="sr-only">Applications</caption>
        <thead>
          <tr>
            <th scope="col">Application</th>
            <th scope="col">Status</th>
            <th scope="col" className="numeric-cell">
              Running
            </th>
            <th scope="col" className="numeric-cell">
              Instances
            </th>
            <th scope="col">Operators</th>
            <th scope="col">Zones</th>
          </tr>
        </thead>
        <tbody>
          {summaries.map(({ app, health, ready, instances, operators, zones }) => (
            <tr key={app.appId}>
              <th scope="row">
                <a
                  className="text-link"
                  href={`#/applications/${encodeURIComponent(app.appId)}${search}`}
                >
                  {app.name}
                </a>
                <div className="text-xs font-normal text-zinc-600">Version {app.version}</div>
              </th>
              <td>
                <StatusLabel {...healthLabels[health]} />
              </td>
              <td className="numeric-cell">{ready}</td>
              <td className="numeric-cell">{instances.length}</td>
              <td>{operators.join(", ") || "—"}</td>
              <td>{zones.join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ApplicationDetails({
  summary,
  canManage,
  onChanged,
}: {
  summary: ApplicationSummary;
  canManage: boolean;
  onChanged: () => void;
}) {
  const appId = summary.app.appId;
  const usage = useMonitoringEndpoint(`developer-live:${appId}`, (signal) =>
    loadDeveloperUsage(appId, signal),
  );
  const totals = usage.data?.totals[0];
  return (
    <>
      <section className="mt-6" aria-labelledby="consumption-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="consumption-title" className="section-title">
            Application consumption
          </h2>
          <button
            type="button"
            className="text-button"
            onClick={usage.refresh}
            disabled={usage.loading || usage.refreshing || usage.checking}
          >
            Refresh usage
          </button>
        </div>
        <MonitoringStatus label="application consumption" endpoint={usage} />
        {totals && (
          <dl className="metric-summary mt-3" aria-label="Application totals">
            {resourceKeys.map((metric) => (
              <div key={metric}>
                <dt className="metric-title">{historicalMetrics[metric].name}</dt>
                <dd className="metric-value">
                  <MeasurementValue metric={metric} item={totals[metric]} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {totals && resourceKeys.some((metric) => totals[metric].quality === "provisional") && (
          <p className="mt-2 text-sm text-amber-900">
            Provisional totals include measured usage from verified workloads only. Some
            measurements are unavailable or incomplete.
          </p>
        )}
      </section>
      <section className="mt-6" aria-labelledby="instances-title">
        <h2 id="instances-title" className="section-title">
          Instances
        </h2>
        {summary.instances.length === 0 ? (
          <p className="mt-2 text-sm">This application is not deployed.</p>
        ) : (
          <div className="table-shell mt-3" role="region" aria-label="Instances" tabIndex={0}>
            <table className="data-table federation-table">
              <caption className="sr-only">Instances of {summary.app.name}</caption>
              <thead>
                <tr>
                  <th scope="col">Instance</th>
                  <th scope="col">Status</th>
                  <th scope="col">Operator</th>
                  <th scope="col">Zone</th>
                  <th scope="col">Access endpoints</th>
                  <th scope="col">CPU</th>
                  <th scope="col">Memory</th>
                  {canManage && <th scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {summary.instances.map((instance) => {
                  const row = usage.data?.instances[instance.appInstanceId.toLowerCase()];
                  const hasReading =
                    row && row.zone_id === instance.edgeCloudZoneId?.toLowerCase();
                  const operatorId = hasReading ? row.operator_id : null;
                  const deployment = summary.deployments.find((item) =>
                    item.appInstances.includes(instance.appInstanceId),
                  );
                  return (
                    <tr key={instance.appInstanceId}>
                      <th scope="row">
                        {instance.name}
                        <details className="identifier-disclosure">
                          <summary>Technical details</summary>
                          <dl className="identifier-details">
                            <div>
                              <dt>Instance ID</dt>
                              <dd>
                                <code>{instance.appInstanceId}</code>
                              </dd>
                            </div>
                            <div>
                              <dt>Application ID</dt>
                              <dd>
                                <code>{instance.appId}</code>
                              </dd>
                            </div>
                            <div>
                              <dt>Zone ID</dt>
                              <dd>
                                <code>{instance.edgeCloudZoneId ?? "Not placed"}</code>
                              </dd>
                            </div>
                            <div>
                              <dt>Operator ID</dt>
                              <dd>
                                <code>{operatorId ?? "Unavailable"}</code>
                              </dd>
                            </div>
                          </dl>
                        </details>
                      </th>
                      <td>
                        <StatusLabel
                          {...(instanceLabels[instance.status] ?? {
                            label: "Unknown",
                            tone: "neutral",
                          })}
                        />
                      </td>
                      <td>{operatorId ?? instance.operator}</td>
                      <td>{instance.zoneName}</td>
                      <td>
                        {instance.componentEndpointInfo?.length ? (
                          <AccessEndpoints endpoints={instance.componentEndpointInfo} />
                        ) : (
                          "Not available"
                        )}
                      </td>
                      {hasReading && row.reason === "remote_or_unverified_zone" ? (
                        <td colSpan={2}>Unavailable · Remote or unverified zone</td>
                      ) : (
                        resourceKeys.map((metric) => (
                          <td key={metric}>
                            {usage.loading ? (
                              "Loading…"
                            ) : (
                              <MeasurementValue
                                metric={metric}
                                item={hasReading ? row.readings[0]?.[metric] : undefined}
                              />
                            )}
                          </td>
                        ))
                      )}
                      {canManage && (
                        <td>
                          {deployment ? (
                            <span className="text-xs text-zinc-600">
                              Terminate with {deployment.appDeploymentName}
                            </span>
                          ) : (
                            <ConfirmApplicationAction
                              action="terminate-instance"
                              label="Terminate Instance"
                              confirmation={`Terminate ${instance.name}? The workload will stop.`}
                              acceptedMessage="Termination requested. This Instance remains listed until OEG confirms it is gone."
                              disabled={instance.status === "terminating"}
                              onRun={(signal) => terminateInstance(instance.appInstanceId, signal)}
                              onSettled={onChanged}
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {summary.deployments.length > 0 && (
        <section className="mt-8" aria-labelledby="deployments-title">
          <h2 id="deployments-title" className="section-title">
            Deployments
          </h2>
          <ul className="mt-2 space-y-3 text-sm">
            {summary.deployments.map((deployment) => (
              <li key={deployment.appDeploymentId} className="flex flex-wrap items-center gap-3">
                <span>
                  <span className="font-medium">{deployment.appDeploymentName}</span> ·{" "}
                  {plural(deployment.edgeCloudZones.length, "zone")} ·{" "}
                  {plural(deployment.appInstances.length, "instance")}
                </span>
                {canManage && (
                  <ConfirmApplicationAction
                    action="terminate-deployment"
                    label="Terminate Deployment"
                    confirmation={`Terminate ${deployment.appDeploymentName} and all of its Instances?`}
                    acceptedMessage="Termination requested. This Deployment remains listed until OEG confirms it is gone."
                    onRun={(signal) => terminateDeployment(deployment.appDeploymentId, signal)}
                    onSettled={onChanged}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ApplicationHistory summary={summary} />
    </>
  );
}

function present(data: DeveloperMonitoring) {
  const instances = presentInstances(data.instances, data.apps, data.zones);
  return {
    instances,
    summaries: summarizeApplications(data.apps, instances, data.deployments),
    operations: presentOperations(data.activity?.operations ?? [], data.zones),
  };
}

/** The signed-in developer's own applications, on every operator they run on (issue 8.2). */
export function ApplicationsPage({ appId }: { appId: string }) {
  const endpoint = useMonitoringEndpoint("developer-applications", loadDeveloperMonitoring);
  const { filters, update, active, search } = useHashFilters();
  const { data, error, updatedAt } = endpoint;
  const view = data && present(data);
  const selected = view?.summaries.find(({ app }) => app.appId.toLowerCase() === appId);
  const user = useSession();
  const canManage = user.roles.includes("app-provider");
  const [registering, setRegistering] = useState(false);
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    setRegistering(false);
    setDeploying(false);
  }, [appId]);

  const header = (
    title: string,
    details: ReactNode,
    actions?: ReactNode,
    { actionsLabel }: { actionsLabel?: string } = {},
  ) => (
    <header className="page-header">
      <div>
        {appId && (
          <a href={`#/applications${search}`} className="text-button">
            <span aria-hidden="true">←</span> Applications
          </a>
        )}
        <h1 className={`page-title${appId ? " mt-2" : ""}`}>{title}</h1>
        {details}
        {error?.kind === "forbidden" ? (
          <p role="status" className="mt-2 text-sm text-amber-900">
            Your account does not have access to Edge Application Management. Ask the platform
            administrator for access.
          </p>
        ) : (
          <MonitoringStatus label="your applications" endpoint={endpoint} />
        )}
      </div>
      <div
        className="flex flex-wrap items-start gap-2"
        role={actionsLabel ? "group" : undefined}
        aria-label={actionsLabel}
      >
        {actions}
        <button
          type="button"
          className="secondary-button"
          disabled={endpoint.checking || endpoint.loading || endpoint.refreshing}
          onClick={endpoint.refresh}
        >
          Refresh
        </button>
      </div>
    </header>
  );
  const notifications = (forApp: string, collapsible = false) => {
    const failures = data?.notifications?.filter(
      (item) => !forApp || item.app_id?.toLowerCase() === forApp.toLowerCase(),
    );
    const body = (
      <>
        <p className="mt-1 text-sm text-zinc-600">
          Status notifications the platform could not deliver to your endpoints in the last{" "}
          {NOTIFICATION_WINDOW_DAYS} days.
        </p>
        {!failures ? (
          <p role="status" className="mt-2 text-sm text-amber-900">
            Failed notifications could not be loaded. The rest of the page is not affected. Refresh
            to try again.
          </p>
        ) : failures.length === 0 ? (
          <p className="mt-2 text-sm">Every notification was delivered.</p>
        ) : (
          <NotificationFailures failures={failures} showApplication={!forApp} />
        )}
      </>
    );
    if (collapsible) {
      return (
        <section className="mt-8 pb-10" aria-labelledby="notifications-title">
          <h2 id="notifications-title" className="section-title">
            Failed notifications
          </h2>
          {!failures ? (
            <p role="status" className="mt-2 text-sm text-amber-900">
              Failed notifications could not be loaded. The rest of the page is not affected.
              Refresh to try again.
            </p>
          ) : failures.length === 0 ? (
            <p className="mt-2 text-sm">Every notification was delivered.</p>
          ) : (
            <ActivityDetails
              summary={`Show ${plural(failures.length, "undelivered notification")}`}
            >
              <p className="mt-1 text-sm text-zinc-600">
                Status notifications the platform could not deliver to your endpoints in the last{" "}
                {NOTIFICATION_WINDOW_DAYS} days.
              </p>
              <NotificationFailures failures={failures} showApplication={!forApp} />
            </ActivityDetails>
          )}
        </section>
      );
    }
    return (
      <section className="mt-8 pb-10" aria-labelledby="notifications-title">
        <h2 id="notifications-title" className="section-title">
          Failed notifications
        </h2>
        {body}
      </section>
    );
  };
  const activityUnavailable = (
    <p role="status" className="mt-2 text-sm text-amber-900">
      Alerts and recent operations could not be loaded. The rest of the page is not affected.
      Refresh to try again.
    </p>
  );

  if (appId) {
    const operations =
      view?.operations.filter((item) => item.app_id?.toLowerCase() === appId) ?? [];
    const partiallyCompleted = operations.some(
      (item) => item.operation_type === "deploy" && item.status === "PARTIALLY_COMPLETED",
    );
    const unregisterBlocked =
      selected !== undefined &&
      (selected.instances.length > 0 || selected.deployments.length > 0);
    return (
      <>
        {header(
          selected?.app.name ?? (data ? "Application not found" : "Application"),
          selected ? (
            <p className="mt-1 text-sm text-zinc-600">
              Version {selected.app.version} · <StatusLabel {...healthLabels[selected.health]} />
            </p>
          ) : (
            data && (
              <p className="mt-1 text-sm text-zinc-600">
                It may have been deleted. Open one from the Applications page.
              </p>
            )
          ),
          selected && canManage ? (
            <>
              {!deploying && (
                <button type="button" className="primary-button" onClick={() => setDeploying(true)}>
                  Deploy
                </button>
              )}
              <div>
                <ConfirmApplicationAction
                  action="unregister"
                  label="Unregister Application"
                  confirmation={`Unregister ${selected.app.name}? Past operation history will remain available.`}
                  acceptedMessage="Unregistration requested. Refresh Applications to confirm the registration is gone."
                  disabled={unregisterBlocked || deploying}
                  triggerClassName="text-button quiet-danger-button"
                  onRun={(signal) => unregisterApplication(selected.app.appId, signal)}
                  onSettled={endpoint.refresh}
                />
                {unregisterBlocked && (
                  <p className="mt-1 max-w-xs text-xs text-zinc-600">
                    Terminate all Instances and Deployments, then wait until they are no longer
                    listed before unregistering.
                  </p>
                )}
              </div>
            </>
          ) : null,
          { actionsLabel: "Application page actions" },
        )}
        {selected && (
          <>
            {canManage && deploying && (
              <ApplicationDeployment
                app={{ appId: selected.app.appId, name: selected.app.name }}
                zones={data ? data.zones : null}
                onAccepted={endpoint.refresh}
                onCancel={() => setDeploying(false)}
              />
            )}
            <ApplicationDetails
              key={selected.app.appId}
              summary={selected}
              canManage={canManage}
              onChanged={endpoint.refresh}
            />
            <section className="mt-8 pb-10" aria-labelledby="operations-title">
              <h2 id="operations-title" className="section-title">
                Recent operations
              </h2>
              {!data?.activity ? (
                activityUnavailable
              ) : operations.length === 0 ? (
                <p className="mt-2 text-sm">No operations recorded for this application.</p>
              ) : (
                <>
                  <DeveloperOperations
                    operations={operations}
                    now={updatedAt}
                    showApplication={false}
                  />
                  {partiallyCompleted && (
                    <p className="mt-3 text-sm text-amber-900" role="status">
                      Some Instances of this Deployment could not be started. Instances that did
                      start remain running; nothing was rolled back. Deploy again to the Zones that
                      failed.
                    </p>
                  )}
                </>
              )}
            </section>
            <UsageSubscriptions appId={selected.app.appId} />
            {notifications(selected.app.appId)}
          </>
        )}
      </>
    );
  }

  const visible = view ? filterSummaries(view.summaries, filters) : [];
  const totals = monitoringTotals(visible);
  const operations = view
    ? filterOperations(view.operations, filters, new Set(visible.map(({ app }) => app.appId)))
    : [];
  const failed = visible.flatMap((summary) =>
    summary.instances.filter(({ status }) => status === "failed"),
  );
  const alerts = attentionAlerts(
    data?.activity?.alerts ?? [],
    view?.operations ?? [],
    operations,
    active,
  );
  const operators = [...new Set(view?.instances.map(({ operator }) => operator))].sort();
  const operationsSection = (
    <section className="mt-8 pb-10" aria-labelledby="operations-title">
      <h2 id="operations-title" className="section-title">
        Recent operations
      </h2>
      {data?.activity === null ? (
        activityUnavailable
      ) : operations.length === 0 ? (
        <p className="mt-2 text-sm">
          {active
            ? "No operations match these filters."
            : "No deployments, scalings or terminations yet."}
        </p>
      ) : (
        <>
          <ActivityDetails summary={`Show ${plural(operations.length, "operation")}`}>
            <DeveloperOperations operations={operations} now={updatedAt} />
          </ActivityDetails>
          <p className="mt-6 text-xs text-zinc-600">
            Open an application to compare CPU and memory usage across its instances.
          </p>
        </>
      )}
    </section>
  );

  return (
    <>
      {header(
        "Applications",
        <p className="mt-1.5 text-sm text-zinc-600">
          Status of your applications on every operator they run on.
        </p>,
        canManage && !registering ? (
          <button type="button" className="primary-button" onClick={() => setRegistering(true)}>
            Register application
          </button>
        ) : null,
      )}
      {registering ? (
        canManage && (
          <ApplicationRegistration
            zones={data ? data.zones : null}
            onExit={() => {
              setRegistering(false);
              endpoint.refresh();
            }}
            onRegistered={endpoint.refresh}
          />
        )
      ) : (
        <>
          {data && data.apps.length === 0 && (
            <>
              <p className="empty-table mt-6">You have no applications registered yet.</p>
              {operationsSection}
            </>
          )}
          {data && data.apps.length > 0 && (
            <>
              <div className="zone-filters application-filters mt-6">
                <Filter
                  label="Application"
                  value={filters.app}
                  options={data.apps.map((app) => [app.appId, app.name])}
                  onChange={(app) => update({ ...filters, app })}
                />
                <Filter
                  label="Operator"
                  value={filters.operator}
                  options={operators.map((operator) => [operator, operator])}
                  onChange={(operator) => update({ ...filters, operator })}
                />
                <Filter
                  label="Zone"
                  value={filters.zone}
                  options={data.zones.map((zone) => [zone.edgeCloudZoneId, zone.edgeCloudZoneName])}
                  onChange={(zone) => update({ ...filters, zone })}
                />
                <Filter
                  label="Status"
                  value={filters.health}
                  options={APP_HEALTH_ORDER.map((health) => [health, healthLabels[health].label])}
                  onChange={(health) => update({ ...filters, health })}
                />
              </div>
              <FilterChips
                filters={filters}
                apps={data.apps}
                zones={data.zones}
                onRemove={(key) => update({ ...filters, [key]: "" })}
                onClear={() => update(NO_FILTERS)}
              />

              <dl className="metric-summary mt-6">
                {[
                  [
                    "Applications deployed",
                    `${totals.deployedApplications} of ${totals.applications}`,
                  ],
                  ["Instances running", `${totals.readyInstances} of ${totals.totalInstances}`],
                  ["Failed instances", totals.failedInstances.toLocaleString()],
                  ["Instances in progress", totals.inProgressInstances.toLocaleString()],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="metric-title">{label}</dt>
                    <dd className="metric-value">{value}</dd>
                  </div>
                ))}
              </dl>

              {(failed.length > 0 || alerts.length > 0) && (
                <Attention
                  instances={failed}
                  reasons={failureReasons(view?.operations ?? [])}
                  alerts={alerts}
                />
              )}

              <section className="mt-8" aria-labelledby="applications-title">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 id="applications-title" className="section-title">
                    Your applications
                  </h2>
                  {active && (
                    <p className="text-sm text-zinc-600" role="status">
                      {visible.length} of {plural(data.apps.length, "application")}
                    </p>
                  )}
                </div>
                {visible.length === 0 ? (
                  <p className="empty-table mt-3">No applications match these filters.</p>
                ) : (
                  <ApplicationsTable summaries={visible} search={search} />
                )}
              </section>

              {operationsSection}
            </>
          )}
          {notifications(filters.app, true)}
        </>
      )}
    </>
  );
}
