import type { MonitoringZone } from "../types/monitoringApi";

export function ZoneDomains({ domains }: { domains: MonitoringZone["domains"] }) {
  if (domains === undefined)
    return <p className="text-sm text-zinc-600">Domain information unavailable.</p>;
  if (!domains.length) return <p className="text-sm text-zinc-600">No associated domains.</p>;
  return (
    <ul className="space-y-1">
      {domains.map((domain) => (
        <li key={domain.id} className="break-words text-sm">
          <span className="font-medium">{domain.name}</span>{" "}
          <span className="text-zinc-600">
            · {domain.kind} · {domain.state}
          </span>
        </li>
      ))}
    </ul>
  );
}
