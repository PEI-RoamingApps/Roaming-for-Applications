import { useState } from "react";
import {
  formatHistoricalValue,
  historicalMetricKeys,
  historicalMetrics,
  historyPercent,
  type HistoricalMetric,
} from "../lib/historicalMonitoring";
import type {
  HistoricalComparison,
  HistoricalUsage,
  MetricStatistics,
} from "../types/monitoringApi";

const statistics = ["min", "avg", "max"] as const;
const labels = { min: "Minimum", avg: "Average", max: "Maximum" };

function Coverage({ stats }: { stats: MetricStatistics | undefined }) {
  if (!stats) return <p className="text-sm text-zinc-600">Coverage unavailable.</p>;
  return (
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
      {[
        ["Expected", stats.expected_points],
        ["Measured", stats.measured_points],
        ["Complete", stats.complete_points],
        ["Incomplete", stats.incomplete_points],
        ["Unavailable", stats.unavailable_points],
        [
          "Complete coverage",
          historyPercent(stats.coverage_ratio === null ? null : stats.coverage_ratio * 100),
        ],
      ].map(([label, count]) => (
        <div key={label} className="rounded-md bg-zinc-50 px-3 py-2">
          <dt className="text-xs text-zinc-600">{label}</dt>
          <dd className="font-medium tabular-nums">{count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HistoryStatistics({ history }: { history: HistoricalUsage }) {
  const keys = historicalMetricKeys.filter((metric) => history.statistics[metric] !== undefined);
  if (!keys.length)
    return <p className="mt-4 text-sm text-zinc-600">Statistics unavailable for this range.</p>;
  const provisional = keys.filter((metric) => history.statistics[metric]?.provisional != null);
  return (
    <div className="mt-5">
      <h3 className="text-base font-medium text-zinc-900">Verified statistics and coverage</h3>
      <div
        className="table-shell mt-2"
        role="region"
        aria-label="Verified historical statistics table"
        tabIndex={0}
      >
        <table className="data-table">
          <caption className="sr-only">Backend statistics from complete observations</caption>
          <thead>
            <tr>
              {[
                "Metric",
                "Minimum",
                "Average",
                "Maximum",
                "Expected",
                "Measured",
                "Complete",
                "Incomplete",
                "Unavailable",
                "Coverage",
              ].map((heading) => (
                <th key={heading} scope="col">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((metric) => {
              const row = history.statistics[metric]!;
              return (
                <tr key={metric}>
                  <th scope="row">{historicalMetrics[metric].name}</th>
                  {statistics.map((stat) => (
                    <td key={stat}>{formatHistoricalValue(metric, row[stat])}</td>
                  ))}
                  {[
                    row.expected_points,
                    row.measured_points,
                    row.complete_points,
                    row.incomplete_points,
                    row.unavailable_points,
                  ].map((value, index) => (
                    <td key={index}>{value.toLocaleString()}</td>
                  ))}
                  <td>
                    {historyPercent(row.coverage_ratio === null ? null : row.coverage_ratio * 100)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {provisional.length > 0 && (
        <details className="mt-4 rounded-lg border border-zinc-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-blue-800">
            View provisional statistics
          </summary>
          <p className="mt-2 text-xs text-zinc-600">
            These backend statistics describe incomplete observations.
          </p>
          <div
            className="table-shell mt-3"
            role="region"
            aria-label="Provisional historical statistics table"
            tabIndex={0}
          >
            <table className="data-table compact-table">
              <caption className="sr-only">Backend statistics from incomplete observations</caption>
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  {statistics.map((stat) => (
                    <th scope="col" key={stat}>
                      {labels[stat]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {provisional.map((metric) => (
                  <tr key={metric}>
                    <th scope="row">{historicalMetrics[metric].name}</th>
                    {statistics.map((stat) => (
                      <td key={stat}>
                        {formatHistoricalValue(
                          metric,
                          history.statistics[metric]?.provisional?.[stat],
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

const periodTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});
export function PeriodTime({ start, end }: { start: string; end: string }) {
  return (
    <>
      <time dateTime={start}>{periodTime.format(new Date(start))}</time> to{" "}
      <time dateTime={end}>{periodTime.format(new Date(end))}</time> UTC
    </>
  );
}

export function HistoryComparisonView({ comparison }: { comparison: HistoricalComparison }) {
  const [metric, setMetric] = useState<HistoricalMetric>("cpu_millicores");
  const baseline = comparison.baseline.statistics[metric];
  const current = comparison.current.statistics[metric];
  const changes = comparison.changes[metric];
  const partial = baseline?.status !== "available" || current?.status !== "available";

  return (
    <div className="mt-4">
      <label className="inline-grid gap-1 text-xs text-zinc-600">
        Comparison metric
        <select
          className="rounded border border-zinc-300 px-2 py-1 text-sm"
          value={metric}
          onChange={(event) => setMetric(event.target.value as HistoricalMetric)}
        >
          {historicalMetricKeys.map((key) => (
            <option value={key} key={key}>
              {historicalMetrics[key].name}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {(
          [
            ["Baseline period", comparison.baseline, baseline],
            ["Current period", comparison.current, current],
          ] as const
        ).map(([label, period, stats]) => (
          <section
            aria-label={label}
            key={label}
            className="rounded-xl border border-zinc-200 bg-white p-4"
          >
            <h3 className="text-sm font-semibold text-zinc-900">{label}</h3>
            <p className="mt-1 text-xs text-zinc-600">
              <PeriodTime start={period.start} end={period.end} />
            </p>
            <p className="my-2 text-xs font-medium capitalize text-zinc-700">
              {stats?.status ?? period.status} measurements
            </p>
            <Coverage stats={stats} />
            {(period.reason === "no_expected_workloads" ||
              period.reason === "operator_has_no_resource_zones") && (
              <p className="mt-2 text-sm text-zinc-600">No expected workloads in this period.</p>
            )}
          </section>
        ))}
      </div>
      {partial && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Coverage is incomplete or unavailable for this metric. Verified statistics describe only
          the complete observations in each period.
        </p>
      )}
      <p className="mt-3 text-sm text-zinc-600">
        Differences are current minus baseline. Percentage change requires a nonzero verified
        baseline.
      </p>
      <div
        className="table-shell mt-2"
        role="region"
        aria-label="Verified period differences table"
        tabIndex={0}
      >
        <table className="data-table compact-table">
          <caption className="sr-only">
            Verified period comparison for {historicalMetrics[metric].name}
          </caption>
          <thead>
            <tr>
              {[
                "Statistic",
                "Baseline",
                "Current",
                "Absolute difference",
                "Percentage difference",
              ].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {statistics.map((stat) => (
              <tr key={stat}>
                <th scope="row">{labels[stat]}</th>
                <td>{formatHistoricalValue(metric, baseline?.[stat])}</td>
                <td>{formatHistoricalValue(metric, current?.[stat])}</td>
                <td>{formatHistoricalValue(metric, changes?.[stat].absolute)}</td>
                <td>{historyPercent(changes?.[stat].percentage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(baseline?.provisional || current?.provisional) && (
        <details className="mt-4 rounded-lg border border-zinc-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-blue-800">
            View provisional period statistics
          </summary>
          <div
            className="table-shell mt-3"
            role="region"
            aria-label="Provisional period statistics table"
            tabIndex={0}
          >
            <table className="data-table compact-table">
              <caption className="sr-only">
                Statistics from incomplete observations in each period
              </caption>
              <thead>
                <tr>
                  <th scope="col">Statistic</th>
                  <th scope="col">Baseline</th>
                  <th scope="col">Current</th>
                </tr>
              </thead>
              <tbody>
                {statistics.map((stat) => (
                  <tr key={stat}>
                    <th scope="row">{labels[stat]}</th>
                    <td>{formatHistoricalValue(metric, baseline?.provisional?.[stat])}</td>
                    <td>{formatHistoricalValue(metric, current?.provisional?.[stat])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
