import { describe, expect, it } from "vitest";
import {
  comparisonResponse,
  emptyHistory,
  operatorHistory,
  usageResponse,
} from "../test/historyFixtures";
import { localZone } from "../test/monitoringFixtures";
import { historyGrid, historyReading } from "./historicalMonitoring";
import { parseHistoricalComparison, parseHistoricalUsage } from "./historicalValidation";
import {
  customHistory,
  customPeriods,
  evaluationPoints,
  historyQueryKey,
  presetHistory,
  previousPeriod,
} from "./historyQuery";

const now = Date.parse("2026-12-07T18:35:12.444Z");
const range = presetHistory("15m", now);
const periods = previousPeriod(range);
const raw = usageResponse(range);
const cpu = "cpu_millicores";

describe("historical queries", () => {
  it.each([
    ["15m", 900, 30, 31],
    ["1h", 3600, 30, 121],
    ["24h", 86400, 120, 721],
    ["7d", 604800, 600, 1009],
  ] as const)("uses the prescribed %s range and inclusive grid", (preset, seconds, step, count) => {
    const result = presetHistory(preset, now);
    expect(result.end).toBe("2026-12-07T18:35:12.000Z");
    expect(Date.parse(result.end) - Date.parse(result.start)).toBe(seconds * 1000);
    expect(result.step_seconds).toBe(step);
    expect(evaluationPoints(seconds * 1000, step)).toBe(count);
  });

  it("chooses a whole-second cadence below both inclusive point limits", () => {
    const range = customHistory("2026-01-01T00:00", "2026-02-01T00:00");
    const duration = Date.parse(range.end) - Date.parse(range.start);
    expect(evaluationPoints(duration, range.step_seconds)).toBeLessThanOrEqual(3000);
    const previous = previousPeriod(range);
    expect(Date.parse(previous.baseline_end) - Date.parse(previous.baseline_start)).toBe(duration);
    expect(Date.parse(previous.current_start) - Date.parse(previous.baseline_end)).toBe(
      previous.step_seconds * 1000,
    );
    expect(2 * evaluationPoints(duration, previous.step_seconds)).toBeLessThanOrEqual(3000);
    expect(2 * evaluationPoints(duration, previous.step_seconds - 1)).toBeGreaterThan(3000);
    const selected = customPeriods(
      "2026-01-01T00:00",
      "2026-02-01T00:00",
      "2025-01-01T00:00",
      "2025-02-01T00:00",
    );
    expect(selected.step_seconds).toBe(previous.step_seconds);
  });

  it("preserves one point for an instant and rejects inverted, invalid, and unequal dates", () => {
    const instant = "2026-02-01T00:00";
    expect(evaluationPoints(0, customHistory(instant, instant).step_seconds)).toBe(1);
    expect(() => customHistory("2026-02-30T00:00", instant)).toThrow("valid");
    expect(() => customHistory(instant, "2026-01-01T00:00")).toThrow("after");
    expect(() => customPeriods(instant, instant, "2026-01-01T00:00", instant)).toThrow("equal");
  });

  it("keys requests by scope, period endpoints and resolution", () => {
    const key = historyQueryKey(operatorHistory, { kind: "usage", range });
    expect(key).not.toBe(
      historyQueryKey({ dimension: "zone", id: localZone }, { kind: "usage", range }),
    );
    expect(key).not.toBe(
      historyQueryKey(operatorHistory, { kind: "usage", range: { ...range, step_seconds: 31 } }),
    );
    const comparisonKey = historyQueryKey(operatorHistory, { kind: "comparison", periods });
    for (const field of [
      "baseline_start",
      "baseline_end",
      "current_start",
      "current_end",
    ] as const) {
      expect(comparisonKey).not.toBe(
        historyQueryKey(operatorHistory, {
          kind: "comparison",
          periods: { ...periods, [field]: "2027-01-01T00:00:00Z" },
        }),
      );
    }
  });
});

