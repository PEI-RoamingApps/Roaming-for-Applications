import type { HistoricalComparison, HistoricalUsage } from "../types/monitoringApi";
import type { HistoryPeriods, HistoryRange, HistoryTarget } from "./historyQuery";
import {
  awareTimestamp,
  count,
  isMonitoringUuid,
  measurement,
  metricDetails,
  MonitoringValidationError,
  object,
  resourceMeasurement,
  text,
  usageStatus,
} from "./monitoringValidation";

const fields = ["min", "avg", "max"] as const;

function instant(value: unknown, name: string): bigint {
  awareTimestamp(value, name);
  const fraction = /\.(\d{1,6})(?=Z|[+-])/.exec(value)?.[1] ?? "";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || (value.includes(".") && !fraction))
    throw new MonitoringValidationError(name);
  // JavaScript dates truncate Python's microseconds. Preserve them in grid and boundary comparisons.
  return BigInt(ms) * 1000n + BigInt(fraction.padEnd(6, "0").slice(3));
}

function grid(
  period: Record<string, unknown>,
  start: string,
  end: string,
  step: bigint,
  name: string,
) {
  const first = instant(start, "requested start");
  const last = instant(end, "requested end");
  if (
    first > last ||
    instant(period.start, `${name}.start`) !== first ||
    instant(period.end, `${name}.end`) !== last
  ) {
    throw new MonitoringValidationError(`${name} time boundaries`);
  }
  usageStatus(period.status, `${name}.status`);
  if (period.reason !== null) text(period.reason, `${name}.reason`);
  return { first, last, points: Number((last - first) / step) + 1 };
}

function identity(value: unknown, target: HistoryTarget, stepSeconds: number) {
  const body = object(value, "historical response");
  const id = body.dimension_id;
  if (
    body.dimension !== target.dimension ||
    (target.dimension === "zone"
      ? !isMonitoringUuid(id) || id.toLowerCase() !== target.id.toLowerCase()
      : id !== target.id)
  )
    throw new MonitoringValidationError("historical response identity");
  if (body.step_seconds !== stepSeconds || !Number.isSafeInteger(stepSeconds) || stepSeconds <= 0) {
    throw new MonitoringValidationError("historical response step");
  }
  return { body, step: BigInt(stepSeconds) * 1_000_000n };
}

function values(body: Record<string, unknown>, points: number, name: string) {
  for (const field of fields) {
    if (body[field] === null) continue;
    measurement(body[field], `${name}.${field}`);
    if (points === 0) throw new MonitoringValidationError(`${name} values require observations`);
  }
  const { min, avg, max } = body;
  const ordered = [min, avg, max].filter((value): value is number => typeof value === "number");
  if (ordered.some((value, index) => index > 0 && value < ordered[index - 1])) {
    throw new MonitoringValidationError(`${name} statistic order`);
  }
}

function statistics(value: unknown, points: number) {
  const byMetric = object(value, "statistics");
  for (const [metric, item] of Object.entries(byMetric)) {
    const name = `statistics.${metric}`;
    const stats = object(item, name);
    const {
      expected_points: expected,
      measured_points: measured,
      complete_points: complete,
      incomplete_points: incomplete,
      unavailable_points: unavailable,
      coverage_ratio: ratio,
    } = stats;
    count(expected, `${name}.expected_points`);
    count(measured, `${name}.measured_points`);
    count(complete, `${name}.complete_points`);
    count(incomplete, `${name}.incomplete_points`);
    count(unavailable, `${name}.unavailable_points`);
    if (
      expected > points ||
      measured !== complete + incomplete ||
      expected !== measured + unavailable
    ) {
      throw new MonitoringValidationError(`${name} point counts`);
    }
    const expectedStatus = !measured
      ? "unavailable"
      : complete === expected
        ? "available"
        : "partial";
    if (stats.status !== expectedStatus) throw new MonitoringValidationError(`${name}.status`);
    if (expected) {
      measurement(ratio, `${name}.coverage_ratio`);
      if (ratio > 1 || Math.abs(ratio - complete / expected) > 1e-12)
        throw new MonitoringValidationError(`${name}.coverage_ratio`);
    } else if (ratio !== null) {
      throw new MonitoringValidationError(`${name}.coverage_ratio`);
    }
    values(stats, complete, name);
    if (stats.provisional !== null) {
      values(object(stats.provisional, `${name}.provisional`), incomplete, `${name}.provisional`);
    }
  }
  return byMetric;
}

