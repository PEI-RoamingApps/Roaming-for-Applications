import { useState } from "react";
import { FederationRenewal } from "../components/FederationRenewal";
import {
  ExpiryLabel,
  FederationStatusLabel,
  HealthCheckLabel,
} from "../components/FederationStatusLabel";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { UtcTime } from "../components/UtcTime";
import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import type { PartnerFederation } from "../lib/federationApi";
import { changeSource, checkFailure, currentCheck, statusNotes } from "../lib/federationStatus";
import type { FederationStatusChange } from "../types/federationApi";

const RECENT_CHANGES = 10;

function StatusHistory({ changes }: { changes: FederationStatusChange[] }) {
  const [all, setAll] = useState(false);
  if (changes.length === 0) return <p className="mt-2 text-sm">No status changes recorded yet.</p>;
  const newestFirst = [...changes].reverse();
  return (
    <>
      <div className="table-shell mt-3" role="region" aria-label="Status history" tabIndex={0}>
        <table className="data-table federation-table">
          <caption className="sr-only">Status history, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Recorded</th>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Reason</th>
            </tr>
          </thead>
          <tbody>
            {(all ? newestFirst : newestFirst.slice(0, RECENT_CHANGES)).map((change) => (
              <tr key={change.id}>
                <th scope="row">
                  <UtcTime value={change.recorded_at} />
                </th>
                <td>
                  {change.previous_status ? (
                    <FederationStatusLabel status={change.previous_status} />
                  ) : (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">No earlier status</span>
                    </>
                  )}
                </td>
                <td>
                  <FederationStatusLabel status={change.new_status} />
                </td>
                <td>{changeSource(change.source)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {changes.length > RECENT_CHANGES && (
        <button type="button" className="text-button mt-2" onClick={() => setAll(!all)}>
          {all ? "Show recent changes only" : `Show all ${changes.length} changes`}
        </button>
      )}
    </>
  );
}

export function FederationPartnerPage({
  partnerId,
  states,
}: {
  partnerId: string;
  states: MonitoringEndpoint<PartnerFederation[]>;
}) {
  const federation = states.data?.find(({ partner }) => partner.id.toLowerCase() === partnerId);
  const note =
    federation && federation.status !== "unknown" && federation.status !== "not-federated"
      ? statusNotes[federation.status]
      : undefined;
  const check = federation && currentCheck(federation);
  const failure = check && checkFailure(check);

  return (
    <>
      <header className="page-header">
        <div>
          <a href="#/federation" className="text-button">
            <span aria-hidden="true">←</span> Federation
          </a>
          <h1 className="page-title mt-2">
            {federation
              ? federation.partner.name || federation.partner.mcc_mnc
              : states.data
                ? "Partner not found"
                : "Partner federation"}
          </h1>
          {federation && (
            <p className="mt-1 text-sm text-zinc-600">
              MCC/MNC {federation.partner.mcc_mnc} · Registration {federation.partner.status}
            </p>
          )}
          {!federation && states.data && (
            <p className="mt-1 text-sm text-zinc-600">
              This partner is not registered. Open a partner from the Federation page.
            </p>
          )}
          <MonitoringStatus label="federation status" endpoint={states} />
        </div>
        <button
          type="button"
          className="secondary-button"
          disabled={states.checking || states.loading || states.refreshing}
          onClick={states.refresh}
        >
          Refresh
        </button>
      </header>

      {federation && (
        <>
          <section className="mt-6" aria-labelledby="federation-status-title">
            <h2 id="federation-status-title" className="section-title">
              Current status
            </h2>
            <dl className="metric-summary mt-3">
              <div>
                <dt className="metric-title">Federation</dt>
                <dd className="mt-1 text-sm">
                  <FederationStatusLabel status={federation.status} />
                </dd>
              </div>
              <div>
                <dt className="metric-title">Valid until</dt>
                <dd className="mt-1 text-sm">
                  <ExpiryLabel federation={federation} />
                  {federation.renewedAt && (
                    <p className="mt-1 text-xs text-zinc-600">
                      Last renewed <UtcTime value={federation.renewedAt} />
                    </p>
                  )}
                </dd>
              </div>
              <div>
                <dt className="metric-title">Last health check</dt>
                <dd className="mt-1 text-sm">
                  <HealthCheckLabel federation={federation} />
                  {failure && <p className="mt-1">{failure}</p>}
                  {check && check.result !== "available" && (
                    <p className="mt-1 text-xs text-zinc-600">
                      {check.last_success_at ? (
                        <>
                          Last passed <UtcTime value={check.last_success_at} />
                        </>
                      ) : (
                        "Has never passed"
                      )}
                    </p>
                  )}
                </dd>
              </div>
            </dl>
            {note && <p className="mt-3 text-sm text-amber-900">{note}</p>}
            {federation.status === "not-federated" && (
              <p className="mt-3 text-sm">
                There is no federation with this partner, so it has no history and nothing to renew.
              </p>
            )}
            {federation.contextId && (
              <details className="identifier-disclosure mt-3">
                <summary>Identifiers</summary>
                <div>Federation context {federation.contextId}</div>
                <div>Partner {federation.partner.id}</div>
              </details>
            )}
          </section>

          {federation.contextId && (
            <>
              {federation.status !== "terminated" && (
                <FederationRenewal
                  key={federation.contextId}
                  federation={federation}
                  disabled={states.checking || states.error !== null}
                  onSettled={states.refresh}
                />
              )}
              <section className="mt-8 pb-10" aria-labelledby="status-history-title">
                <h2 id="status-history-title" className="section-title">
                  Status history
                </h2>
                {federation.history ? (
                  <StatusHistory changes={federation.history} />
                ) : (
                  <p className="mt-2 text-sm text-amber-900">
                    The status history could not be loaded. Refresh to try again.
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
