import { useRef, useState, type FormEvent } from "react";
import { MONITORING_TIMEOUT_MS, useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import { MonitoringApiError } from "../lib/monitoringApi";
import { classifyMonitoringError } from "../lib/monitoringError";
import {
  createUsageSubscription,
  deleteUsageSubscription,
  formatUsage,
  loadUsageSubscriptions,
  metricUnits,
  type UsageMetric,
  type UsageSubscription,
} from "../lib/usageSubscriptions";
import { reasonText } from "./NotificationFailures";
import { StatusLabel, type StatusTone } from "./StatusLabel";
import { UtcTime } from "./UtcTime";

const levels: Record<UsageSubscription["level"], { label: string; tone: StatusTone }> = {
  unknown: { label: "Not measured yet", tone: "neutral" },
  below: { label: "Within the limit", tone: "ok" },
  above: { label: "Above the limit", tone: "warning" },
};

function failure(error: unknown, action: "add" | "remove"): string {
  if (error instanceof MonitoringApiError) {
    if (error.status === 409)
      return "You have reached the maximum number of usage notifications. Remove one first.";
    if (error.status === 404)
      return action === "add"
        ? "This application is no longer registered."
        : "This notification no longer exists.";
    if (error.status === 400 || error.status === 422)
      return "The platform did not accept these values. Check the limit and the endpoint.";
  }
  switch (classifyMonitoringError(error).kind) {
    case "unauthenticated":
      return "Your session has ended. Sign in again through the Portal.";
    case "forbidden":
      return "Your account is not allowed to manage notifications.";
    default:
      return `The notification was not ${action === "add" ? "added" : "removed"}. Try again.`;
  }
}

/** Runs one write with the dashboard's request timeout. */
async function write<T>(action: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const request = new AbortController();
  const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
  try {
    return await action(request.signal);
  } finally {
    window.clearTimeout(deadline);
  }
}

function Row({ item, onChanged }: { item: UsageSubscription; onChanged: () => void }) {
  const [state, setState] = useState<"idle" | "confirming" | "removing">("idle");
  const [error, setError] = useState<string | null>(null);
  const { label } = metricUnits[item.metric];
  const name = `${label} above ${formatUsage(item.metric, item.threshold)}`;
  const last = item.last_notification;

  async function remove() {
    setState("removing");
    try {
      await write((signal) => deleteUsageSubscription(item.subscription_id, signal));
      setError(null);
    } catch (problem) {
      setError(failure(problem, "remove"));
      setState("idle");
    } finally {
      onChanged();
    }
  }

  return (
    <tr>
      <th scope="row" className="font-normal">
        <strong className="block font-medium">{name}</strong>
        <span className="block text-xs text-zinc-600 wrap-anywhere">{item.sink}</span>
      </th>
      <td>
        <StatusLabel {...levels[item.level]} />
        {item.last_value !== null && (
          <div className="text-xs text-zinc-600">
            Last read {formatUsage(item.metric, item.last_value)}
          </div>
        )}
      </td>
      <td>
        {!last ? (
          "None yet"
        ) : last.delivered ? (
          <>
            Delivered <UtcTime value={last.attempted_at} />
          </>
        ) : (
          <>
            <span className="text-amber-900">Not delivered</span>{" "}
            <UtcTime value={last.attempted_at} />
            <div className="text-xs text-zinc-600">
              {reasonText(last.reason, last.http_status)} It is sent again at the next check.
            </div>
          </>
        )}
      </td>
      <td>
        {state === "idle" ? (
          <button
            type="button"
            className="secondary-button"
            aria-label={`Remove ${name}`}
            onClick={() => setState("confirming")}
          >
            Remove
          </button>
        ) : (
          <div role="group" aria-label={`Confirm removing ${name}`}>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="primary-button"
                autoFocus
                disabled={state === "removing"}
                onClick={() => void remove()}
              >
                {state === "removing" ? "Removing…" : "Confirm remove"}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={state === "removing"}
                onClick={() => setState("idle")}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        <div role="status" className="text-sm">
          {error && <p className="mt-2 text-amber-900">{error}</p>}
        </div>
      </td>
    </tr>
  );
}

function AddForm({ appId, onAdded }: { appId: string; onAdded: () => void }) {
  const [metric, setMetric] = useState<UsageMetric>("cpu_millicores");
  const [limit, setLimit] = useState("");
  const [sink, setSink] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const pending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const value = Number(limit);
    if (!(Number.isFinite(value) && value > 0)) {
      setMessage({ ok: false, text: "Enter a limit greater than zero." });
      return;
    }
    if (!/^https:\/\/\S+$/.test(sink.trim())) {
      setMessage({ ok: false, text: "The endpoint must be an https:// URL." });
      return;
    }
    pending.current = true;
    setAdding(true);
    try {
      const created = await write((signal) =>
        createUsageSubscription(
          {
            app_id: appId,
            metric,
            threshold: value * metricUnits[metric].factor,
            sink: sink.trim(),
          },
          signal,
        ),
      );
      setLimit("");
      setSink("");
      setMessage({
        ok: true,
        text: `Added. You will be notified when ${metricUnits[metric].label.toLowerCase()} goes above ${formatUsage(created.metric, created.threshold)}.`,
      });
    } catch (problem) {
      setMessage({ ok: false, text: failure(problem, "add") });
    } finally {
      pending.current = false;
      setAdding(false);
      onAdded();
    }
  }

  const { unit } = metricUnits[metric];
  return (
    <form
      className="mt-4"
      onSubmit={(event) => void submit(event)}
      aria-label="Add a usage notification"
    >
      <div className="zone-filters application-filters">
        <label>
          Resource
          <select value={metric} onChange={(event) => setMetric(event.target.value as UsageMetric)}>
            <option value="cpu_millicores">CPU</option>
            <option value="memory_bytes">Memory</option>
          </select>
        </label>
        <label>
          Limit ({unit})
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </label>
        <label>
          Your endpoint
          <input
            type="url"
            placeholder="https://"
            required
            maxLength={2048}
            value={sink}
            onChange={(event) => setSink(event.target.value)}
          />
        </label>
        <button type="submit" className="primary-button" disabled={adding}>
          {adding ? "Adding…" : "Add notification"}
        </button>
      </div>
      <div role="status" className="text-sm">
        {message && (
          <p className={message.ok ? "data-status-ok" : "text-amber-900"}>{message.text}</p>
        )}
      </div>
    </form>
  );
}

/** Notifications when an application's total CPU or memory crosses a limit (issue 6.3). */
export function UsageSubscriptions({ appId }: { appId: string }) {
  const endpoint = useMonitoringEndpoint("usage-subscriptions", loadUsageSubscriptions);
  const mine = endpoint.data?.filter((item) => item.app_id.toLowerCase() === appId.toLowerCase());

  return (
    <section className="mt-8" aria-labelledby="usage-notifications-title">
      <h2 id="usage-notifications-title" className="section-title">
        Usage notifications
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        The platform posts to your endpoint when this application's total CPU or memory goes above a
        limit, and again when it is back within it. Usage is checked about every minute.
      </p>
      {endpoint.error && !endpoint.data ? (
        <p role="status" className="mt-2 text-sm text-amber-900">
          Usage notifications could not be loaded. The rest of the page is not affected. Refresh to
          try again.
        </p>
      ) : mine === undefined ? (
        <p role="status" className="mt-2 text-sm">
          Loading usage notifications…
        </p>
      ) : mine.length === 0 ? (
        <p className="mt-2 text-sm">No usage notifications for this application yet.</p>
      ) : (
        <div
          className="table-shell mt-3"
          role="region"
          aria-label="Usage notifications"
          tabIndex={0}
        >
          <table className="data-table federation-table">
            <caption className="sr-only">Usage notifications for this application</caption>
            <thead>
              <tr>
                <th scope="col">Notify when</th>
                <th scope="col">Now</th>
                <th scope="col">Last notification</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((item) => (
                <Row key={item.subscription_id} item={item} onChanged={endpoint.refresh} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!(endpoint.error && !endpoint.data) && <AddForm appId={appId} onAdded={endpoint.refresh} />}
    </section>
  );
}