describe("historical response contracts", () => {
  it("allows workload coverage to change, preserves zero and separates provisional values and gaps", () => {
    const validated = parseHistoricalUsage(raw, operatorHistory, range);
    const grid = historyGrid(validated);
    expect(grid.slice(0, 7).map((row) => historyReading(row.sample, cpu).verified)).toEqual([
      null,
      0,
      8,
      null,
      null,
      4,
      6,
    ]);
    expect(historyReading(grid[0].sample, cpu).quality).toBe("No expected workloads");
    expect(historyReading(grid[3].sample, cpu).provisional).toBe(1234);
    expect(historyReading(grid[4].sample, cpu).quality).toBe("Missing observation");
    expect(historyReading(grid[1].sample, cpu).sampleAt).toBeTruthy();
    const sparse = parseHistoricalUsage(
      { ...raw, samples: raw.samples.filter((_, index) => index !== 4) },
      operatorHistory,
      range,
    );
    expect(historyGrid(sparse)[4].sample).toBeUndefined();
  });

  it("accepts empty unavailable history and null statistics", () => {
    const empty = emptyHistory(range);
    expect(parseHistoricalUsage(empty, operatorHistory, range)).toBe(empty);
    expect(historyGrid(empty)).toEqual([]);
    expect(empty.statistics[cpu]?.avg).toBeNull();
  });

  it("checks timezones and fractional-second grid membership by instant", () => {
    const start = "2026-12-07T18:00:00.123456Z";
    const request = { start, end: start, step_seconds: 30 };
    const empty = emptyHistory(request);
    const timestamp = "2026-12-07T19:00:00.123456+01:00";
    const sample = {
      timestamp,
      source: "prometheus",
      metrics: {},
      metric_details: {},
      coverage: {},
    };
    expect(
      parseHistoricalUsage(
        { ...empty, start: timestamp, samples: [sample] },
        operatorHistory,
        request,
      ).samples,
    ).toHaveLength(1);
    expect(() =>
      parseHistoricalUsage(
        {
          ...empty,
          samples: [{ ...sample, timestamp: "2026-12-07T19:00:00.123455+01:00" }],
        },
        operatorHistory,
        request,
      ),
    ).toThrow();
  });

  it.each([
    { ...raw, dimension: "zone" },
    { ...raw, dimension_id: "different-provider" },
    { ...raw, step_seconds: 29 },
    { ...raw, end: raw.start },
    { ...raw, samples: [raw.samples[0], raw.samples[0]] },
    { ...raw, samples: [raw.samples[1], raw.samples[0]] },
    { ...raw, samples: [{ ...raw.samples[0], timestamp: "2026-12-07T18:20:12" }] },
    { ...raw, samples: [{ ...raw.samples[0], timestamp: "2026-12-07T18:20:13Z" }] },
    { ...raw, samples: [{ ...raw.samples[0], metrics: { memory_bytes: 0.1 } }] },
    {
      ...raw,
      samples: [
        {
          ...raw.samples[0],
          coverage: {
            [cpu]: { expected_workloads: 0, measured_workloads: 1, complete_workloads: 0 },
          },
        },
      ],
    },
    {
      ...raw,
      samples: [
        {
          ...raw.samples[0],
          metric_details: { [cpu]: { status: "available", prometheus_sample_at: "yesterday" } },
        },
      ],
    },
    { ...raw, statistics: { [cpu]: { ...raw.statistics[cpu], complete_points: 10 } } },
  ])("rejects invalid historical response %j", (payload) => {
    expect(() => parseHistoricalUsage(payload, operatorHistory, range)).toThrow();
  });

  it("accepts signed changes, fractional byte averages and a null percentage for zero baseline", () => {
    const response = comparisonResponse(periods);
    const result = parseHistoricalComparison(response, operatorHistory, periods);
    expect(result.baseline.statistics.memory_bytes?.avg).toBe(1.5);
    expect(result.changes.memory_bytes?.avg.absolute).toBe(-1.5);
    expect(result.changes[cpu]?.avg.percentage).toBe(-50);
    expect(result.changes[cpu]?.min.percentage).toBeNull();
  });

  it("rejects mismatched periods, a percentage on a zero baseline and nonfinite differences", () => {
    const response = comparisonResponse(periods);
    expect(() =>
      parseHistoricalComparison(
        { ...response, baseline: { ...response.baseline, end: periods.current_end } },
        operatorHistory,
        periods,
      ),
    ).toThrow();
    for (const percentage of [10, Infinity]) {
      const bad = {
        ...response,
        changes: {
          ...response.changes,
          [cpu]: { ...response.changes[cpu], min: { absolute: 2, percentage } },
        },
      };
      expect(() => parseHistoricalComparison(bad, operatorHistory, periods)).toThrow();
    }
  });
});
