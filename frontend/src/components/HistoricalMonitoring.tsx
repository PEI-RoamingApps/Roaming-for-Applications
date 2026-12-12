import { useId, useState, type FormEvent } from "react";
import { useMonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import {
  customHistory,
  customPeriods,
  evaluationPoints,
  historyPresets,
  historyQueryKey,
  presetHistory,
  previousPeriod,
  utcInput,
  type HistoryPeriods,
  type HistoryPreset,
  type HistoryQuery,
  type HistoryRange,
  type HistoryTarget,
} from "../lib/historyQuery";
import { loadHistory } from "../lib/historicalMonitoring";
import { HistoricalCharts } from "./HistoricalCharts";
import { HistoryComparisonView, HistoryStatistics, PeriodTime } from "./HistoricalStatistics";
import { MonitoringStatus } from "./MonitoringStatus";

const presets = Object.keys(historyPresets) as HistoryPreset[];
type RangeSelection = { preset: HistoryPreset | null; range: HistoryRange };

function querySummary(query: HistoryQuery) {
  const step = query.kind === "usage" ? query.range.step_seconds : query.periods.step_seconds;
  const start = query.kind === "usage" ? query.range.start : query.periods.current_start;
  const end = query.kind === "usage" ? query.range.end : query.periods.current_end;
  const points =
    evaluationPoints(Date.parse(end) - Date.parse(start), step) * (query.kind === "usage" ? 1 : 2);
  return `${step.toLocaleString()}-second resolution · ${points.toLocaleString()} evaluation points${query.kind === "comparison" ? " across both periods" : ""}`;
}

function DateField({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs text-zinc-600">
      {label}
      <input
        required
        type="datetime-local"
        step="1"
        name={name}
        defaultValue={utcInput(value)}
        className="min-w-0 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
      />
    </label>
  );
}

export function HistoricalMonitoring({
  target,
  unavailableMessage,
  historyHref,
  full = false,
  overview = false,
}: {
  target: HistoryTarget | null;
  unavailableMessage?: string;
  historyHref?: string;
  full?: boolean;
  overview?: boolean;
}) {
  const id = useId();
  const [selection, setSelection] = useState<RangeSelection | null>(() =>
    full ? { preset: "1h", range: presetHistory("1h") } : null,
  );
  const [mode, setMode] = useState<HistoryQuery["kind"]>("usage");
  const [comparison, setComparison] = useState<HistoryPeriods | null>(null);
  const [editing, setEditing] = useState(false);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const range = selection?.range;
  const periods = comparison ?? (range && mode === "comparison" ? previousPeriod(range) : null);
  const query: HistoryQuery | null =
    mode === "comparison"
      ? periods && { kind: "comparison", periods }
      : range
        ? { kind: "usage", range }
        : null;
  const key = target && query ? historyQueryKey(target, query) : null;
  const endpoint = useMonitoringEndpoint(
    key,
    (signal) => loadHistory(target!, query!, signal),
    "on-demand",
  );
  const result = endpoint.data;

  function selectPreset(preset: HistoryPreset) {
    setSelection({ preset, range: presetHistory(preset) });
    setComparison(null);
    setEditing(false);
    setValidationMessage(null);
  }

  function selectMode(next: HistoryQuery["kind"]) {
    setMode(next);
    setEditing(false);
    setValidationMessage(null);
  }

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "");
    try {
      if (mode === "usage") {
        setSelection({ preset: null, range: customHistory(field("start"), field("end")) });
        setComparison(null);
      } else {
        setComparison(
          customPeriods(
            field("baseline_start"),
            field("baseline_end"),
            field("current_start"),
            field("current_end"),
          ),
        );
      }
      setEditing(false);
      setValidationMessage(null);
    } catch (error) {
      setValidationMessage(error instanceof Error ? error.message : "Check the selected periods.");
    }
  }

  return (
    <section className="mt-8 pb-4" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={id} className="section-title">
          Resource history
        </h2>
        {historyHref && (
          <a className="text-button" href={historyHref}>
            Open History <span aria-hidden="true">→</span>
          </a>
        )}
      </div>

      {full && (
        <fieldset className="mt-3">
          <legend className="sr-only">History view</legend>
          <div className="range-control flex-wrap">
            <button
              type="button"
              className={mode === "usage" ? "range-active" : ""}
              aria-pressed={mode === "usage"}
              onClick={() => selectMode("usage")}
            >
              Usage
            </button>
            <button
              type="button"
              className={mode === "comparison" ? "range-active" : ""}
              aria-pressed={mode === "comparison"}
              onClick={() => selectMode("comparison")}
            >
              Compare periods
            </button>
          </div>
        </fieldset>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <fieldset>
            <legend className="sr-only">Time range</legend>
            <div className="range-control flex-wrap">
              {presets.map((preset) => {
                const selected =
                  selection?.preset === preset && !(mode === "comparison" && comparison);
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-label={historyPresets[preset].label}
                    className={selected ? "range-active" : ""}
                    aria-pressed={selected}
                    onClick={() => selectPreset(preset)}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {full && (
            <button
              type="button"
              className="text-button"
              aria-expanded={editing}
              onClick={() => {
                setEditing((value) => !value);
                setValidationMessage(null);
              }}
            >
              {mode === "comparison" ? "Custom periods" : "Custom range"}
            </button>
          )}
        </div>
        {key && (
          <button
            type="button"
            className="secondary-button"
            aria-label="Refresh history"
            onClick={endpoint.refresh}
            disabled={endpoint.loading || endpoint.refreshing || endpoint.checking}
          >
            Refresh
          </button>
        )}
      </div>

      {editing && range && (
        <form className="mt-4 border-y border-zinc-200 py-4" onSubmit={applyDates}>
          <div className="grid gap-3 sm:grid-cols-2">
            {mode === "usage" ? (
              <>
                <DateField label="Start (UTC)" name="start" value={range.start} />
                <DateField label="End (UTC)" name="end" value={range.end} />
              </>
            ) : (
              periods && (
                <>
                  <DateField
                    label="Baseline start (UTC)"
                    name="baseline_start"
                    value={periods.baseline_start}
                  />
                  <DateField
                    label="Baseline end (UTC)"
                    name="baseline_end"
                    value={periods.baseline_end}
                  />
                  <DateField
                    label="Current start (UTC)"
                    name="current_start"
                    value={periods.current_start}
                  />
                  <DateField
                    label="Current end (UTC)"
                    name="current_end"
                    value={periods.current_end}
                  />
                </>
              )
            )}
          </div>
          {validationMessage && (
            <p role="alert" className="mt-3 text-sm text-amber-900">
              {validationMessage}
            </p>
          )}
          <button type="submit" className="primary-button mt-3">
            Apply {mode === "comparison" ? "periods" : "range"}
          </button>
        </form>
      )}

      {query && (
        <div className="mt-3 text-xs text-zinc-600">
          {query.kind === "usage" && (
            <p>
              <PeriodTime start={query.range.start} end={query.range.end} />
            </p>
          )}
          <p>{querySummary(query)}</p>
          {query.kind === "comparison" && !comparison && (
            <p>Baseline is the preceding equal-duration period.</p>
          )}
        </div>
      )}
      {!target && (
        <p className="empty-table mt-3" role="status">
          {unavailableMessage ?? "Waiting for the local monitoring scope."}
        </p>
      )}
      {target && !query && (
        <p className="empty-table mt-3">Select a time range to load resource history.</p>
      )}
      {key && (
        <MonitoringStatus
          label={mode === "comparison" ? "period comparison" : "historical usage"}
          endpoint={endpoint}
        />
      )}
      {result?.kind === "usage" && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-700">
            <span className="font-medium capitalize">
              {result.data.status}
            </span>
            {result.data.reason === "no_expected_workloads" ||
            result.data.reason === "operator_has_no_resource_zones" ? (
              <span>No expected workloads in this period.</span>
            ) : result.data.status === "unavailable" ? (
              <span>No historical measurements available in this period.</span>
            ) : (
              result.data.status === "partial" && (
                <span>Some measurements are missing or have incomplete coverage.</span>
              )
            )}
          </div>
          {result.data.samples.length > 0 && (
            <p className="mt-2 text-xs text-zinc-600">
              Solid lines show verified measurements. Dashed lines show provisional measurements with incomplete coverage. Gaps indicate missing measurements.
            </p>
          )}
          <HistoricalCharts history={result.data} />
          {overview ? (
            <details className="section-disclosure mt-3">
              <summary>View history statistics and coverage</summary>
              <HistoryStatistics history={result.data} />
            </details>
          ) : (
            <HistoryStatistics history={result.data} />
          )}
        </>
      )}
      {result?.kind === "comparison" && <HistoryComparisonView comparison={result.data} />}
    </section>
  );
}
