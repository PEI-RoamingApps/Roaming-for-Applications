import { useEffect } from "react";
import { demoZones } from "../data/demoData";
import { parseProviderUsageSnapshot } from "../lib/providerUsageSnapshot";
import { ProviderUsageSnapshotPage } from "./ProviderUsageSnapshotPage";
import { ZoneDetailsPage } from "./ZoneDetailsPage";
import { ZonesPage } from "./ZonesPage";

const providerUsage = parseProviderUsageSnapshot(import.meta.env.VITE_PROVIDER_USAGE_SNAPSHOT);

export default function DemoZonesRoute({ zoneId }: { zoneId: string }) {
  const snapshot = zoneId === "provider-usage" ? providerUsage : null;
  const zone = demoZones.find((item) => item.id === zoneId);

  useEffect(() => {
    const title = snapshot
      ? "Provider usage snapshot"
      : zone
        ? `${zone.name} Availability Zone`
        : "Zones";
    document.title = `${title} · OpenOP`;
  }, [snapshot, zone]);

  if (snapshot) return <ProviderUsageSnapshotPage readings={snapshot} />;
  if (zone) return <ZoneDetailsPage zone={zone} />;
  if (!zoneId) return <ZonesPage zones={demoZones} hasProviderUsage={providerUsage !== null} />;

  return (
    <section className="empty-state" aria-labelledby="zone-not-found-title">
      <h1 id="zone-not-found-title" className="text-2xl font-semibold">
        Zone not found
      </h1>
      <p className="mt-2 max-w-md text-zinc-600">No demo Availability Zone matches “{zoneId}”.</p>
      <a href="#/zones" className="primary-button mt-6">
        Return to Availability Zones
      </a>
    </section>
  );
}
