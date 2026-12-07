import type { PortalSessionResponse } from "../lib/session";
import type { CurrentUsage, MonitoringScope } from "../types/monitoringApi";

export const localZone = "9b829776-ba2a-41c5-853a-796a4a0fee14";
export const observedAt = "2026-01-02T03:04:05.123456+01:00";
export const evaluatedAt = "2026-01-02T03:04:10+01:00";
export const metricSampleAt = "2026-01-02T02:04:04Z";
const service = "47f88e4e-9346-48cc-979b-a7c956dba15a";
const completed = { expected_pods: 1, measured_pods: 1, complete_pods: 1 };
const usageFields = {
  source: "prometheus",
  namespace: "apps",
  status: "partial" as const,
  pod_count: 1,
  memory_bytes: 0,
};
const workload = {
  service_instance_id: service,
  zone_id: localZone,
  control_path_ref: "monitoring-k8s",
};

export const operator: PortalSessionResponse = {
  subject: "first-subject",
  username: "operator",
  email: null,
  organization: null,
  roles: ["operator"],
  scopes: [],
  products: [],
};

export const scope: MonitoringScope = {
  provider_id: "local-provider",
  ambiguous_provider: false,
  zones: [{ id: localZone, name: "Local", state: "active", metadata: {} }],
};

export const usage: CurrentUsage = {
  dimension: "operator",
  dimension_id: "local-provider",
  status: "partial",
  reason: "incomplete_workload_coverage",
  metrics: { cpu_millicores: 0.00005, memory_bytes: 0 },
  coverage: {
    cpu_millicores: { expected_workloads: 2, measured_workloads: 2, complete_workloads: 2 },
    memory_bytes: { expected_workloads: 2, measured_workloads: 2, complete_workloads: 2 },
    ephemeral_storage_used_bytes: {
      expected_workloads: 2,
      measured_workloads: 1,
      complete_workloads: 0,
    },
  },
  workloads: [
    {
      ...workload,
      capability_instance_id: "0daacb55-3f53-4a2d-b1ab-21edc3dbf27e",
      external_id: "first",
      sample: {
        ...usageFields,
        cpu_millicores: 0.00002,
        metric_coverage: { cpu_millicores: completed, memory_bytes: completed },
      },
    },
    {
      ...workload,
      capability_instance_id: "469be368-c7f1-4bbe-9ed2-ff1fb29d1e86",
      external_id: "second",
      sample: {
        ...usageFields,
        cpu_millicores: 0.00003,
        ephemeral_storage_used_bytes: 1024,
        observed_at: observedAt,
        evaluated_at: evaluatedAt,
        metric_coverage: {
          cpu_millicores: completed,
          memory_bytes: completed,
          ephemeral_storage_used_bytes: { expected_pods: 1, measured_pods: 1, complete_pods: 0 },
        },
        metric_details: {
          cpu_millicores: { status: "available", prometheus_sample_at: metricSampleAt },
        },
      },
    },
  ],
};

export const emptyUsage: CurrentUsage = {
  ...usage,
  status: "unavailable",
  reason: "no_expected_workloads",
  metrics: {},
  coverage: {},
  workloads: [],
};

export const ambiguousWorkloadUsage: CurrentUsage = {
  ...usage,
  status: "unavailable",
  reason: "no_usable_workload_measurements",
  metrics: {},
  coverage: {
    cpu_millicores: { expected_workloads: 2, measured_workloads: 0, complete_workloads: 0 },
    memory_bytes: { expected_workloads: 2, measured_workloads: 0, complete_workloads: 0 },
    ephemeral_storage_used_bytes: {
      expected_workloads: 2,
      measured_workloads: 0,
      complete_workloads: 0,
    },
  },
  workloads: [
    { ...usage.workloads[0], reason: "ambiguous_workload_identity" },
    {
      ...usage.workloads[1],
      control_path_ref: "second-path",
      external_id: "first",
      reason: "ambiguous_workload_identity",
    },
  ],
};
