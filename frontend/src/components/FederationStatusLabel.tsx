import {
  checkResults,
  currentCheck,
  expiryPresentation,
  federationStatuses,
  formatUtcDate,
} from "../lib/federationStatus";
import type { PartnerFederation } from "../lib/federationApi";
import { StatusLabel } from "./StatusLabel";
import { UtcTime } from "./UtcTime";

export function FederationStatusLabel({ status }: { status: PartnerFederation["status"] }) {
  return <StatusLabel {...federationStatuses[status]} />;
}

const none = (description: string) => (
  <>
    <span aria-hidden="true">—</span>
    <span className="sr-only">{description}</span>
  </>
);

/** End of the federation's current term, with how soon it comes. */
export function ExpiryLabel({ federation }: { federation: PartnerFederation }) {
  const { status, expiresAt } = federation;
  if (status === "terminated" || status === "not-federated") return none("No current term");
  if (!expiresAt) return <span className="text-zinc-600">Not reported</span>;
  const { note, tone } = expiryPresentation(expiresAt);
  return (
    <>
      <div>{formatUtcDate(expiresAt)}</div>
      <div className="text-xs">
        <StatusLabel label={note} tone={tone} />
      </div>
    </>
  );
}

export function HealthCheckLabel({ federation }: { federation: PartnerFederation }) {
  const check = currentCheck(federation);
  if (!check) return none("No health check");
  return (
    <>
      <StatusLabel {...checkResults[check.result]} />
      <div className="text-xs text-zinc-600">
        <UtcTime value={check.checked_at} />
      </div>
    </>
  );
}
