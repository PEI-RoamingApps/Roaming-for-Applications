import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OverviewContent } from "../pages/OverviewPage";
import type { MonitoringSnapshot } from "../hooks/useMonitoringEndpoint";
import type { CurrentUsage, MonitoringScope } from "../types/monitoringApi";
import { ambiguousWorkloadUsage, scope, usage } from "../test/monitoringFixtures";
import { resourceReading } from "./applicationInventory";
import { formatCpu } from "./liveMonitoring";

const state = <T,>(data: T | null) =>
  ({
    data,
    updatedAt: Date.UTC(2026, 11, 11, 12),
    error: null,
    loading: false,
    refreshing: false,
    stale: false,
    checking: false,
    refresh: () => undefined,
  }) satisfies MonitoringSnapshot<T> & { checking: boolean; refresh: () => void };

it("prefers the verified total", () => {
  expect(resourceReading(usage, "cpu_millicores")).toEqual({ kind: "verified", value: 0.00005 });
});

it("shows a lower bound from measured workloads when coverage is incomplete", () => {
  // One of two workloads reported ephemeral storage, so the total is at least that reading.
  expect(resourceReading(usage, "ephemeral_storage_used_bytes")).toEqual({
    kind: "partial",
    value: 1024,
    measured: 1,
    expected: 2,
  });
  const html = renderToStaticMarkup(
    <OverviewContent scope={state<MonitoringScope>(scope)} usage={state<CurrentUsage>(usage)} />,
  );
  expect(html).toContain("At least");
  expect(html).toContain("≥ ");
  expect(html).toContain("1 KiB");
  expect(html).toContain("based on 1 of 2 workloads");
});

it("excludes workloads whose identity is not verified from the lower bound", () => {
  const unverified: CurrentUsage = {
    ...usage,
    workloads: usage.workloads.map((row) => ({ ...row, identity_verified: false })),
  };
  expect(resourceReading(unverified, "ephemeral_storage_used_bytes")).toEqual({
    kind: "unavailable",
    measured: 1,
    expected: 2,
  });
});

it("never infers a value when the response is unavailable", () => {
  expect(resourceReading(ambiguousWorkloadUsage, "cpu_millicores").kind).toBe("unavailable");
  expect(resourceReading(null, "cpu_millicores").kind).toBe("unavailable");
});

it("formats CPU in vCPU and keeps tiny readings distinct from zero", () => {
  expect(formatCpu(3200)).toBe("3.2 vCPU");
  expect(formatCpu(250)).toBe("0.25 vCPU");
  expect(formatCpu(4.5)).toBe("0.0045 vCPU");
  expect(formatCpu(0)).toBe("0 vCPU");
  expect(formatCpu(null)).toBe("Unavailable");
});
