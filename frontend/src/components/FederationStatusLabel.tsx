import {
  checkResults,
  currentCheck,
  federationStatuses,
  type StatusTone,
} from "../lib/federationStatus";
import type { PartnerFederation } from "../lib/federationApi";
import { UtcTime } from "./UtcTime";

const icons: Record<StatusTone, string> = { ok: "●", warning: "▲", error: "✕", neutral: "○" };

/** Icon + text + colour, never colour alone (docs/ui-principles.md §6.1). */
function ToneLabel({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span className={`status-label data-status-${tone}`}>
      <span aria-hidden="true">{icons[tone]}</span> {label}
    </span>
  );
}

export function FederationStatusLabel({ status }: { status: PartnerFederation["status"] }) {
  return <ToneLabel {...federationStatuses[status]} />;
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
      <ToneLabel {...checkResults[check.result]} />
      <div className="text-xs text-zinc-600">
        <UtcTime value={check.checked_at} />
      </div>
    </>
  );
}
