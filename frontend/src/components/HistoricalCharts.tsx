import { useId, useMemo, useState } from "react";
import {
  formatHistoricalValue,
  historicalMetricKeys,
  historicalMetrics,
  historyGrid,
  historyReading,
  historyTime,
  type HistoricalMetric,
} from "../lib/historicalMonitoring";
import type { HistoricalUsage } from "../types/monitoringApi";

const charts: { title: string; metrics: HistoricalMetric[] }[] = [
  { title: "CPU usage", metrics: ["cpu_millicores"] },
  { title: "Memory usage", metrics: ["memory_bytes"] },
  { title: "Temporary storage", metrics: ["ephemeral_storage_used_bytes"] },
  {
    title: "Network rates",
    metrics: ["network_rx_bytes_per_second", "network_tx_bytes_per_second"],
  },
];
const bounds = { width: 480, height: 184, left: 58, right: 464, top: 14, bottom: 151 };
const pageSize = 25;
const axisFormatter = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });
type Grid = ReturnType<typeof historyGrid>;

function segments(values: (number | null)[]) {
  const paths: { index: number; value: number }[][] = [];
  let current: (typeof paths)[number] | undefined;
  values.forEach((value, index) => {
    if (value === null) {
      current = undefined;
      return;
    }
    if (!current) {
      current = [];
      paths.push(current);
    }
    current.push({ index, value });
  });
  return paths;
}

function chartScale(maximum: number, metric: HistoricalMetric) {
  if (metric === "cpu_millicores") return { unit: "vCPU", divisor: 1000 };
  const suffix = metric.endsWith("_per_second") ? "/s" : "";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let exponent = 0;
  while (exponent < units.length - 1 && maximum >= 1024 ** (exponent + 1)) exponent++;
  return { unit: units[exponent] + suffix, divisor: 1024 ** exponent };
}

