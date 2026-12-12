export type StatusTone = "ok" | "warning" | "error" | "neutral";

const icons: Record<StatusTone, string> = { ok: "●", warning: "▲", error: "✕", neutral: "○" };

/** Icon + text + colour, never colour alone (docs/ui-principles.md §6.1). */
export function StatusLabel({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span className={`status-label data-status-${tone}`}>
      <span aria-hidden="true">{icons[tone]}</span> {label}
    </span>
  );
}
