import { MonitoringApiError } from "./monitoringApi";
import { MonitoringValidationError } from "./monitoringValidation";

// What happened + what to do (docs/ui-principles.md §9.4).
const messages = {
  communication: "Monitoring is temporarily unreachable. Refresh in a moment.",
  timeout: "The monitoring request timed out. Refresh to try again.",
  unauthenticated:
    "The monitoring endpoint did not accept your session. Sign in again through the Portal.",
  forbidden:
    "Your session does not have access to this monitoring endpoint. Ask the platform administrator for the operator role.",
  conflict: "The local operator identity is ambiguous. Contact the platform administrator.",
  invalid:
    "Monitoring returned data in an unexpected format. Refresh, and report it to the platform team if it persists.",
  "not-found":
    "The requested monitoring resource was not found. It may have been removed; refresh the list.",
  request: "The monitoring request could not be completed. Refresh to try again.",
};

export type MonitoringErrorKind = keyof typeof messages;

export class MonitoringError extends Error {
  constructor(readonly kind: MonitoringErrorKind) {
    super(messages[kind]);
    this.name = "MonitoringError";
  }

  get canKeepSnapshot(): boolean {
    return this.kind === "communication" || this.kind === "timeout";
  }
}

export function classifyMonitoringError(error: unknown): MonitoringError {
  if (error instanceof MonitoringError) return error;
  if (error instanceof MonitoringValidationError || error instanceof SyntaxError)
    return new MonitoringError("invalid");
  if (error instanceof TypeError) return new MonitoringError("communication");
  if (!(error instanceof MonitoringApiError)) return new MonitoringError("request");

  switch (error.status) {
    case 401:
      return new MonitoringError("unauthenticated");
    case 403:
      return new MonitoringError("forbidden");
    case 404:
      return new MonitoringError("not-found");
    case 409:
      return new MonitoringError("conflict");
    case 408:
    case 504:
      return new MonitoringError("timeout");
    case 429:
    case 500:
    case 502:
    case 503:
      return new MonitoringError("communication");
    default:
      return new MonitoringError("request");
  }
}