function upperBound(value: number) {
  if (value === 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const factor = [1, 2, 2.5, 5, 10].find((candidate) => value / magnitude <= candidate);
  const rounded = factor === undefined ? value : magnitude * factor;
  return Number.isFinite(rounded) && rounded > 0 ? rounded : value;
}

function axisLabel(value: number) {
  return value >= 1e5 || (value > 0 && value < 0.001)
    ? value.toExponential(1)
    : axisFormatter.format(value);
}

function HistoryChart({
  title,
  metrics,
  grid,
}: {
  title: string;
  metrics: HistoricalMetric[];
  grid: Grid;
}) {
  const lines = useMemo(
    () =>
      metrics.map((metric) => ({
        ...historicalMetrics[metric],
        key: metric,
        metric,
        values: grid.map((row) => historyReading(row.sample, metric)),
      })),
    [metrics, grid],
  );
  return <ResourceHistoryChart title={title} grid={grid} lines={lines} hasTable />;
}

export function ResourceHistoryChart({
  title,
  grid,
  lines,
  hasTable = false,
}: {
  title: string;
  grid: { time: number }[];
  lines: {
    key: string;
    metric: HistoricalMetric;
    name: string;
    color: string;
    values: { verified: number | null; provisional: number | null; quality: string }[];
  }[];
  hasTable?: boolean;
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const { series, maximum, hasValues } = useMemo(() => {
    let peak = 0;
    const series = lines.flatMap(({ key, metric, color, values }) =>
      (["verified", "provisional"] as const).map((quality) => {
        const paths = segments(
          values.map((row) => {
            const value = row[quality];
            if (value !== null) peak = Math.max(peak, value);
            return value;
          }),
        );
        return { key, metric, color, quality, paths };
      }),
    );
    return {
      series,
      maximum: upperBound(peak),
      hasValues: series.some((item) => item.paths.length > 0),
    };
  }, [lines]);
  const { width, height, left, right, top, bottom } = bounds;
  const scale = chartScale(maximum, lines[0].metric);
  const x = (index: number) =>
    grid.length === 1 ? (left + right) / 2 : left + (index / (grid.length - 1)) * (right - left);
  const y = (value: number) => bottom - (value / maximum) * (bottom - top);
  const active = hover !== null ? grid[hover] : undefined;
  const ticks = Array.from(new Set([0, (grid.length - 1) >> 1, grid.length - 1]));
  const tickFormat = new Intl.DateTimeFormat(
    "en",
    grid.at(-1)!.time - grid[0].time >= 86_400_000
      ? {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone: "UTC",
        }
      : {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hourCycle: "h23",
          timeZone: "UTC",
        },
  );

  return (
    <figure
      className={hasValues ? "history-chart" : "history-chart history-chart-empty"}
      aria-labelledby={id}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={id} className="text-sm font-semibold text-zinc-900">
          {title}
        </h3>
        <span className="text-xs text-zinc-600">{scale.unit}</span>
      </div>
      {lines.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-600">
          {lines.map(({ key, color, name }) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                aria-hidden="true"
                style={{ backgroundColor: color }}
              />
              {name}
            </span>
          ))}
        </div>
      )}
      {hasValues ? (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} chart`}>
          <svg
            className="mt-3 h-auto w-full min-w-[300px]"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${title} in ${scale.unit} over time. Solid lines show verified values; dashed lines and hollow points show provisional values. Gaps indicate missing observations.${hasTable ? " Data table below." : ""}`}
            onPointerMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              if (!rect.width) return;
              const horizontal =
                (((event.clientX - rect.left) / rect.width) * width - left) / (right - left);
              setHover(
                Math.max(0, Math.min(grid.length - 1, Math.round(horizontal * (grid.length - 1)))),
              );
            }}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(0)}
            onBlur={() => setHover(null)}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                setHover((value) =>
                  Math.max(
                    0,
                    Math.min(grid.length - 1, (value ?? 0) + (event.key === "ArrowRight" ? 1 : -1)),
                  ),
                );
              }
            }}
            tabIndex={0}
          >
            {[1, 0.75, 0.5, 0.25, 0].map((ratio) => (
              <g key={ratio}>
                <line
                  x1={left}
                  x2={right}
                  y1={y(maximum * ratio)}
                  y2={y(maximum * ratio)}
                  stroke="#e4e4e7"
                />
                <text
                  x={left - 7}
                  y={y(maximum * ratio) + 4}
                  textAnchor="end"
                  fontSize="14"
                  fill="#52525b"
                >
                  {axisLabel((maximum * ratio) / scale.divisor)}
                </text>
              </g>
            ))}
            {ticks.map((index) => (
              <text
                key={index}
                x={x(index)}
                y={bottom + 20}
                textAnchor={
                  grid.length === 1 || (index !== 0 && index !== grid.length - 1)
                    ? "middle"
                    : index === 0
                      ? "start"
                      : "end"
                }
                fontSize="14"
                fill="#52525b"
              >
                {tickFormat.format(grid[index].time)}
              </text>
            ))}
            {series.map(({ key, metric, color, quality, paths }) => (
              <g
                key={`${key}-${quality}`}
                data-metric={metric}
                data-quality={quality}
                stroke={color}
                strokeWidth="2"
                strokeDasharray={quality === "provisional" ? "5 4" : undefined}
              >
                {paths.map((path) =>
                  path.length === 1 ? (
                    <circle
                      cx={x(path[0].index)}
                      cy={y(path[0].value)}
                      key={path[0].index}
                      r="2.8"
                      fill={quality === "provisional" ? "white" : color}
                    />
                  ) : (
                    <polyline
                      key={path[0].index}
                      fill="none"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={path.map((point) => `${x(point.index)},${y(point.value)}`).join(" ")}
                    />
                  ),
                )}
              </g>
            ))}
            {active && hover !== null && (
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={top}
                y2={bottom}
                stroke="#71717a"
                strokeDasharray="3 4"
              />
            )}
          </svg>
        </div>
      ) : (
        <p className="mt-2 text-sm text-zinc-600">No measured observations in this range.</p>
      )}
      <figcaption className="mt-2 min-h-5 text-xs text-zinc-600">
        {active ? (
          <span>
            <time dateTime={new Date(active.time).toISOString()}>
              {historyTime(active.time)} UTC
            </time>
            {lines.map(({ key, metric, name, values }) => {
              const reading = values[hover!];
              return (
                <span key={key}>
                  {" "}
                  · {lines.length > 1 && `${name} `}
                  {reading.verified === null
                    ? reading.provisional === null
                      ? reading.quality
                      : `${formatHistoricalValue(metric, reading.provisional)} (Provisional — ${reading.quality})`
                    : formatHistoricalValue(metric, reading.verified)}
                </span>
              );
            })}
          </span>
        ) : hasValues ? (
          "Solid / filled: verified · Dashed / hollow: provisional · Use arrow keys to inspect points"
        ) : null}
      </figcaption>
    </figure>
  );
}

