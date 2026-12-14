// CAMARA Edge Application Management (camelCase), as OEG answers it. Only the fields shown.

export interface Application {
  appId: string;
  name: string;
  version: string;
}

export interface AppInstance {
  appInstanceId: string;
  appId: string;
  name: string;
  edgeCloudZoneId: string | null;
  /** ready, instantiating, failed, terminating or unknown; newer values can appear. */
  status: string;
  componentEndpointInfo?: ComponentEndpointInfo[];
}

export interface ComponentEndpointInfo {
  interfaceId: string;
  accessPoints: {
    port: number;
    fqdn?: string;
    ipv4Addresses?: string[];
    ipv6Addresses?: string[];
  };
}

export interface AppDeployment {
  appDeploymentId: string;
  appDeploymentName: string;
  appId: string;
  edgeCloudZones: string[];
  appInstances: string[];
}

export interface EdgeCloudZone {
  edgeCloudZoneId: string;
  edgeCloudZoneName: string;
  edgeCloudProvider: string;
  /** active, inactive or unknown; older OEG answers omit it. */
  edgeCloudZoneStatus?: string;
  edgeCloudRegion?: string;
}

// OEG's developer monitoring API, /platform/v1/developer (snake_case).

export type FailureReason = "rejected" | "timed_out" | "partial" | "failed";

export interface DeveloperOperation {
  operation_id: string;
  operation_type: "deploy" | "scale" | "terminate";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "PARTIALLY_COMPLETED" | "FAILED";
  failure_reason: FailureReason | null;
  app_id: string | null;
  app_name: string | null;
  started_at: string | null;
  completed_at: string | null;
  /** Only deploy operations list the instances they created. */
  instances: { app_instance_id: string; edge_cloud_zone_id: string }[];
}

export interface DeveloperAlert {
  alert_id: string;
  kind: string;
  title: string;
  operation_id: string | null;
  first_seen_at: string;
}

export type NotificationFailureReason =
  | "http_error"
  | "timeout"
  | "unreachable"
  | "gone"
  | "credential_expired"
  | "credential_revoked"
  | "credential_unusable"
  | "failed";

/** A notification OEG could not deliver to the developer's sink (issue 6.3). */
export interface DeveloperNotificationFailure {
  delivery_id: string;
  state: "failed" | "gone" | "skipped";
  reason: NotificationFailureReason;
  http_status: number | null;
  attempt: number;
  /** Null for attempts recorded before OEG kept the time. */
  attempted_at: string | null;
  api_family: string;
  /** Scheme, host, port and path only. */
  sink: string;
  operation_id: string;
  operation_type: string;
  app_id: string | null;
  app_name: string | null;
}
