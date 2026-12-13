import type { FederationHealthCheck, FederationStatus } from "../types/federationApi";
import type { StatusTone } from "../components/StatusLabel";
import { problemCode, type PartnerFederation } from "./federationApi";
import { MonitoringApiError } from "./monitoringApi";
import { classifyMonitoringError } from "./monitoringError";

type Presentation = { label: string; tone: StatusTone };

export const federationStatuses: Record<PartnerFederation["status"], Presentation> = {
  available: { label: "Available", tone: "ok" },
  locked: { label: "Locked", tone: "warning" },
  temporary_failure: { label: "Temporary failure", tone: "warning" },
  not_available: { label: "Not available", tone: "error" },
  failed: { label: "Failed", tone: "error" },
  terminated: { label: "Terminated", tone: "neutral" },
  "not-federated": { label: "Not federated", tone: "neutral" },
  unknown: { label: "Unknown", tone: "neutral" },
};

export const checkResults: Record<FederationHealthCheck["result"], Presentation> = {
  available: { label: "Passed", tone: "ok" },
  unavailable: { label: "Not available", tone: "error" },
  unverified: { label: "No valid answer", tone: "warning" },
};

/** Why a federation in this status cannot be renewed, and what to expect. */
export const statusNotes: Partial<Record<FederationStatus, string>> = {
  locked: "The partner has locked this federation. It can be renewed once it is available again.",
  temporary_failure:
    "The partner reports a temporary failure. The status updates by itself once the partner recovers.",
  not_available:
    "The partner reports this federation as not available. It can be renewed once it is available again.",
  failed: "The partner reports this federation as failed. It can only be renewed if it recovers.",
  terminated: "This federation has ended and cannot be renewed. Only its history remains.",
};

const checkFailures: Record<string, string> = {
  transport_error: "The partner could not be reached.",
  token_error: "The partner did not give us an access token.",
  token_configuration: "Our credentials for this partner are incomplete.",
  endpoint_configuration: "The federation URL of this partner is missing or not valid.",
  invalid_response: "The partner's answer could not be read.",
  http_error: "The partner answered with an error.",
  not_found: "The partner does not recognise this federation.",
  terminated: "The partner has ended this federation.",
  stale: "A newer status update arrived during the check.",
};

export function checkFailure(check: FederationHealthCheck): string | null {
  const category = check.failure_category;
  return category ? (checkFailures[category] ?? "The check did not complete.") : null;
}

/** FM keeps the check after the federation ends, when it says nothing any more. */
export function currentCheck({ partner, status }: PartnerFederation): FederationHealthCheck | null {
  return status === "terminated" || status === "not-federated" ? null : partner.connectivity;
}

const changeSources: Record<string, string> = {
  creation: "Federation created",
  migration_baseline: "Status when the history began",
  partner_callback: "Reported by the partner",
  health_reconciliation: "Found by our health check",
  termination: "Federation ended",
};
export const changeSource = (source: string) => changeSources[source] ?? source;

const date = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
export const formatUtcDate = (value: string) => date.format(new Date(value));

const DAY_MS = 86_400_000;
/** From this many days before expiry the operator is warned to renew. */
export const EXPIRY_WARNING_DAYS = 14;

/** How the end of a federation's term reads, and how urgent it is. */
export function expiryPresentation(
  expiresAt: string,
  now: number = Date.now(),
): { note: string; tone: StatusTone } {
  const remaining = new Date(expiresAt).getTime() - now;
  if (remaining <= 0) return { note: "Expired", tone: "error" };
  const days = Math.ceil(remaining / DAY_MS);
  const note = days === 1 ? "Expires within a day" : `Expires in ${days} days`;
  return { note, tone: days <= EXPIRY_WARNING_DAYS ? "warning" : "ok" };
}

export function renewalFailure(error: unknown, partnerName: string): string {
  switch (problemCode(error)) {
    case "federation-renewal-not-allowed":
      // FM tells the two reasons apart only in the detail text.
      return /expired/i.test((error as MonitoringApiError).message)
        ? "This federation has expired and can no longer be renewed. A new one has to be created."
        : "This federation is no longer available, so it was not renewed. Its current status is shown above.";
    case "partner-rejected":
      return `${partnerName} refused the renewal. Contact them before trying again.`;
    case "partner-not-active":
      return "The partner registration is not active, so the federation was not renewed.";
  }
  switch (classifyMonitoringError(error).kind) {
    case "unauthenticated":
      return "Your session has ended. Sign in again through the Portal, then renew.";
    case "forbidden":
      return "Your session is not allowed to renew federations. Ask the platform administrator.";
    case "communication":
    case "timeout":
    case "invalid":
      // The partner may have accepted before the answer was lost.
      return "The renewal could not be confirmed. Wait a moment before trying again.";
    default:
      return "The federation was not renewed. Refresh and try again.";
  }
}