function HistoryDataTable({ grid }: { grid: Grid }) {
  const [metric, setMetric] = useState<HistoricalMetric>("cpu_millicores");
  const [page, setPage] = useState(0);
  const pages = Math.ceil(grid.length / pageSize);
  const current = Math.min(page, pages - 1);
  return (
    <details className="section-disclosure mt-4">
      <summary className="cursor-pointer text-sm font-medium text-blue-800">
        View underlying history data
      </summary>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-xs text-zinc-600">
          Table metric
          <select
            className="rounded border border-zinc-300 px-2 py-1 text-sm"
            value={metric}
            onChange={(event) => setMetric(event.target.value as HistoricalMetric)}
          >
            {historicalMetricKeys.map((key) => (
              <option key={key} value={key}>
                {historicalMetrics[key].name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            className="text-button disabled:opacity-40"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            Previous points
          </button>
          <span role="status">
            {current + 1} of {pages}
          </span>
          <button
            type="button"
            className="text-button disabled:opacity-40"
            disabled={current + 1 === pages}
            onClick={() => setPage(current + 1)}
          >
            Next points
          </button>
        </div>
      </div>
      <div
        className="table-shell mt-3"
        role="region"
        aria-label="Historical observations table"
        tabIndex={0}
      >
        <table className="data-table observation-table">
          <caption className="sr-only">
            {historicalMetrics[metric].name} observations and coverage in UTC
          </caption>
          <thead>
            <tr>
              {[
                "Evaluation time (UTC)",
                "Quality",
                "Verified value",
                "Provisional value",
                "Workload coverage",
                "Source sample (UTC)",
              ].map((heading) => (
                <th key={heading} scope="col">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.slice(current * pageSize, (current + 1) * pageSize).map(({ time, sample }) => {
              const reading = historyReading(sample, metric);
              const iso = sample?.timestamp ?? new Date(time).toISOString();
              const coverage = reading.coverage;
              return (
                <tr key={time}>
                  <th scope="row">
                    <time dateTime={iso}>{historyTime(time)}</time>
                  </th>
                  <td>{reading.quality}</td>
                  <td className="numeric-cell">
                    {formatHistoricalValue(metric, reading.verified)}
                  </td>
                  <td className="numeric-cell">
                    {formatHistoricalValue(metric, reading.provisional)}
                  </td>
                  <td>
                    {coverage
                      ? `${coverage.complete_workloads}/${coverage.expected_workloads} complete · ${coverage.measured_workloads} measured`
                      : "Unavailable"}
                  </td>
                  <td>
                    {reading.sampleAt ? (
                      <time dateTime={reading.sampleAt}>{historyTime(reading.sampleAt)}</time>
                    ) : (
                      "Unavailable"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function HistoricalCharts({ history }: { history: HistoricalUsage }) {
  const grid = useMemo(() => historyGrid(history), [history]);
  if (!grid.length) return null;
  return (
    <>
      <div className="history-chart-grid mt-4">
        {charts.map((chart) => (
          <HistoryChart key={chart.title} {...chart} grid={grid} />
        ))}
      </div>
      <HistoryDataTable grid={grid} />
    </>
  );
}
