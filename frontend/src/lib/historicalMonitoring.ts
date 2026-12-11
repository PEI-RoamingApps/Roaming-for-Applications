import { monitoringApi } from "./monitoringApi";
import { parseHistoricalUsage, parseHistoricalComparison } from "./historicalValidation";
import { evaluationPoints, type HistoryTarget, type HistoryQuery } from "./historyQuery";
import { formatBytes, formatCpu } from "./liveMonitoring";
import type {
  HistoricalSample,
  HistoricalUsage,
  HistoricalComparison,
} from "../types/monitoringApi";

export type HistoryResult =
  | { kind: "usage"; data: HistoricalUsage }
  | { kind: "comparison"; data: HistoricalComparison };

export async function loadHistory(
  target: HistoryTarget,
  query: HistoryQuery,
  signal: AbortSignal,
): Promise<HistoryResult> {
  const zone = target.dimension === "zone";
  if (query.kind === "usage") {
    const response = zone
      ? await monitoringApi.getZoneResourceUsageHistory(target.id, query.range, { signal })
      : await monitoringApi.getOperatorResourceUsageHistory(query.range, { signal });
    return { kind: "usage", data: parseHistoricalUsage(response, target, query.range) };
  }
  const response = zone
    ? await monitoringApi.compareZoneResourceUsageHistory(target.id, query.periods, { signal })
    : await monitoringApi.compareOperatorResourceUsageHistory(query.periods, { signal });
  return { kind: "comparison", data: parseHistoricalComparison(response, target, query.periods) };
}

export const historicalMetrics = {
  cpu_millicores: { name: "CPU usage", color: "#315be8" },
  memory_bytes: { name: "Memory usage", color: "#7769b4" },
  ephemeral_storage_used_bytes: { name: "Ephemeral storage used", color: "#057d66" },
  network_rx_bytes_per_second: { name: "Receive rate", color: "#087daf" },
  network_tx_bytes_per_second: { name: "Transmit rate", color: "#a44a17" },
} as const;
export type HistoricalMetric = keyof typeof historicalMetrics;
export const historicalMetricKeys = Object.keys(historicalMetrics) as HistoricalMetric[];
const numberFormat = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 });
const timeFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
export const historyTime = (value: string | number) => timeFormat.format(new Date(value));
export const historyPercent = (value: number | null | undefined) =>
  value == null ? "Unavailable" : `${numberFormat.format(value)}%`;

export function formatHistoricalValue(
  metric: HistoricalMetric,
  value: number | null | undefined,
): string {
  if (value == null) return "Unavailable";
  const amount = metric === "cpu_millicores" ? formatCpu(Math.abs(value)) : formatBytes(Math.abs(value));
  if (metric === "cpu_millicores") return `${value < 0 ? "−" : ""}${amount}`;
  return `${value < 0 ? "−" : ""}${amount}${metric.endsWith("_per_second") ? "/s" : ""}`;
}

export function historyGrid(history: HistoricalUsage) {
  if (!history.samples.length) return [];
  const start = Date.parse(history.start);
  const count = evaluationPoints(Date.parse(history.end) - start, history.step_seconds);
  const samples = new Map(history.samples.map((sample) => [Date.parse(sample.timestamp), sample]));
  return Array.from({ length: count }, (_, index) => {
    const time = start + index * history.step_seconds * 1000;
    return { time, sample: samples.get(time) };
  });
}

export function historyReading(sample: HistoricalSample | undefined, metric: HistoricalMetric) {
  const detail = sample?.metric_details[metric];
  const coverage = sample?.coverage[metric];
  const value = sample?.metrics[metric];
  const expected = coverage?.expected_workloads ?? 0;
  const hasWorkloads = expected > 0;
  const verified =
    hasWorkloads &&
    detail?.status === "available" &&
    coverage?.complete_workloads === expected &&
    value !== undefined;
  const provisional =
    !verified &&
    hasWorkloads &&
    detail !== undefined &&
    detail.status !== "unavailable" &&
    value !== undefined;
  const quality = verified
    ? "Verified"
    : coverage?.expected_workloads === 0
      ? "No expected workloads"
      : provisional || detail?.status === "incomplete"
        ? "Incomplete coverage"
        : "Missing observation";
  return {
    verified: verified ? value : null,
    provisional: provisional ? value : null,
    coverage,
    quality,
    sampleAt: detail?.prometheus_sample_at ?? null,
  };
}
