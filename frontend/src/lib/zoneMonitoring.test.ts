import { describe, expect, it } from "vitest";
import type { NodeUsage } from "../types/monitoringApi";
import { localZone, usage } from "../test/monitoringFixtures";
import {
  allocationWorker,
  controlPath,
  nodeUsage,
  pathChoices,
  secondPath,
  secondZone,
  worker,
  zoneUsage,
} from "../test/zoneMonitoringFixtures";
import {
  nodeAllocationEstimate,
  nodeCapacityUtilization,
  utilizationPressure,
} from "./liveMonitoring";
import {
  MonitoringValidationError,
  parseCurrentUsage,
  parseNodeUsage,
} from "./monitoringValidation";

describe("zone workload response validation", () => {
  const expected = { dimension: "zone", zoneId: localZone } as const;
  const valid = zoneUsage();

  it("accepts a matching zone aggregate with complete and incomplete workload coverage", () => {
    expect(parseCurrentUsage(valid, expected)).toEqual(valid);
    expect(parseCurrentUsage(usage)).toEqual(usage);
  });

  it.each([
    ["wrong dimension", usage],
    ["non-UUID identifier", { ...valid, dimension_id: "zone-id" }],
    ["wrong zone", zoneUsage(secondZone)],
    [
      "workload assigned to another zone",
      { ...valid, workloads: [{ ...valid.workloads[0], zone_id: secondZone }, valid.workloads[1]] },
    ],
  ])("rejects %s", (_name, value) => {
    expect(() => parseCurrentUsage(value, expected)).toThrow(MonitoringValidationError);
  });
});

describe("control path node response validation", () => {
  it("preserves complete, missing, null and zero metrics from the auto-selected path", () => {
    const response = nodeUsage();
    const parsed = parseNodeUsage(response, localZone);
    expect(parsed).toBe(response);
    expect(parsed.nodes[0].cpu_millicores).toBe(0);
    expect(parsed.nodes[0].memory_capacity_bytes).toBeNull();
    expect(parsed.nodes[0].memory_allocatable_bytes).toBeUndefined();
  });

  it("accepts unselected discovery and a matching explicit selection", () => {
    expect(parseNodeUsage(pathChoices, localZone)).toBe(pathChoices);
    const selection = nodeUsage(localZone, secondPath, pathChoices.control_path_refs);
    expect(parseNodeUsage(selection, localZone, secondPath)).toBe(selection);
  });

  it("accepts unavailable collection, empty discovery and nodes with static capacity only", () => {
    const discovery = {
      ...pathChoices,
      control_path_refs: [],
      control_path_ref: null,
      reason: "no_active_compute_path",
    };
    expect(parseNodeUsage(discovery, localZone)).toBe(discovery);
    const payload = {
      ...nodeUsage(),
      status: "unavailable",
      reason: "no_usable_node_utilization",
      nodes: [
        {
          name: "capacity-only",
          source: "prometheus",
          status: "unavailable",
          memory_capacity_bytes: 1024,
        },
      ],
    };
    expect(parseNodeUsage(payload, localZone)).toBe(payload);
  });

  it.each([
    ["wrong zone", nodeUsage(secondZone), undefined],
    ["wrong scope", { ...nodeUsage(), scope: "zone" }, undefined],
    [
      "duplicate control paths",
      { ...pathChoices, control_path_refs: [controlPath, controlPath] },
      undefined,
    ],
    ["wrong explicitly selected path", nodeUsage(), secondPath],
    ["missing selected path", { ...nodeUsage(), control_path_ref: null }, controlPath],
    ["no automatic selection for one path", { ...nodeUsage(), control_path_ref: null }, undefined],
    ["measurements without attribution", { ...pathChoices, nodes: [worker] }, undefined],
    [
      "implicitly chosen path among several",
      nodeUsage(localZone, controlPath, pathChoices.control_path_refs),
      undefined,
    ],
    ["duplicate nodes", { ...nodeUsage(), nodes: [worker, worker] }, undefined],
    ["invalid status", { ...nodeUsage(), status: ["partial"] }, undefined],
  ])("rejects %s", (_name, payload, selected) => {
    expect(() => parseNodeUsage(payload, localZone, selected)).toThrow(MonitoringValidationError);
  });

  it.each([
    { observed_at: "2026-01-02T03:04:05" },
    { evaluated_at: "2026-02-29T03:04:05Z" },
    { cpu_millicores: -1 },
    { cpu_capacity_millicores: Infinity },
    { storage_available_bytes: 1.5 },
    { storage_mountpoint: 1 },
    { metric_details: { cpu_millicores: { status: ["available"] } } },
    {
      metric_details: {
        cpu_millicores: { status: "available", prometheus_sample_at: "yesterday" },
      },
    },
  ])("rejects malformed per-node fields", (fields) => {
    expect(() =>
      parseNodeUsage({ ...nodeUsage(), nodes: [{ ...worker, ...fields }] }, localZone),
    ).toThrow(MonitoringValidationError);
  });
});

