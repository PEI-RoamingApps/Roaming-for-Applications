import { useRef, useState } from "react";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { StatusLabel, type StatusTone } from "../components/StatusLabel";
import { UtcTime } from "../components/UtcTime";
import { MONITORING_TIMEOUT_MS, useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  changeAlert,
  kindLabels,
  loadAlerts,
  sortOpenAlerts,
  type AlertSeverity,
  type AlertView,
  type OperatorAlert,
} from "../lib/alertsApi";
import { MonitoringApiError } from "../lib/monitoringApi";
import { classifyMonitoringError } from "../lib/monitoringError";

const severityTones: Record<AlertSeverity, StatusTone> = {
  critical: "error",
  warning: "warning",
  info: "neutral",
};
const severityLabels: Record<AlertSeverity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
};

function actionFailure(error: unknown, action: "acknowledge" | "resolve"): string {
  if (error instanceof MonitoringApiError && error.status === 404)
    return "This alert no longer exists. Refresh the list.";
  switch (classifyMonitoringError(error).kind) {
    case "unauthenticated":
      return "Your session has ended. Sign in again through the Portal.";
    case "forbidden":
      return "Your session is not allowed to change alerts. Ask the platform administrator.";
    default:
      return `The alert was not ${action === "acknowledge" ? "acknowledged" : "resolved"}. Try again.`;
  }
}

function Source({ alert }: { alert: OperatorAlert }) {
  const context = alert.context.federation_context_id;
  if (alert.partner_id)
    return (
      <>
        <a href={`#/federation/${alert.partner_id.toLowerCase()}`} className="text-button">
          Open partner
        </a>
        {typeof context === "string" && (
          <p className="mt-1 text-xs text-zinc-600 wrap-anywhere">Federation {context}</p>
        )}
      </>
    );
  return (
    <>
      {alert.operation_id && (
        <p className="wrap-anywhere" title={alert.operation_id}>
          Operation {alert.operation_id.slice(0, 8)}
        </p>
      )}
      {alert.resource_id && (
        <p className="text-xs text-zinc-600 wrap-anywhere">Instance {alert.resource_id}</p>
      )}
      {alert.app_provider_id && (
        <p className="text-xs text-zinc-600 wrap-anywhere">Provider {alert.app_provider_id}</p>
      )}
      {!alert.operation_id && !alert.resource_id && !alert.app_provider_id && (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">No source recorded</span>
        </>
      )}
    </>
  );
}

function State({ alert }: { alert: OperatorAlert }) {
  if (alert.status === "resolved")
    return (
      <>
        <StatusLabel label="Resolved" tone="ok" />
        {alert.resolved_at && (
          <p className="mt-1 text-xs text-zinc-600">
            <UtcTime value={alert.resolved_at} />
          </p>
        )}
      </>
    );
  if (alert.status === "acknowledged")
    return (
      <>
        <StatusLabel label="Acknowledged" tone="neutral" />
        <p className="mt-1 text-xs text-zinc-600 wrap-anywhere">
          {alert.acknowledged_by ? `By ${alert.acknowledged_by}` : null}
          {alert.acknowledged_by && alert.acknowledged_at ? " · " : null}
          {alert.acknowledged_at && <UtcTime value={alert.acknowledged_at} />}
        </p>
      </>
    );
  return <StatusLabel label="Active" tone="warning" />;
}

type ActionState =
  | { kind: "idle" | "confirming" }
  | { kind: "pending"; action: "acknowledge" | "resolve" }
  | { kind: "failed"; message: string };

function Actions({ alert, onChanged }: { alert: OperatorAlert; onChanged: () => void }) {
  const [state, setState] = useState<ActionState>({ kind: "idle" });
  const pending = useRef(false);
  const label = alert.title;

  async function run(action: "acknowledge" | "resolve") {
    if (pending.current) return;
    pending.current = true;
    setState({ kind: "pending", action });
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
    try {
      await changeAlert(alert.alert_id, action, request.signal);
      setState({ kind: "idle" });
    } catch (error) {
      setState({ kind: "failed", message: actionFailure(error, action) });
    } finally {
      window.clearTimeout(deadline);
      pending.current = false;
      onChanged();
    }
  }

  if (alert.status === "resolved") return null;
  const busy = state.kind === "pending";

  if (state.kind === "confirming" || (busy && state.action === "resolve"))
    return (
      <div role="group" aria-label={`Confirm resolving ${label}`}>
        <p className="text-sm">Close it now? It opens again if the problem comes back.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="primary-button"
            autoFocus
            disabled={busy}
            onClick={() => void run("resolve")}
          >
            {busy ? "Resolving…" : "Confirm resolve"}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => setState({ kind: "idle" })}
          >
            Cancel
          </button>
        </div>
      </div>
    );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {alert.status === "active" && (
          <button
            type="button"
            className="secondary-button"
            aria-label={`Acknowledge ${label}`}
            disabled={busy}
            onClick={() => void run("acknowledge")}
          >
            {busy ? "Acknowledging…" : "Acknowledge"}
          </button>
        )}
        <button
          type="button"
          className="secondary-button"
          aria-label={`Resolve ${label}`}
          disabled={busy}
          onClick={() => setState({ kind: "confirming" })}
        >
          Resolve
        </button>
      </div>
      <div role="status" className="text-sm">
        {state.kind === "failed" && <p className="mt-2 text-amber-900">{state.message}</p>}
      </div>
    </>
  );
}