function contributorCoverage(value: unknown) {
  for (const [key, item] of Object.entries(object(value, "sample.coverage"))) {
    const name = `sample.coverage.${key}`;
    const coverage = object(item, name);
    const { expected_workloads, measured_workloads, complete_workloads } = coverage;
    count(expected_workloads, `${name}.expected_workloads`);
    count(measured_workloads, `${name}.measured_workloads`);
    count(complete_workloads, `${name}.complete_workloads`);
    if (complete_workloads > measured_workloads || measured_workloads > expected_workloads) {
      throw new MonitoringValidationError(name);
    }
  }
}

export function parseHistoricalUsage(
  value: unknown,
  target: HistoryTarget,
  request: HistoryRange,
): HistoricalUsage {
  const { body, step } = identity(value, target, request.step_seconds);
  const { first, last, points } = grid(body, request.start, request.end, step, "history");
  if (!Array.isArray(body.samples) || body.samples.length > points)
    throw new MonitoringValidationError("samples");
  let previous = first - 1n;
  for (const item of body.samples) {
    const sample = object(item, "sample");
    const time = instant(sample.timestamp, "sample.timestamp");
    if (time <= previous || time > last || (time - first) % step !== 0n) {
      throw new MonitoringValidationError(
        "sample timestamps must be ordered, unique, and on the evaluation grid",
      );
    }
    previous = time;
    text(sample.source, "sample.source");
    for (const [metric, amount] of Object.entries(object(sample.metrics, "sample.metrics"))) {
      resourceMeasurement(amount, metric, `sample.metrics.${metric}`);
    }
    metricDetails(sample.metric_details, "sample");
    contributorCoverage(sample.coverage);
  }
  statistics(body.statistics, points);
  return value as HistoricalUsage;
}

function nullableDifference(value: unknown, name: string) {
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value)))
    throw new MonitoringValidationError(name);
}

export function parseHistoricalComparison(
  value: unknown,
  target: HistoryTarget,
  request: HistoryPeriods,
): HistoricalComparison {
  const { body, step } = identity(value, target, request.step_seconds);
  const baseline = object(body.baseline, "baseline");
  const current = object(body.current, "current");
  const before = grid(baseline, request.baseline_start, request.baseline_end, step, "baseline");
  const after = grid(current, request.current_start, request.current_end, step, "current");
  const baselineStats = statistics(baseline.statistics, before.points);
  const currentStats = statistics(current.statistics, after.points);
  for (const [metric, item] of Object.entries(object(body.changes, "changes"))) {
    const changes = object(item, `changes.${metric}`);
    const base = Object.hasOwn(baselineStats, metric)
      ? object(baselineStats[metric], "baseline metric")
      : undefined;
    const now = Object.hasOwn(currentStats, metric)
      ? object(currentStats[metric], "current metric")
      : undefined;
    for (const key of fields) {
      const name = `changes.${metric}.${key}`;
      const diff = object(changes[key], name);
      nullableDifference(diff.absolute, `${name}.absolute`);
      nullableDifference(diff.percentage, `${name}.percentage`);
      if (
        (base?.[key] == null || now?.[key] == null) &&
        (diff.absolute !== null || diff.percentage !== null)
      ) {
        throw new MonitoringValidationError(`${name} requires verified statistics`);
      }
      if (base?.[key] === 0 && diff.percentage !== null)
        throw new MonitoringValidationError(`${name}.percentage requires a nonzero baseline`);
    }
  }
  return value as HistoricalComparison;
}
