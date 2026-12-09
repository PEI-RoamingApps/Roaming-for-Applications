import { expect, it } from "vitest";
import {
  inventoryUsage,
  localInventory,
  specificationId,
} from "../test/applicationInventoryFixtures";
import { ambiguousWorkloadUsage, usage } from "../test/monitoringFixtures";
import type { CurrentUsage } from "../types/monitoringApi";
import {
  measuredWorkloadMetric,
  summarizeApplicationInventory,
  verifiedWorkloadMetric,
} from "./applicationInventory";
import { parseCurrentUsage } from "./monitoringValidation";
import { verifiedMetric } from "./liveMonitoring";

it("keeps legacy omitted and null inventory compatible and records unknown origin", () => {
  const legacy: CurrentUsage = {
    ...usage,
    workloads: [usage.workloads[0], { ...usage.workloads[1], inventory: null }],
  };
  expect(parseCurrentUsage(legacy)).toEqual(legacy);
  expect(summarizeApplicationInventory(legacy)).toMatchObject({
    groups: [],
    serviceInstances: 1,
    incoming: 0,
    unknownOrigin: 1,
    ungrouped: 1,
  });
});

it("keeps a partially unidentified service instance out of groups and in operator totals", () => {
  const [first, second] = inventoryUsage.workloads;
  const parsed = parseCurrentUsage({
    ...usage,
    workloads: [first, { ...second, inventory: null }],
  });
  expect(summarizeApplicationInventory(parsed)).toMatchObject({
    groups: [],
    serviceInstances: 1,
    ungrouped: 1,
  });
  expect(verifiedMetric(parsed, "cpu_millicores")).toBe(0.00005);
  expect(verifiedMetric(parsed, "memory_bytes")).toBe(0);
});

it.each([
  { service_specification_id: "malformed" },
  { service_instance_state: "running" },
  { capability_state: 3 },
  { app_provider_id: ["provider"] },
  { origin: "federated" },
  { origin: "incoming_federated", federation_partner_ref: null, application: null },
  { origin: "unknown", federation_partner_ref: "peer", application: null },
  { origin: "unknown" },
  { application: { ...localInventory.application, app_registration_id: specificationId } },
  { application: { ...localInventory.application, app_id: false } },
])("rejects malformed or contradictory inventory %j", (updates) => {
  const payload = structuredClone(inventoryUsage);
  Object.assign(payload.workloads[0].inventory!, updates);
  expect(() => parseCurrentUsage(payload)).toThrow("Invalid monitoring response");
});

it("groups capabilities and multiple instances by registration, and independently counts incoming origins", () => {
  const parsed = parseCurrentUsage(inventoryUsage);
  const summary = summarizeApplicationInventory(parsed);
  expect(summary).toMatchObject({
    applications: 1,
    specifications: 1,
    serviceInstances: 3,
    incoming: 1,
    unknownOrigin: 0,
  });
  const [app, spec] = summary.groups;
  expect(app).toMatchObject({
    kind: "application",
    name: "Video Analytics",
    serviceInstanceCount: 2,
    workloadCount: 3,
    metrics: {
      cpu_millicores: { total: null, measured: 2, complete: 2, share: null },
      memory_bytes: { total: null, measured: 2, complete: 2 },
      ephemeral_storage_used_bytes: { total: null, measured: 1, complete: 0 },
    },
  });
  expect(spec).toMatchObject({
    kind: "specification",
    name: "Partner execution",
    serviceInstanceCount: 1,
    workloadCount: 1,
  });
});

it("deduplicates workload and service IDs and keeps equal-name specifications distinct", () => {
  const [first, second, third] = inventoryUsage.workloads;
  const unnamed = { ...localInventory, application: null, origin: "unknown" as const };
  const workloads = [
    { ...first, inventory: unnamed },
    { ...second, inventory: unnamed },
    { ...third, inventory: unnamed },
    {
      ...third,
      capability_instance_id: "33333333-2222-3333-4444-555555555555",
      service_instance_id: "33333333-2222-3333-4444-666666666666",
      inventory: { ...unnamed, service_specification_id: specificationId },
    },
  ];
  const result = summarizeApplicationInventory({
    ...inventoryUsage,
    workloads: [...workloads, workloads[0]],
  });
  expect(result).toMatchObject({
    applications: 0,
    specifications: 2,
    serviceInstances: 3,
    unknownOrigin: 3,
  });
  expect(
    result.groups.map(({ serviceInstanceCount, workloadCount }) => [
      serviceInstanceCount,
      workloadCount,
    ]),
  ).toEqual([
    [2, 3],
    [1, 1],
  ]);
});

it("keeps all instances in one specification group when canonical identity is mixed", () => {
  const [first, second, third] = inventoryUsage.workloads;
  const unresolved = {
    ...third,
    inventory: { ...localInventory, application: null },
    sample: { ...first.sample!, cpu_millicores: 0, memory_bytes: null },
  };
  const payload = {
    ...inventoryUsage,
    workloads: [first, second, unresolved],
  };
  for (const workloads of [payload.workloads, [unresolved, first, second]]) {
    const result = summarizeApplicationInventory(parseCurrentUsage({ ...payload, workloads }));
    expect(result).toMatchObject({ applications: 0, specifications: 1, serviceInstances: 2 });
    expect(result.groups).toMatchObject([
      {
        kind: "specification",
        name: localInventory.service_specification_name,
        serviceInstanceCount: 2,
        workloadCount: 3,
        metrics: {
          cpu_millicores: { total: 0.00005, measured: 3, complete: 3 },
          memory_bytes: { total: null, measured: 2, complete: 2 },
          ephemeral_storage_used_bytes: { total: null, measured: 1, complete: 0 },
        },
      },
    ]);
  }
});

