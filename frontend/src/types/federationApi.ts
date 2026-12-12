// OEG's federation API relays the Federation Manager's own schema (snake_case), except the
// federation context id and the renewal dates, which follow GSMA OPG.04.

export type FederationStatus =
  | "available"
  | "locked"
  | "not_available"
  | "temporary_failure"
  | "failed"
  | "terminated";

export interface FederationHealthCheck {
  federation_context_id: string;
  checked_at: string;
  /** unavailable: the partner answered that it is not; unverified: no usable answer. */
  result: "available" | "unavailable" | "unverified";
  http_status?: number | null;
  failure_category?: string | null;
  last_success_at?: string | null;
}

export interface FederationPartner {
  id: string;
  name: string;
  mcc_mnc: string;
  status: "pending" | "active" | "suspended" | "decommissioned";
  connectivity: FederationHealthCheck | null;
}

export interface FederationStatusChange {
  id: string;
  previous_status: FederationStatus | null;
  new_status: FederationStatus;
  source: string;
  recorded_at: string;
}

export interface FederationRenewal {
  FederationContextId: string;
  federationExpiryDate: string;
}
