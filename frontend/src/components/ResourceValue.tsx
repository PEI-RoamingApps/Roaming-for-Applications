import type { ResourceReading } from "../lib/applicationInventory";

/**
 * <dd> elements for an aggregate reading: the verified value, a lower bound marked as
 * partial data, or unavailable. Coverage is only mentioned when it is incomplete
 * (docs/ui-principles.md §5.2).
 */
export function ResourceValue({
  reading,
  format,
}: {
  reading: ResourceReading;
  format: (value: number | null) => string;
}) {
  if (reading.kind === "unavailable")
    return (
      <>
        <dd className="metric-value metric-unavailable">Unavailable</dd>
        <dd className="metric-note">
          {reading.expected
            ? `No measurements for ${reading.expected.toLocaleString()} ${
                reading.expected === 1 ? "workload" : "workloads"
              }`
            : "No workloads reported"}
        </dd>
      </>
    );
  if (reading.kind === "partial")
    return (
      <>
        <dd className="metric-value">
          <span className="sr-only">At least </span>
          <span aria-hidden="true">≥ </span>
          {format(reading.value)}
        </dd>
        <dd className="metric-note">
          <span className="data-status data-status-warning">
            <span aria-hidden="true">◐</span> Partial data
          </span>{" "}
          · based on {reading.measured} of {reading.expected} workloads
        </dd>
      </>
    );
  return <dd className="metric-value">{format(reading.value)}</dd>;
}
