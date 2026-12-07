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
        className="flex flex-wrap items-start justify-between gap-4"
        aria-labelledby="zones-title"
      >
        <div>
          <h1
            id="zones-title"
            className="text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]"
          >
            Availability Zones
          </h1>
          {zones && (
            <p className="mt-2 text-sm text-zinc-600">
              Total local zones {zones.length.toLocaleString()}
            </p>
          )}
          <MonitoringStatus label="zone scope" endpoint={scope} />
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={scope.checking || scope.loading || scope.refreshing}
          onClick={scope.refresh}
        >
          Refresh zones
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
                  Lifecycle state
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
              <p className="mt-3 text-sm text-zinc-600" role="status">
                {visible?.length ?? 0} of {zones.length} zones
              </p>
              {visible?.length === 0 ? (
                <p className="empty-table">No Availability Zones match these filters.</p>
              ) : (
                <div className="zone-grid mt-3">
                  {visible?.map((zone) => (
                    <article
                      className="zone-card"
                      key={zone.id}
                      aria-labelledby={`zone-${zone.id}`}
                    >
                      <h3
                        id={`zone-${zone.id}`}
                        className="text-lg font-medium tracking-tight text-zinc-950"
                      >
                        {zone.name}
                      </h3>
                      <p className="mt-1 text-sm text-zinc-600">Lifecycle {zone.state}</p>
                      <p className="mt-1 break-all font-mono text-xs text-zinc-600">{zone.id}</p>
                      <div className="mt-4 border-t border-zinc-100 pt-4">
                        <h4 className="mb-1 text-xs font-medium text-zinc-600">
                          Associated domains
                        </h4>
                        <ZoneDomains domains={zone.domains} />
                      </div>
                      <a
                        href={`#/zones/${zone.id}`}
                        className="zone-details-link"
                        aria-label={`View details for ${zone.name}`}
                      >
                        View details <span aria-hidden="true">→</span>
                      </a>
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