describe("node utilization", () => {
  it("preserves zero and values above 100 using capacity rather than allocatable", () => {
    expect(nodeCapacityUtilization(worker, "cpu")).toBe(0);
    expect(nodeCapacityUtilization({ ...worker, cpu_millicores: 5000 }, "cpu")).toBe(125);
    const legacy: NodeUsage = {
      name: "legacy",
      source: "metrics.k8s.io",
      status: "available",
      memory_bytes: 8192,
      memory_capacity_bytes: 16384,
      memory_allocatable_bytes: 10240,
    };
    expect(nodeCapacityUtilization(legacy, "memory")).toBe(50);
  });

  it.each([undefined, null, 0, -1, Infinity, NaN])(
    "has no denominator when capacity is %s",
    (capacity) => {
      expect(
        nodeCapacityUtilization({ ...worker, cpu_capacity_millicores: capacity }, "cpu"),
      ).toBeNull();
    },
  );

  it("suppresses unavailable or incomplete measurements and unverified pairs in partial nodes", () => {
    expect(nodeCapacityUtilization({ ...worker, status: "unavailable" }, "cpu")).toBeNull();
    expect(
      nodeCapacityUtilization(
        { ...worker, metric_details: { cpu_millicores: { status: "incomplete" } } },
        "cpu",
      ),
    ).toBeNull();
    expect(nodeCapacityUtilization({ ...worker, metric_details: undefined }, "cpu")).toBeNull();
    expect(nodeCapacityUtilization(worker, "memory")).toBeNull();
  });
});

describe("allocation and pressure", () => {
  const allocation = allocationWorker.allocation!;
  it("preserves verified zero limits, partial coverage and authoritative condition timestamps", () => {
    const response = { ...nodeUsage(), nodes: [allocationWorker] };
    expect(parseNodeUsage(response, localZone)).toBe(response);
    expect(allocation.cpu?.configured_container_limit_sum).toBe(0);
    expect(allocation.memory?.configured_container_limit_sum).toBeNull();
    expect(allocationWorker.conditions?.DiskPressure?.status).toBe("False");
    const contradictory = {
      ...allocationWorker,
      allocation: { ...allocation, cpu: { ...allocation.cpu, accounted_pods: 1 } },
    };
    expect(() => parseNodeUsage({ ...response, nodes: [contradictory] }, localZone)).toThrow(
      MonitoringValidationError,
    );
  });

  it("uses verified allocatable for requests, preserves negative headroom, and skips partial requests", () => {
    const cpu = nodeAllocationEstimate(allocationWorker, "cpu");
    expect(cpu.ratio).toBeCloseTo(105.263);
    expect(cpu.headroom).toBe(-200);
    expect(nodeAllocationEstimate(allocationWorker, "memory")).toEqual({
      ratio: null,
      headroom: null,
    });
    const { cpu_allocatable_millicores: omitted, ...missing } = allocationWorker;
    expect(nodeAllocationEstimate(missing, "cpu")).toEqual({ ratio: null, headroom: null });
    expect(
      nodeAllocationEstimate({ ...allocationWorker, cpu_allocatable_millicores: 0 }, "cpu"),
    ).toEqual({ ratio: null, headroom: -4000 });
    expect(
      nodeAllocationEstimate(
        {
          ...allocationWorker,
          allocation: {
            ...allocation,
            cpu: { ...allocation.cpu!, pod_spec_requests: 0 },
          },
        },
        "cpu",
      ),
    ).toEqual({ ratio: 0, headroom: 3800 });
  });

  it("evaluates CPU, memory and filesystem pressure independently", () => {
    expect(utilizationPressure(nodeCapacityUtilization(allocationWorker, "cpu"))).toBe("elevated");
    expect(utilizationPressure(nodeCapacityUtilization(allocationWorker, "memory"))).toBe(
      "unknown",
    );
    expect(utilizationPressure(nodeCapacityUtilization(allocationWorker, "filesystem"))).toBe(
      "high",
    );
    expect(
      nodeCapacityUtilization({ ...allocationWorker, storage_mountpoint: null }, "filesystem"),
    ).toBeNull();
  });

  it.each([
    [0, "normal"],
    [79.9, "normal"],
    [80, "elevated"],
    [89.9, "elevated"],
    [90, "high"],
    [120, "high"],
    [null, "unknown"],
  ] as const)("classifies verified utilization %s as %s", (value, pressure) => {
    expect(utilizationPressure(value)).toBe(pressure);
  });
});
