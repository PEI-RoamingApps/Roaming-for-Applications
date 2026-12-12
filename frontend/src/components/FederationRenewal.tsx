import { useRef, useState } from "react";
import { renewFederation, type PartnerFederation } from "../lib/federationApi";
import { formatUtcDate, renewalFailure } from "../lib/federationStatus";
import { MONITORING_TIMEOUT_MS } from "../hooks/useMonitoringEndpoint";

type State =
  | { kind: "idle" | "confirming" | "renewing" }
  | { kind: "renewed"; until: string }
  | { kind: "failed"; message: string };

export function FederationRenewal({
  federation: { partner, contextId, status },
  disabled,
  onSettled,
}: {
  federation: PartnerFederation;
  disabled: boolean;
  onSettled: () => void;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const pending = useRef(false);
  const renewable = contextId !== null && status === "available" && partner.status === "active";

  async function renew() {
    if (pending.current || !contextId) return;
    pending.current = true;
    setState({ kind: "renewing" });
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
    try {
      const { federationExpiryDate } = await renewFederation(partner.id, contextId, request.signal);
      setState({ kind: "renewed", until: federationExpiryDate });
    } catch (error) {
      setState({
        kind: "failed",
        message: request.signal.aborted
          ? "The renewal could not be confirmed. Wait a moment before trying again."
          : renewalFailure(error, partner.name),
      });
    } finally {
      window.clearTimeout(deadline);
      pending.current = false;
      onSettled();
    }
  }

  return (
    <section className="mt-8" aria-labelledby="renewal-title">
      <h2 id="renewal-title" className="section-title">
        Renewal
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        {partner.status !== "active"
          ? `The partner registration is ${partner.status}. Renewing needs it active.`
          : "Asks the partner to extend the federation. The partner sets the new expiry date."}
      </p>
      <div role="status" className="text-sm">
        {state.kind === "renewed" && (
          <p className="mt-2 data-status-ok">
            <span aria-hidden="true">●</span> Renewed. Valid until {formatUtcDate(state.until)}.
          </p>
        )}
        {state.kind === "failed" && <p className="mt-2 text-amber-900">{state.message}</p>}
      </div>
      {state.kind === "confirming" || state.kind === "renewing" ? (
        <div className="mt-3" role="group" aria-label="Confirm renewal">
          <p className="text-sm font-medium">Renew the federation with {partner.name}?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="primary-button"
              autoFocus
              disabled={state.kind === "renewing" || !renewable || disabled}
              onClick={() => void renew()}
            >
              {state.kind === "renewing" ? "Renewing…" : "Confirm renewal"}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={state.kind === "renewing"}
              onClick={() => setState({ kind: "idle" })}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="primary-button mt-3"
          disabled={!renewable || disabled}
          onClick={() => setState({ kind: "confirming" })}
        >
          Renew federation
        </button>
      )}
    </section>
  );
}
