import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OverviewContent } from "../pages/OverviewPage";
import type { MonitoringSnapshot } from "../hooks/useMonitoringEndpoint";
import { formatBytes, formatCpu, serviceInstanceCount, verifiedMetric } from "./liveMonitoring";
import {
  parseCurrentUsage,
  parseMonitoringScope,
  MonitoringValidationError,
} from "./monitoringValidation";
import type { CurrentUsage, MonitoringScope } from "../types/monitoringApi";

import { emptyUsage, scope, usage } from "../test/monitoringFixtures";
import { MonitoringError } from "./monitoringError";

function state<T>(data: T | null, error: MonitoringError | null = null) {
  return {
    data,
    updatedAt: data ? Date.UTC(2026, 0, 1) : null,
    error,
    loading: !data && !error,
    refreshing: false,
    stale: !!error,
    checking: false,
    refresh: () => {},
  } satisfies MonitoringSnapshot<T> & { refresh: () => void; checking: boolean };
}

it("validates OEG scope and current usage while preserving zero, null and omitted metrics", () => {
  expect(parseMonitoringScope(scope)).toEqual(scope);
  expect(parseCurrentUsage(usage)).toEqual(usage);
  expect(verifiedMetric(usage, "memory_bytes")).toBe(0);
  expect(verifiedMetric(usage, "ephemeral_storage_used_bytes")).toBeNull();
  expect(verifiedMetric(usage, "network_rx_bytes")).toBeNull();
  expect(serviceInstanceCount(usage)).toBe(1);
  expect(formatCpu(0.00005)).not.toMatch(/0 mCPU/);
  expect(formatBytes(0)).toBe("0 B");
});

it("allows forward-compatible fields and incomplete pod coverage without making aggregate values", () => {
  const partial = {
    ...emptyUsage,
    status: "partial",
    reason: "incomplete_workload_coverage",
    coverage: {
      cpu_millicores: { expected_workloads: 1, measured_workloads: 1, complete_workloads: 0 },
    },
    extra_field: "future",
    workloads: [
      {
        ...usage.workloads[1],
        sample: {
          memory_bytes: null,
          cpu_millicores: 0.00001,
          namespace: "apps",
          source: "prometheus",
          status: "partial" as const,
          metric_coverage: {
            cpu_millicores: { expected_pods: 2, measured_pods: 1, complete_pods: null },
          },
        },
      },
    ],
  };
  expect(parseCurrentUsage(partial).workloads[0].sample?.memory_bytes).toBeNull();
  expect(verifiedMetric(parseCurrentUsage(partial), "ephemeral_storage_used_bytes")).toBeNull();
  expect(parseCurrentUsage(emptyUsage)).toEqual(emptyUsage);
});

it.each([
  { ...scope, provider_id: "" },
  { ...scope, zones: [{ ...scope.zones[0], id: "invalid" }] },
  { ...scope, ambiguous_provider: "false" },
  { ...scope, zones: [scope.zones[0], { ...scope.zones[0], id: scope.zones[0].id.toUpperCase() }] },
])("rejects malformed monitoring scope", (value) => {
  expect(() => parseMonitoringScope(value)).toThrow(MonitoringValidationError);
});

it.each([
  { ...usage, metrics: { cpu_millicores: -1 } },
  { ...usage, metrics: { cpu_millicores: Infinity } },
  { ...usage, metrics: { memory_bytes: 0.5 } },
  { ...usage, status: ["partial"] },
  { ...usage, metrics: { ephemeral_storage_used_bytes: 1 } },
  { ...usage, workloads: [usage.workloads[0], usage.workloads[0]] },
  {
    ...usage,
    coverage: {
      ...usage.coverage,
      cpu_millicores: { expected_workloads: 1, measured_workloads: 1, complete_workloads: 1 },
    },
  },
  {
    ...usage,
    coverage: {
      cpu_millicores: { expected_workloads: 1, measured_workloads: 2, complete_workloads: 1 },
    },
  },
  { ...usage, workloads: [{ ...usage.workloads[0], service_instance_id: "bad" }] },
])("rejects malformed critical usage data", (value) => {
  expect(() => parseCurrentUsage(value)).toThrow(MonitoringValidationError);
});

