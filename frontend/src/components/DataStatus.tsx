import type { MonitoringSnapshot } from "../hooks/useMonitoringEndpoint";
import type { UsageStatus } from "../types/monitoringApi";

/** The single data-state vocabulary shared by every page (docs/ui-principles.md §5.1). */
export type DataState = "loading" | "current" | "partial" | "stale" | "unavailable";

const presentation: Record<DataState, { label: string; icon: string; tone: string }> = {
  loading: { label: "Loading", icon: "…", tone: "data-status-neutral" },
  current: { label: "Up to date", icon: "●", tone: "data-status-ok" },
  partial: { label: "Partial data", icon: "◐", tone: "data-status-warning" },
  stale: { label: "Stale", icon: "◷", tone: "data-status-warning" },
  unavailable: { label: "Unavailable", icon: "○", tone: "data-status-neutral" },
};

export function dataState(
  snapshot: Pick<MonitoringSnapshot<unknown>, "data" | "loading" | "error" | "stale">,
  usageStatus?: UsageStatus | null,
): DataState {
  if (snapshot.data === null) return snapshot.loading && !snapshot.error ? "loading" : "unavailable";
  if (snapshot.error || snapshot.stale) return "stale";
  if (usageStatus === "unavailable") return "unavailable";
  if (usageStatus === "partial") return "partial";
  return "current";
}

const shortTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

/**
 * One status line: icon + text + colour, never colour alone (§6.1), followed by
 * the time of the last accepted response.
 */
export function DataStatus({
  snapshot,
  usageStatus,
  state: forced,
}: {
  snapshot: Pick<
    MonitoringSnapshot<unknown>,
    "data" | "loading" | "error" | "stale" | "refreshing" | "updatedAt"
  >;
  usageStatus?: UsageStatus | null;
  /** Overrides the derived state, e.g. when the data is withheld for a scope conflict. */
  state?: DataState;
}) {
  const state = forced ?? dataState(snapshot, usageStatus);
  const { label, icon, tone } = presentation[state];
  const updated = snapshot.updatedAt === null ? null : new Date(snapshot.updatedAt);
  return (
    <p className={`data-status ${tone}`} role="status">
      <span aria-hidden="true">{icon}</span> <span className="data-status-label">{label}</span>
      {snapshot.refreshing && <span> · Refreshing…</span>}
      {updated && (
        <span className="data-status-time">
          {" "}
          · Updated{" "}
          <time dateTime={updated.toISOString()} title={updated.toLocaleString()}>
            {shortTime.format(updated)}
          </time>
        </span>
      )}
    </p>
  );
}
