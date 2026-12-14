import { useState } from "react";
import type {
  DeveloperNotificationFailure,
  NotificationFailureReason,
} from "../types/developerApi";
import { UtcTime } from "./UtcTime";

const RECENT_FAILURES = 10;

const reasons: Record<NotificationFailureReason, string> = {
  http_error: "Your endpoint answered with an error.",
  timeout: "Your endpoint did not answer in time.",
  unreachable: "Your endpoint could not be reached.",
  gone: "Your endpoint answered 410 Gone, so it is no longer notified.",
  credential_expired: "Not sent: the token for your endpoint has expired.",
  credential_revoked: "Not sent: the token for your endpoint was revoked.",
  credential_unusable: "Not sent: the token for your endpoint could not be used.",
  failed: "The notification could not be delivered.",
};

const apis: Record<string, string> = {
  "edge-application-management": "Application status",
  "quality-on-demand": "Quality on demand",
  traffic_influence: "Traffic influence",
};

const operationTypes: Record<string, string> = {
  deploy: "Deployment",
  scale: "Scaling",
  terminate: "Termination",
};

export function reasonText(reason: NotificationFailureReason | null, httpStatus: number | null) {
  if (reason === "http_error" && httpStatus !== null)
    return `Your endpoint answered HTTP ${httpStatus}.`;
  return (reason && reasons[reason]) ?? reasons.failed;
}

export function notificationReason({ reason, http_status }: DeveloperNotificationFailure) {
  return reasonText(reason, http_status);
}

export function NotificationFailures({
  failures,
  showApplication = true,
}: {
  failures: DeveloperNotificationFailure[];
  showApplication?: boolean;
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div
        className="table-shell mt-3"
        role="region"
        aria-label="Failed notifications"
        tabIndex={0}
      >
        <table className="data-table federation-table">
          <caption className="sr-only">Notifications that were not delivered, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Attempted</th>
              <th scope="col">Notification</th>
              {showApplication && <th scope="col">Application</th>}
              <th scope="col">Endpoint</th>
              <th scope="col">Reason</th>
            </tr>
          </thead>
          <tbody>
            {(all ? failures : failures.slice(0, RECENT_FAILURES)).map((failure) => (
              <tr key={failure.delivery_id}>
                <th scope="row" className="font-normal">
                  {failure.attempted_at ? (
                    <UtcTime value={failure.attempted_at} />
                  ) : (
                    "Time not recorded"
                  )}
                  {failure.attempt > 1 && (
                    <div className="text-xs text-zinc-600">Attempt {failure.attempt}</div>
                  )}
                </th>
                <td>
                  {apis[failure.api_family] ?? failure.api_family}
                  <div className="text-xs text-zinc-600">
                    {operationTypes[failure.operation_type] ?? "Operation"}{" "}
                    <span title={failure.operation_id}>{failure.operation_id.slice(0, 8)}</span>
                  </div>
                </td>
                {showApplication && <td>{failure.app_name ?? "—"}</td>}
                <td className="wrap-anywhere">{failure.sink}</td>
                <td>{notificationReason(failure)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {failures.length > RECENT_FAILURES && (
        <button type="button" className="text-button mt-2" onClick={() => setAll(!all)}>
          {all ? "Show recent failures only" : `Show all ${failures.length} failures`}
        </button>
      )}
    </>
  );
}
