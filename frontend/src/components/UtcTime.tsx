/**
 * Every timestamp in the dashboard is shown in UTC, the same zone used by History
 * inputs and tables, so readings from different pages and partners can be compared
 * directly (docs/ui-principles.md §4.4).
 */
const full = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
const short = new Intl.DateTimeFormat("en", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

export const formatUtc = (value: string | number | Date) => `${full.format(new Date(value))} UTC`;

export function UtcTime({
  value,
  compact = false,
}: {
  value: string | number | Date;
  compact?: boolean;
}) {
  const date = new Date(value);
  return (
    // Keep the API's original timestamp (with its precision and offset) as machine-readable value.
    <time dateTime={typeof value === "string" ? value : date.toISOString()} title={formatUtc(date)}>
      {compact ? `${short.format(date)} UTC` : formatUtc(date)}
    </time>
  );
}
