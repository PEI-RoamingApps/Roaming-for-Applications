import { checkResults, currentCheck, federationStatuses } from "../lib/federationStatus";
import type { PartnerFederation } from "../lib/federationApi";
import { StatusLabel } from "./StatusLabel";
import { UtcTime } from "./UtcTime";

export function FederationStatusLabel({ status }: { status: PartnerFederation["status"] }) {
  return <StatusLabel {...federationStatuses[status]} />;
}

export function HealthCheckLabel({ federation }: { federation: PartnerFederation }) {
  const check = currentCheck(federation);
  if (!check)
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">No health check</span>
      </>
    );
  return (
    <>
      <StatusLabel {...checkResults[check.result]} />
      <div className="text-xs text-zinc-600">
        <UtcTime value={check.checked_at} />
      </div>
    </>
  );
}
