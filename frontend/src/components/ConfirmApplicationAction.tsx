import { useRef, useState } from "react";
import { MONITORING_TIMEOUT_MS } from "../hooks/useMonitoringEndpoint";
import { managementFailure } from "../lib/applicationManagement";

type Action = "terminate-instance" | "terminate-deployment" | "unregister";
type State =
  | { kind: "idle" | "confirming" | "pending" }
  | { kind: "accepted" }
  | { kind: "failed"; message: string };

export function ConfirmApplicationAction({
  action,
  label,
  confirmation,
  acceptedMessage,
  disabled = false,
  describedBy,
  triggerClassName = "secondary-button",
  onRun,
  onSettled,
}: {
  action: Action;
  label: string;
  confirmation: string;
  acceptedMessage: string;
  disabled?: boolean;
  /** Explains a disabled or risky action next to its trigger. */
  describedBy?: string;
  triggerClassName?: string;
  onRun: (signal: AbortSignal) => Promise<void>;
  onSettled: () => void;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const pending = useRef(false);

  async function run() {
    if (pending.current) return;
    pending.current = true;
    setState({ kind: "pending" });
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
    try {
      await onRun(request.signal);
      setState({ kind: "accepted" });
    } catch (error) {
      setState({
        kind: "failed",
        message: request.signal.aborted
          ? "The request could not be confirmed. Refresh Application details before trying again."
          : managementFailure(error, action),
      });
    } finally {
      window.clearTimeout(deadline);
      pending.current = false;
      onSettled();
    }
  }

  if (state.kind === "accepted")
    return (
      <p role="status" className="text-xs text-amber-900">
        {acceptedMessage}
      </p>
    );

  if (state.kind === "confirming" || state.kind === "pending") {
    const busy = state.kind === "pending";
    return (
      <div role="group" aria-label={`Confirm ${label}`}>
        <p className="text-sm">{confirmation}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="primary-button"
            autoFocus
            disabled={busy || disabled}
            onClick={() => void run()}
          >
            {busy ? "Sending…" : `Confirm ${label.toLowerCase()}`}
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
  }

  return (
    <div>
      <button
        type="button"
        className={triggerClassName}
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => setState({ kind: "confirming" })}
      >
        {label}
      </button>
      {state.kind === "failed" && (
        <p role="status" className="mt-2 text-xs text-amber-900">
          {state.message}
        </p>
      )}
    </div>
  );
}
