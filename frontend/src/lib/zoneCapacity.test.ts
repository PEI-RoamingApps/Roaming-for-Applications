import { describe, expect, it } from "vitest";
import { zoneCapacity } from "../test/zoneMonitoringFixtures";
import { MonitoringValidationError, parseZoneCapacityOverview } from "./monitoringValidation";
import {
  capacityDataStatus,
  capacityReason,
  displayStatus,
  memoryFormatter,
  percentLabel,
  reservedPercent,
  resourceStatus,
  summarizeZoneCapacity,
  thresholdsText,
} from "./zoneCapacity";

const second = "14a82fa2-4bed-42ae-8fa4-da718bdf7cc7";
const third = "e09a1603-c4de-41d9-84e6-9d6f5c15800a";

describe("parseZoneCapacityOverview", () => {
  it("accepts the SRM summary with and without a warning threshold", () => {
    const withoutWarning = { ...zoneCapacity({ zone_id: second }) };
    delete withoutWarning.warning_threshold;
    const overview = { zones: [zoneCapacity(), withoutWarning] };

    expect(parseZoneCapacityOverview(overview)).toBe(overview);
  });

  it.each([
    ["a missing list", {}],
    ["a duplicate zone", { zones: [zoneCapacity(), zoneCapacity()] }],
    ["an unknown status", { zones: [zoneCapacity({ status: "full" as never })] }],
    ["a threshold above one", { zones: [zoneCapacity({ overloaded_threshold: 1.5 })] }],
    ["a zero threshold", { zones: [zoneCapacity({ warning_threshold: 0 })] }],
    [
      "a negative total",
      { zones: [zoneCapacity({ cpu_millicores: { total: -1, allocated: 0, available: 0 } })] },
    ],
    ["more counted than reported nodes", { zones: [zoneCapacity({ nodes_counted: 2 })] }],
    ["a time without a zone", { zones: [zoneCapacity({ updated_at: "2026-12-13T12:00:00" })] }],
  ])("rejects %s", (_, value) => {
    expect(() => parseZoneCapacityOverview(value)).toThrow(MonitoringValidationError);
  });
});

describe("summarizeZoneCapacity", () => {
  it("counts zones by status without adding CPU or memory across zones", () => {
    const summary = summarizeZoneCapacity([
      zoneCapacity(),
      zoneCapacity({
        zone_id: second,
        status: "ok",
        utilization: 0.25,
        complete: false,
        nodes_reported: 2,
        cpu_millicores: { total: 4000, allocated: 1000, available: 3000 },
        memory_mb: { total: 1000, allocated: 250, available: 750 },
      }),
      zoneCapacity({
        zone_id: third,
        status: "unknown",
        complete: false,
        nodes_counted: 0,
        cpu_millicores: { total: 0, allocated: 0, available: 0 },
        memory_mb: { total: 0, allocated: 0, available: 0 },
      }),
    ]);

    expect(summary).not.toHaveProperty("cpuMillicores");
    expect(summary.statuses).toEqual({ ok: 1, warning: 1, overloaded: 0, unknown: 1 });
    expect(summary.partialZones).toBe(1);
  });

  it("reports the data state in the shared vocabulary", () => {
    expect(capacityDataStatus([zoneCapacity()])).toBeUndefined();
    expect(capacityDataStatus([zoneCapacity({ complete: false })])).toBe("partial");
    expect(
      capacityDataStatus([zoneCapacity({ status: "unknown", complete: false, nodes_counted: 0 })]),
    ).toBe("unavailable");
  });
});

describe("capacity helpers", () => {
  it("has no reserved share without anything allocatable", () => {
    expect(reservedPercent({ total: 0, allocated: 0, available: 0 })).toBeNull();
    expect(reservedPercent({ total: 200, allocated: 50, available: 150 })).toBe(25);
  });

  it("rounds percentages down so a value under a threshold never reads as on it", () => {
    expect(percentLabel(89.6)).toBe("89%");
    expect(percentLabel(90)).toBe("90%");
    expect(percentLabel(0.46)).toBe("0.4%");
    expect(percentLabel(0)).toBe("0%");
    // Float error must not cost a percent: 0.57 * 100 is 56.99999999999999.
    expect(percentLabel((570 / 1000) * 100)).toBe("57%");
    expect(percentLabel((29 / 100) * 100)).toBe("29%");
  });

  it("uses one memory unit for a whole set", () => {
    const gib = 1024 ** 3;
    const mixed = memoryFormatter([16 * gib, 0.5 * gib]);
    expect(mixed(0.5 * gib)).toBe("0.5 GiB");
    expect(memoryFormatter([0.5 * gib])(0.5 * gib)).toBe("512 MiB");
  });

  it("rates one resource against the zone thresholds", () => {
    const zone = { warning_threshold: 0.8, overloaded_threshold: 0.9 };
    const reserved = (allocated: number, total = 100) => ({
      total,
      allocated,
      available: total - allocated,
    });
    expect(resourceStatus(reserved(79), zone)).toBe("ok");
    expect(resourceStatus(reserved(80), zone)).toBe("warning");
    expect(resourceStatus(reserved(90), zone)).toBe("overloaded");
    // Without an SRM warning threshold the dashboard's elevated level (80%) applies.
    expect(resourceStatus(reserved(85), { overloaded_threshold: 0.9 })).toBe("warning");
    expect(resourceStatus(reserved(70), { overloaded_threshold: 0.5 })).toBe("overloaded");
    expect(resourceStatus(reserved(40), { overloaded_threshold: 0.5 })).toBe("ok");
    // Exactly on a threshold counts, although 0.7 * 100 is 70.00000000000001.
    expect(resourceStatus(reserved(700, 1000), { overloaded_threshold: 0.7 })).toBe("overloaded");
    expect(resourceStatus(reserved(0, 0), zone)).toBe("unknown");
  });

  it("describes the thresholds and points to the bars when zones differ", () => {
    expect(thresholdsText([zoneCapacity()])).toBe(
      "A zone is elevated from 80% reserved and overloaded from 90% reserved.",
    );
    expect(thresholdsText([zoneCapacity({ warning_threshold: null })])).toBe(
      "A zone is elevated from 80% reserved and overloaded from 90% reserved.",
    );
    expect(
      thresholdsText([zoneCapacity({ warning_threshold: null, overloaded_threshold: 0.5 })]),
    ).toBe("A zone is overloaded from 50% reserved.");
    expect(
      thresholdsText([
        zoneCapacity(),
        zoneCapacity({ zone_id: second, overloaded_threshold: 0.95 }),
      ]),
    ).toBe("Thresholds differ by zone; the marks on each bar show them.");
  });

  it("shows the SRM's overloaded and unknown states and adds the elevated band", () => {
    const at = (status: "ok" | "overloaded" | "unknown", utilization: number) =>
      displayStatus(zoneCapacity({ status, utilization, warning_threshold: null }));
    expect(at("ok", 0.85)).toBe("warning");
    expect(at("ok", 0.5)).toBe("ok");
    expect(at("overloaded", 0.95)).toBe("overloaded");
    expect(at("unknown", 0)).toBe("unknown");
  });

  it("explains known reasons and keeps unknown ones readable", () => {
    expect(capacityReason("pod_accounting_disabled")).toBe("pod accounting is turned off");
    expect(capacityReason("control_path_unavailable")).toBe(
      "a cluster of the zone could not be reached",
    );
    expect(capacityReason("new_srm_reason")).toBe("new srm reason");
    expect(capacityReason(null)).toBeNull();
  });
});