function AlertsTable({
  alerts,
  view,
  onChanged,
}: {
  alerts: OperatorAlert[];
  view: AlertView;
  onChanged: () => void;
}) {
  const title = view === "open" ? "Open alerts" : "Resolved alerts";
  return (
    <div className="table-shell mt-3" role="region" aria-label={title} tabIndex={0}>
      <table className="data-table federation-table">
        <caption className="sr-only">
          {view === "open"
            ? `${title}, active first, then by severity and most recent signal`
            : `${title}, newest first`}
        </caption>
        <thead>
          <tr>
            <th scope="col">Severity</th>
            <th scope="col">Alert</th>
            <th scope="col">Source</th>
            <th scope="col">Last seen</th>
            <th scope="col">Status</th>
            {view === "open" && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {alerts.map((alert) => (
            <tr key={alert.alert_id}>
              <td>
                <StatusLabel
                  label={severityLabels[alert.severity]}
                  tone={severityTones[alert.severity]}
                />
              </td>
              <th scope="row" className="font-normal">
                <strong className="block font-medium">{alert.title}</strong>
                <span className="block text-xs text-zinc-600">{kindLabels[alert.kind]}</span>
                {alert.detail && <p className="mt-1 text-sm wrap-anywhere">{alert.detail}</p>}
              </th>
              <td>
                <Source alert={alert} />
              </td>
              <td>
                <UtcTime value={alert.last_seen_at} />
                <p className="mt-1 text-xs text-zinc-600">
                  {alert.occurrences === 1 ? "Once" : `${alert.occurrences} times`} since{" "}
                  <UtcTime value={alert.first_seen_at} />
                </p>
              </td>
              <td>
                <State alert={alert} />
              </td>
              {view === "open" && (
                <td>
                  <Actions alert={alert} onChanged={onChanged} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AlertsPage() {
  const [view, setView] = useState<AlertView>("open");
  const alerts = useMonitoringEndpoint(`alerts:${view}`, (signal) => loadAlerts(view, signal));
  const rows = alerts.data ? (view === "open" ? sortOpenAlerts(alerts.data) : alerts.data) : null;
  const active = rows?.filter((alert) => alert.status === "active") ?? [];
  const critical = active.filter((alert) => alert.severity === "critical").length;

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Alerts</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Failed and slow operations and unavailable federation partners, raised by the gateway.
          </p>
          <MonitoringStatus label="alerts" endpoint={alerts} />
        </div>
        <button
          type="button"
          className="secondary-button"
          disabled={alerts.checking || alerts.loading || alerts.refreshing}
          onClick={alerts.refresh}
        >
          Refresh
        </button>
      </header>

      <fieldset className="mt-6">
        <legend className="sr-only">Alerts shown</legend>
        <div className="range-control flex-wrap">
          {(["open", "resolved"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={view === item ? "range-active" : ""}
              aria-pressed={view === item}
              onClick={() => setView(item)}
            >
              {item === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>
      </fieldset>

      {rows && view === "open" && (
        <dl className="metric-summary mt-4">
          <div>
            <dt className="metric-title">Active</dt>
            <dd className="mt-1 text-2xl font-semibold">{active.length}</dd>
          </div>
          <div>
            <dt className="metric-title">Critical</dt>
            <dd className="mt-1 text-2xl font-semibold">{critical}</dd>
          </div>
          <div>
            <dt className="metric-title">Acknowledged</dt>
            <dd className="mt-1 text-2xl font-semibold">{rows.length - active.length}</dd>
          </div>
        </dl>
      )}

      {rows &&
        (rows.length === 0 ? (
          <p className="mt-4 text-sm">
            {view === "open" ? "No open alerts." : "No resolved alerts yet."}
          </p>
        ) : (
          <AlertsTable alerts={rows} view={view} onChanged={alerts.refresh} />
        ))}
    </>
  );
}