it("keeps providers separate even when their reported specification IDs are identical", () => {
  const [first, , third] = inventoryUsage.workloads;
  const otherProvider = {
    ...third,
    inventory: { ...localInventory, app_provider_id: "other-provider", application: null },
  };
  const result = summarizeApplicationInventory(
    parseCurrentUsage({
      ...inventoryUsage,
      workloads: [first, otherProvider],
    }),
  );
  expect(result.groups).toMatchObject([
    {
      kind: "application",
      name: "Video Analytics",
      providerId: "video-provider",
      workloadCount: 1,
    },
    {
      kind: "specification",
      name: localInventory.service_specification_name,
      providerId: "other-provider",
      workloadCount: 1,
    },
  ]);
});

it("counts a confirmed incoming service instance once and marks conflicting partner evidence unknown", () => {
  const incoming = inventoryUsage.workloads[3];
  const inventory = incoming.inventory!;
  const secondCapability = {
    ...incoming,
    capability_instance_id: usage.workloads[0].capability_instance_id,
  };
  expect(
    summarizeApplicationInventory({ ...inventoryUsage, workloads: [incoming, secondCapability] }),
  ).toMatchObject({ serviceInstances: 1, incoming: 1, unknownOrigin: 0 });
  secondCapability.inventory = { ...inventory, federation_partner_ref: "different-peer" };
  expect(
    summarizeApplicationInventory({ ...inventoryUsage, workloads: [incoming, secondCapability] }),
  ).toMatchObject({ serviceInstances: 1, incoming: 0, unknownOrigin: 1 });
});

it("preserves verified zero, skips shares on a zero or inconsistent denominator, and excludes provisional and ambiguous readings", () => {
  const measured: CurrentUsage = {
    ...usage,
    workloads: inventoryUsage.workloads.slice(0, 2),
  };
  const [{ metrics }] = summarizeApplicationInventory(parseCurrentUsage(measured)).groups;
  expect(metrics.cpu_millicores).toMatchObject({ total: 0.00005, share: 1, complete: 2 });
  expect(metrics.memory_bytes).toMatchObject({ total: 0, share: null, complete: 2 });
  expect(metrics.ephemeral_storage_used_bytes).toMatchObject({
    total: null,
    share: null,
    complete: 0,
  });
  expect(
    summarizeApplicationInventory({
      ...measured,
      metrics: { ...measured.metrics, cpu_millicores: 1 },
    }).groups[0].metrics.cpu_millicores.share,
  ).toBeNull();

  const ambiguous = summarizeApplicationInventory({
    ...ambiguousWorkloadUsage,
    workloads: ambiguousWorkloadUsage.workloads.map((row) => ({
      ...row,
      inventory: localInventory,
    })),
  }).groups[0];
  expect(ambiguous.metrics.cpu_millicores).toEqual({
    complete: 0,
    measured: 0,
    total: null,
    share: null,
  });
});

it("verifies legacy CPU and memory only with a full distinct PodMetrics sample", () => {
  const row = {
    ...usage.workloads[0],
    sample: {
      namespace: "apps",
      source: "metrics.k8s.io",
      status: "available" as const,
      pod_count: 2,
      memory_bytes: 0,
      cpu_millicores: 5,
      ephemeral_storage_used_bytes: 20,
      pods: [
        { name: "a", cpu_millicores: 5, memory_bytes: 0 },
        { name: "b", cpu_millicores: 0, memory_bytes: 0 },
      ],
    },
  };
  expect(verifiedWorkloadMetric(row, "cpu_millicores")).toBe(5);
  expect(verifiedWorkloadMetric(row, "memory_bytes")).toBe(0);
  expect(verifiedWorkloadMetric(row, "ephemeral_storage_used_bytes")).toBeNull();
  const provisional = { ...row, identity_verified: false };
  expect(measuredWorkloadMetric(provisional, "cpu_millicores")).toBe(5);
  expect(verifiedWorkloadMetric(provisional, "cpu_millicores")).toBeNull();
  row.sample.pods[1].name = "a";
  expect(verifiedWorkloadMetric(row, "memory_bytes")).toBeNull();
});

it("allows only floating-point roundoff when a CPU numerator exceeds the operator total", () => {
  const workloads = inventoryUsage.workloads.slice(0, 2);
  const cpu = (denominator: number) =>
    summarizeApplicationInventory(
      parseCurrentUsage({
        ...usage,
        workloads,
        metrics: { ...usage.metrics, cpu_millicores: denominator },
      }),
    ).groups[0].metrics.cpu_millicores;
  expect(cpu(0.00005 * (1 - 5e-13))).toMatchObject({ total: 0.00005, share: 1 });
  expect(cpu(0.000049)).toMatchObject({ total: 0.00005, share: null });
});

it("withholds a share when group byte summation exceeds an otherwise comparable operator total", () => {
  const [first, second, third] = inventoryUsage.workloads;
  const large = 2 ** 53;
  // SRM totals are compared in workload order. Group totals collect each instance's rows together.
  const workloads = [
    { ...first, sample: { ...first.sample!, memory_bytes: 1 } },
    { ...third, sample: { ...first.sample!, memory_bytes: large } },
    { ...second, sample: { ...second.sample!, memory_bytes: 1 } },
  ];
  const usageWithLargeBytes = parseCurrentUsage({
    ...inventoryUsage,
    workloads,
    metrics: { memory_bytes: large },
    coverage: {
      memory_bytes: { expected_workloads: 3, measured_workloads: 3, complete_workloads: 3 },
    },
  });
  expect(
    summarizeApplicationInventory(usageWithLargeBytes).groups[0].metrics.memory_bytes,
  ).toMatchObject({ total: large + 2, share: null, complete: 3 });
});
