import type {
  FederationHealthCheck,
  FederationPartner,
  FederationRenewal,
  FederationStatus,
  FederationStatusChange,
} from "../types/federationApi";
import { MonitoringApiError } from "./monitoringApi";
import {
  awareTimestamp,
  isMonitoringMccMnc,
  isMonitoringUuid,
  MonitoringValidationError,
  object,
  text,
} from "./monitoringValidation";

const BASE_URL = "/api/oeg/platform/v1/federation/partners";
const statuses = [
  "available",
  "locked",
  "not_available",
  "temporary_failure",
  "failed",
  "terminated",
];
const contextId = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

function oneOf(value: unknown, allowed: string[], name: string): void {
  if (typeof value !== "string" || !allowed.includes(value))
    throw new MonitoringValidationError(name);
}

function list(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) throw new MonitoringValidationError(name);
  return value;
}

function parseHealthCheck(value: unknown): FederationHealthCheck | null {
  if (value === undefined || value === null) return null;
  const check = object(value, "connectivity");
  if (
    typeof check.federation_context_id !== "string" ||
    !contextId.test(check.federation_context_id)
  )
    throw new MonitoringValidationError("connectivity.federation_context_id");
  awareTimestamp(check.checked_at, "connectivity.checked_at");
  oneOf(check.result, ["available", "unavailable", "unverified"], "connectivity.result");
  if (check.last_success_at != null)
    awareTimestamp(check.last_success_at, "connectivity.last_success_at");
  return check as unknown as FederationHealthCheck;
}

/** Keeps only what the dashboard shows: the registry rows also carry connection settings. */
export function parsePartners(value: unknown): FederationPartner[] {
  return list(value, "federation partners").map((item) => {
    const row = object(item, "federation partner");
    if (!isMonitoringUuid(row.id)) throw new MonitoringValidationError("partner.id");
    text(row.name, "partner.name");
    if (!isMonitoringMccMnc(row.mcc_mnc)) throw new MonitoringValidationError("partner.mcc_mnc");
    oneOf(row.status, ["pending", "active", "suspended", "decommissioned"], "partner.status");
    return {
      id: row.id,
      name: row.name as string,
      mcc_mnc: row.mcc_mnc,
      status: row.status as FederationPartner["status"],
      connectivity: parseHealthCheck(row.connectivity),
    };
  });
}

export function parseStatusHistory(value: unknown): FederationStatusChange[] {
  return list(value, "federation history").map((item) => {
    const row = object(item, "federation status change");
    text(row.id, "change.id");
    if (row.previous_status !== null)
      oneOf(row.previous_status, statuses, "change.previous_status");
    oneOf(row.new_status, statuses, "change.new_status");
    text(row.source, "change.source");
    awareTimestamp(row.recorded_at, "change.recorded_at");
    return row as unknown as FederationStatusChange;
  });
}

function parseRenewal(value: unknown): FederationRenewal {
  const renewal = object(value, "federation renewal");
  text(renewal.FederationContextId, "renewal.FederationContextId");
  awareTimestamp(renewal.federationExpiryDate, "renewal.federationExpiryDate");
  return renewal as unknown as FederationRenewal;
}

async function request(method: "GET" | "POST", path: string, signal: AbortSignal) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    mode: "same-origin",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  if (response.ok) return (await response.json()) as unknown;
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
  }
  throw new MonitoringApiError(response, body);
}

/** The last part of an RFC 7807 problem type, e.g. "federation-context-unknown". */
export function problemCode(error: unknown): string | undefined {
  if (!(error instanceof MonitoringApiError)) return undefined;
  const { body } = error;
  if (typeof body !== "object" || body === null || !("type" in body)) return undefined;
  return typeof body.type === "string" ? body.type.split(":").at(-1) : undefined;
}

const federations = (partnerId: string) => `/${encodeURIComponent(partnerId)}/federations`;
const federation = (partnerId: string, id: string) =>
  `${federations(partnerId)}/${encodeURIComponent(id)}`;

/** Null when none is available: FM's lookup skips a federation in any other status. */
async function findAvailable(partnerId: string, signal: AbortSignal): Promise<string | null> {
  try {
    const body = object(await request("GET", federations(partnerId), signal), "federation context");
    if (typeof body.FederationContextId !== "string" || !contextId.test(body.FederationContextId))
      throw new MonitoringValidationError("FederationContextId");
    return body.FederationContextId;
  } catch (error) {
    if (problemCode(error) === "federation-context-unknown") return null;
    throw error;
  }
}

export type PartnerFederation = {
  partner: FederationPartner;
  contextId: string | null;
  status: FederationStatus | "not-federated" | "unknown";
  /** Oldest first; null when it could not be loaded. */
  history: FederationStatusChange[] | null;
};

const refusesAccess = (error: unknown) =>
  error instanceof MonitoringApiError && (error.status === 401 || error.status === 403);

async function loadPartner(
  partner: FederationPartner,
  signal: AbortSignal,
): Promise<PartnerFederation> {
  // One partner that cannot be read leaves the others on screen. Losing access does not.
  const failed = (error: unknown) => {
    if (signal.aborted || refusesAccess(error)) throw error;
    return undefined;
  };
  const available = await findAvailable(partner.id, signal).catch(failed);
  // The latest health check names the federation it was made on, whatever its status.
  const id = available ?? partner.connectivity?.federation_context_id ?? null;
  if (!id)
    return {
      partner,
      contextId: null,
      status: available === null ? "not-federated" : "unknown",
      history: null,
    };
  const history =
    (await request("GET", `${federation(partner.id, id)}/history`, signal)
      .then(parseStatusHistory)
      .catch(failed)) ?? null;
  return {
    partner,
    contextId: id,
    status: available ? "available" : (history?.at(-1)?.new_status ?? "unknown"),
    history,
  };
}

export async function loadPartnerFederations(signal: AbortSignal): Promise<PartnerFederation[]> {
  const partners = parsePartners(await request("GET", "", signal));
  return Promise.all(partners.map((partner) => loadPartner(partner, signal)));
}

export async function renewFederation(
  partnerId: string,
  id: string,
  signal: AbortSignal,
): Promise<FederationRenewal> {
  return parseRenewal(await request("POST", `${federation(partnerId, id)}/renew`, signal));
}