it.each([
  { observed_at: "2026-01-02T03:04:05" },
  { evaluated_at: "2026-02-29T03:04:05Z" },
  {
    metric_details: {
      cpu_millicores: { status: "available", prometheus_sample_at: "2026-01-02T03:04:05+24:00" },
    },
  },
  { metric_details: { cpu_millicores: { status: ["available"] } } },
  { status: ["partial"] },
  { pod_count: 0.5 },
  { network_tx_bytes: 1.25 },
] satisfies Array<Record<string, unknown>>)("rejects malformed workload fields", (sampleFields) => {
  const [first, second] = usage.workloads;
  const sample = { ...second.sample, ...sampleFields };
  expect(() => parseCurrentUsage({ ...usage, workloads: [first, { ...second, sample }] })).toThrow(
    MonitoringValidationError,
  );
});

it("renders verified live values, explicit gaps, deduplicated IDs and pending history", () => {
  const html = renderToStaticMarkup(<OverviewContent scope={state(scope)} usage={state(usage)} />);
  expect(html).toContain("local-provider");
  expect(html).toContain("0.00005 mCPU");
  expect(html).toContain("0 B");
  expect(html).toContain("Monitored service instances");
  expect(html).toContain("Ephemeral storage used");
  expect(html).toContain("Unavailable");
  expect(html).toContain("Historical charts are pending");
  expect(html).not.toContain("Demo · Operational");
  expect(html).not.toContain("Top Resource-Consuming Applications");
});

it("keeps omitted workload metrics distinct from explicit null samples", () => {
  const withOmission: CurrentUsage = {
    ...emptyUsage,
    status: "partial",
    reason: "incomplete_workload_coverage",
    coverage: {
      ephemeral_storage_used_bytes: {
        expected_workloads: 1,
        measured_workloads: 1,
        complete_workloads: 0,
      },
    },
    workloads: [
      {
        ...usage.workloads[1],
        sample: {
          namespace: "apps",
          source: "prometheus",
          status: "partial" as const,
          memory_bytes: null,
          ephemeral_storage_used_bytes: 1024,
          metric_coverage: {
            ephemeral_storage_used_bytes: { expected_pods: 2, measured_pods: 1, complete_pods: 0 },
          },
        },
      },
    ],
  };
  const html = renderToStaticMarkup(
    <OverviewContent scope={state(scope)} usage={state(withOmission)} />,
  );
  expect(html).toContain("Not reported");
  expect(html).toContain("Unavailable");
});

it("renders empty and ambiguous states without inferred usage", () => {
  const empty = renderToStaticMarkup(
    <OverviewContent scope={state({ ...scope, zones: [] })} usage={state(emptyUsage)} />,
  );
  expect(empty).toContain("No monitored workloads were returned");
  const ambiguous = renderToStaticMarkup(
    <OverviewContent scope={state({ ...scope, ambiguous_provider: true })} usage={state(usage)} />,
  );
  expect(ambiguous).toContain("Operator identity is ambiguous");
  expect(ambiguous).not.toContain("0.00005 mCPU");
  const conflicting = renderToStaticMarkup(
    <OverviewContent
      scope={state({
        ...scope,
        zones: [{ ...scope.zones[0], metadata: { provider: "different" } }],
      })}
      usage={state(usage)}
    />,
  );
  expect(conflicting).toContain("Operator identity is ambiguous");
});

it("shows stale usage while retaining independent scope data", () => {
  const html = renderToStaticMarkup(
    <OverviewContent
      scope={state(scope)}
      usage={state(usage, new MonitoringError("communication"))}
    />,
  );
  expect(html).toContain("Stale data");
  expect(html).toContain("local-provider");
  expect(html).toContain("Monitoring is temporarily unreachable");
});

it("keeps valid usage visible when the independent scope request fails", () => {
  const html = renderToStaticMarkup(
    <OverviewContent
      scope={state<MonitoringScope>(null, new MonitoringError("communication"))}
      usage={state(usage)}
    />,
  );
  expect(html).toContain("local-provider");
  expect(html).toContain("0.00005 mCPU");
  expect(html).toContain("Monitoring is temporarily unreachable");
});
