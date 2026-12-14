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
