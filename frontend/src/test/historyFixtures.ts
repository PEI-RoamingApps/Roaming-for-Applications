import type {
  HistoricalComparison,
  HistoricalSample,
  HistoricalUsage,
  MetricStatistics,
} from "../types/monitoringApi";
import {
  evaluationPoints,
  type HistoryRange,
  type HistoryPeriods,
  type HistoryTarget,
} from "../lib/historyQuery";

export const operatorHistory: HistoryTarget = { dimension: "operator", id: "local-provider" };

function statistic(verified: number[], provisional: number[], unavailable = 0): MetricStatistics {
  function values(numbers: number[]) {
    return numbers.length
      ? {
          min: Math.min(...numbers),
          avg: numbers.reduce((a, b) => a + b, 0) / numbers.length,
          max: Math.max(...numbers),
        }
      : { min: null, avg: null, max: null };
  }
  const measured = verified.length + provisional.length;
  const expected = measured + unavailable;
  return {
    ...values(verified),
    status: !measured ? "unavailable" : verified.length === expected ? "available" : "partial",
    expected_points: expected,
    measured_points: measured,
    complete_points: verified.length,
    incomplete_points: provisional.length,
    unavailable_points: unavailable,
    coverage_ratio: expected ? verified.length / expected : null,
    provisional: provisional.length ? values(provisional) : null,
  };
}

export function usageResponse(range: HistoryRange, target = operatorHistory): HistoricalUsage {
  const count = evaluationPoints(
    Date.parse(range.end) - Date.parse(range.start),
    range.step_seconds,
  );
  const expected = [0, 1, 1, 2, 1, 1, 1];
  const complete = [0, 1, 1, 0, 0, 1, 1];
  const readings = [null, 0, 8, 1234, null, 4, 6];
  const samples: HistoricalSample[] = Array.from({ length: count }, (_, index) => {
    const value = readings[index];
    const instant = Date.parse(range.start) + index * range.step_seconds * 1000;
    return {
      timestamp: new Date(instant).toISOString(),
      source: "prometheus",
      metrics: value == null ? {} : { cpu_millicores: value },
      coverage: {
        cpu_millicores: {
          expected_workloads: expected[index] ?? 0,
          measured_workloads: value == null ? 0 : 1,
          complete_workloads: complete[index] ?? 0,
        },
      },
      metric_details: {
        cpu_millicores: {
          status: value == null ? "unavailable" : complete[index] ? "available" : "incomplete",
          reason:
            value == null
              ? expected[index]
                ? "no_contributor_samples"
                : "no_expected_workloads"
              : null,
          prometheus_sample_at: value == null ? null : new Date(instant - 5000).toISOString(),
        },
      },
    };
  });
  const stats = statistic(
    [0, 8, 4, 6].filter((_, index) => [1, 2, 5, 6][index] < count),
    count > 3 ? [1234] : [],
    count > 4 ? 1 : 0,
  );
  return {
    ...range,
    dimension: target.dimension,
    dimension_id: target.id,
    status: stats.status,
    reason: stats.status === "partial" ? "incomplete_workload_coverage" : null,
    samples,
    statistics: { cpu_millicores: stats },
  };
}

export function emptyHistory(range: HistoryRange, target = operatorHistory): HistoricalUsage {
  return {
    ...range,
    dimension: target.dimension,
    dimension_id: target.id,
    status: "unavailable",
    reason: "no_expected_workloads",
    samples: [],
    statistics: { cpu_millicores: statistic([], []) },
  };
}

export function comparisonResponse(
  periods: HistoryPeriods,
  target = operatorHistory,
): HistoricalComparison {
  return {
    dimension: target.dimension,
    dimension_id: target.id,
    step_seconds: periods.step_seconds,
    baseline: {
      start: periods.baseline_start,
      end: periods.baseline_end,
      status: "available",
      reason: null,
      statistics: { cpu_millicores: statistic([0, 10], []), memory_bytes: statistic([1, 2], []) },
    },
    current: {
      start: periods.current_start,
      end: periods.current_end,
      status: "partial",
      reason: "incomplete_workload_coverage",
      statistics: { cpu_millicores: statistic([2, 3], [8]), memory_bytes: statistic([0, 0], []) },
    },
    changes: {
      cpu_millicores: {
        min: { absolute: 2, percentage: null },
        avg: { absolute: -2.5, percentage: -50 },
        max: { absolute: -7, percentage: -70 },
      },
      memory_bytes: {
        min: { absolute: -1, percentage: -100 },
        avg: { absolute: -1.5, percentage: -100 },
        max: { absolute: -2, percentage: -100 },
      },
    },
  };
}
