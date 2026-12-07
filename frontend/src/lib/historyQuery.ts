import type {
  HistoricalComparisonParams,
  HistoricalRangeParams,
  UsageDimension,
} from "../types/monitoringApi";

const SECOND = 1000;
const POINT_LIMIT = 3000;
const MIN_CUSTOM_STEP = 30;

export const historyPresets = {
  "15m": { seconds: 900, step: 30, label: "15 minutes" },
  "1h": { seconds: 3600, step: 30, label: "1 hour" },
  "24h": { seconds: 86_400, step: 120, label: "24 hours" },
  "7d": { seconds: 604_800, step: 600, label: "7 days" },
} as const;

export type HistoryPreset = keyof typeof historyPresets;
export type HistoryTarget = { dimension: UsageDimension; id: string };
export type HistoryRange = Required<HistoricalRangeParams>;
export type HistoryPeriods = Required<HistoricalComparisonParams>;
export type HistoryQuery =
  | { kind: "usage"; range: HistoryRange }
  | { kind: "comparison"; periods: HistoryPeriods };

export function evaluationPoints(durationMs: number, stepSeconds: number): number {
  return Math.floor(durationMs / (stepSeconds * SECOND)) + 1;
}

function fitStep(durationMs: number, minimum: number, limit: number): number {
  // The starting point counts, even when the end is between grid points.
  return Math.max(minimum, Math.floor(durationMs / (limit * SECOND)) + 1);
}

export function presetHistory(preset: HistoryPreset, now = Date.now()): HistoryRange {
  const { seconds, step } = historyPresets[preset];
  const end = Math.floor(now / SECOND) * SECOND;
  return {
    start: new Date(end - seconds * SECOND).toISOString(),
    end: new Date(end).toISOString(),
    step_seconds: step,
  };
}

export function utcInput(timestamp: string): string {
  return new Date(timestamp).toISOString().slice(0, 19);
}

function inputTimestamp(value: string): number {
  const normalized = value.length === 16 ? `${value}:00` : value;
  const time = Date.parse(`${normalized}Z`);
  if (
    !Number.isFinite(time) ||
    normalized.startsWith("0000-") ||
    utcInput(new Date(time).toISOString()) !== normalized
  ) {
    throw new Error("Enter valid start and end times in UTC.");
  }
  return time;
}

function readRange(start: string, end: string) {
  const first = inputTimestamp(start);
  const last = inputTimestamp(end);
  if (last < first) throw new Error("End time must be on or after the start time.");
  return { start: first, end: last, duration: last - first };
}

export function customHistory(start: string, end: string): HistoryRange {
  const range = readRange(start, end);
  return {
    start: new Date(range.start).toISOString(),
    end: new Date(range.end).toISOString(),
    step_seconds: fitStep(range.duration, MIN_CUSTOM_STEP, POINT_LIMIT),
  };
}

export function previousPeriod(range: HistoryRange): HistoryPeriods {
  const currentStart = Date.parse(range.start);
  const duration = Date.parse(range.end) - currentStart;
  const step = fitStep(duration, range.step_seconds, POINT_LIMIT / 2);
  // End at the preceding grid point so inclusive endpoints do not share observations.
  const baselineEnd = currentStart - step * SECOND;
  return {
    baseline_start: new Date(baselineEnd - duration).toISOString(),
    baseline_end: new Date(baselineEnd).toISOString(),
    current_start: range.start,
    current_end: range.end,
    step_seconds: step,
  };
}

export function customPeriods(
  baselineStart: string,
  baselineEnd: string,
  currentStart: string,
  currentEnd: string,
): HistoryPeriods {
  const baseline = readRange(baselineStart, baselineEnd);
  const current = readRange(currentStart, currentEnd);
  if (current.duration !== baseline.duration)
    throw new Error("Baseline and current periods must have equal durations.");
  return {
    baseline_start: new Date(baseline.start).toISOString(),
    baseline_end: new Date(baseline.end).toISOString(),
    current_start: new Date(current.start).toISOString(),
    current_end: new Date(current.end).toISOString(),
    step_seconds: fitStep(current.duration, MIN_CUSTOM_STEP, POINT_LIMIT / 2),
  };
}

export function historyQueryKey(target: HistoryTarget, query: HistoryQuery): string {
  const prefix = ["history", target.dimension, target.id, query.kind];
  if (query.kind === "usage") {
    const { start, end, step_seconds } = query.range;
    return JSON.stringify([...prefix, start, end, step_seconds]);
  }
  const { baseline_start, baseline_end, current_start, current_end, step_seconds } = query.periods;
  return JSON.stringify([
    ...prefix,
    baseline_start,
    baseline_end,
    current_start,
    current_end,
    step_seconds,
  ]);
}
