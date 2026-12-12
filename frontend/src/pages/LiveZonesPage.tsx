import { useState } from "react";
import { MonitoringStatus } from "../components/MonitoringStatus";
import { ZoneDomains } from "../components/ZoneDomains";
import type { MonitoringEndpoint } from "../hooks/useMonitoringEndpoint";
import type { MonitoringScope } from "../types/monitoringApi";

export function LiveZonesPage({ scope }: { scope: MonitoringEndpoint<MonitoringScope> }) {
  const [search, setSearch] = useState("");
  const [lifecycle, setLifecycle] = useState("");
  const zones = scope.data?.zones;
  const states = [...new Set(zones?.map((zone) => zone.state))].sort();
  const term = search.trim().toLowerCase();
  const visible = zones
    ?.filter(
      (zone) =>
        (lifecycle === "" || zone.state === lifecycle) &&
        (zone.name.toLowerCase().includes(term) || zone.id.toLowerCase().includes(term)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <header
        className="page-header"
        aria-labelledby="zones-title"
      >
        <div>
          <h1
            id="zones-title"
            className="page-title"
          >
            Availability Zones
          </h1>
          {zones && (
            <p className="mt-2 text-sm text-zinc-600">
              {zones.length.toLocaleString()} {zones.length === 1 ? "zone" : "zones"}
            </p>
          )}
          <MonitoringStatus label="zone scope" endpoint={scope} />
        </div>
        <button
          type="button"
          className="secondary-button"
          aria-label="Refresh zones"
          disabled={scope.checking || scope.loading || scope.refreshing}
          onClick={scope.refresh}
        >
          Refresh
        </button>
      </header>

      {zones && (
        <section className="mt-8 pb-10" aria-labelledby="local-zones-heading">
          <h2 id="local-zones-heading" className="section-title">
            Local Availability Zones
          </h2>
          {zones.length === 0 ? (
            <p className="empty-table mt-3">No local Availability Zones were reported.</p>
          ) : (
            <>
              <div className="zone-filters mt-3">
                <label>
                  Search zones
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name or UUID"
                  />
                </label>
                <label>
                  Status
                  <select value={lifecycle} onChange={(event) => setLifecycle(event.target.value)}>
                    <option value="">All states</option>
                    {lifecycle && !states.includes(lifecycle) && (
                      <option value={lifecycle}>{lifecycle}</option>
                    )}
                    {states.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setSearch("");
                    setLifecycle("");
                  }}
                >
                  Reset filters
                </button>
              </div>
              {(search || lifecycle) && (
                <p className="mt-3 text-sm text-zinc-600" role="status">
                  {visible?.length ?? 0} of {zones.length} zones
                </p>
              )}
              {visible?.length === 0 ? (
                <p className="empty-table">No Availability Zones match these filters.</p>
              ) : (
                <div className="zone-grid live-zone-list mt-3">
                  {visible?.map((zone) => (
                    <article
                      className="zone-card live-zone-row"
                      key={zone.id}
                      aria-labelledby={`zone-${zone.id}`}
                    >
                      <div>
                        <h3 id={`zone-${zone.id}`}>
                          <a
                            href={`#/zones/${zone.id}`}
                            className="zone-name-link"
                            aria-label={`View details for ${zone.name}`}
                          >
                            {zone.name}
                          </a>
                        </h3>
                        <details className="identifier-disclosure">
                          <summary>Zone ID</summary>
                          <code>{zone.id}</code>
                        </details>
                      </div>
                      <p className="text-sm text-zinc-600">
                        Status <span className="font-medium capitalize text-zinc-900">{zone.state}</span>
                      </p>
                      <div>
                        <h4 className="mb-1 text-xs font-medium text-zinc-600">Associated domains</h4>
                        <ZoneDomains domains={zone.domains} />
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
