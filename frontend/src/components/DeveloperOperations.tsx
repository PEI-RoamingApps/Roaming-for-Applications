import { useState } from "react";
import { operationDuration, type PresentedOperation } from "../lib/developerMonitoring";
import type { DeveloperOperation, FailureReason } from "../types/developerApi";
import { StatusLabel, type StatusTone } from "./StatusLabel";
import { UtcTime } from "./UtcTime";

const RECENT_OPERATIONS = 10;

/** Plain reasons only: OEG keeps the technical cause for operators. */
export const failureReasonText: Record<FailureReason, string> = {
  rejected: "The request was rejected before it started.",
  timed_out: "The platform did not confirm the result in time.",
  partial: "Some instances could not be started.",
  failed: "The platform could not complete the operation.",
};

const types: Record<DeveloperOperation["operation_type"], string> = {
  deploy: "Deployment",
  scale: "Scaling",
  terminate: "Termination",
};

const statuses: Record<DeveloperOperation["status"], { label: string; tone: StatusTone }> = {
  PENDING: { label: "Waiting to start", tone: "neutral" },
  IN_PROGRESS: { label: "In progress", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "ok" },
  PARTIALLY_COMPLETED: { label: "Partly failed", tone: "error" },
  FAILED: { label: "Failed", tone: "error" },
};

export function DeveloperOperations({
  operations,
  now,
  showApplication = true,
}: {
  operations: PresentedOperation[];
  now: number | null;
  showApplication?: boolean;
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="table-shell mt-3" role="region" aria-label="Recent operations" tabIndex={0}>
        <table className="data-table federation-table">
          <caption className="sr-only">Recent operations, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Operation</th>
              {showApplication && <th scope="col">Application</th>}
              <th scope="col">Status</th>
              <th scope="col">Zones</th>
              <th scope="col">Started</th>
              <th scope="col" className="numeric-cell">
                Duration
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? operations : operations.slice(0, RECENT_OPERATIONS)).map((operation) => (
              <tr key={operation.operation_id}>
                <th scope="row">{types[operation.operation_type]}</th>
                {showApplication && <td>{operation.appName}</td>}
                <td>
                  <StatusLabel {...statuses[operation.status]} />
                  {operation.failure_reason && (
                    <div className="text-xs text-zinc-600">
                      {failureReasonText[operation.failure_reason] ?? failureReasonText.failed}
                    </div>
                  )}
                </td>
                <td>{operation.zoneNames.join(", ") || "—"}</td>
                <td>{operation.started_at ? <UtcTime value={operation.started_at} /> : "—"}</td>
                <td className="numeric-cell">{operationDuration(operation, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {operations.length > RECENT_OPERATIONS && (
        <button
          type="button"
          className="text-button mt-2"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show recent operations only" : `Show all ${operations.length} operations`}
        </button>
      )}
    </>
  );
}
