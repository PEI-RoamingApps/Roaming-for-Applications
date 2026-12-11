import { useState } from "react";
import {
  compareVerifiedUsage,
  inventoryMetricKeys,
  inventoryMetrics,
  summarizeApplicationInventory,
  type InventoryMetric,
} from "../lib/applicationInventory";
import { formatBytes, formatCpu } from "../lib/liveMonitoring";

type Summary = ReturnType<typeof summarizeApplicationInventory>;
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 });

export function MonitoredApplications({ inventory }: { inventory: Summary | null }) {
  const [sort, setSort] = useState<InventoryMetric>("cpu_millicores");
  const [query, setQuery] = useState("");
  const groups =
    inventory &&
    [...inventory.groups].sort(
      (a, b) =>
        compareVerifiedUsage(a.metrics[sort].total, b.metrics[sort].total) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
  const visible = groups && groups.filter((group) =>
    `${group.name} ${group.providerId} ${group.id}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <section className="mt-8" aria-labelledby="application-inventory-title">
      <h2 id="application-inventory-title" className="section-title">
        Application resource usage
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Workloads are grouped by verified application registration or service specification. Each
        metric requires complete workload coverage. Shares use the verified local operator total.
      </p>
      {inventory && inventory.ungrouped > 0 && (
        <p className="mt-2 text-sm text-zinc-600">
          {inventory.ungrouped} monitored{" "}
          {inventory.ungrouped === 1 ? "instance has" : "instances have"} no consistent group
          identity.
        </p>
      )}
      {!groups ? (
        <p className="mt-4 text-sm text-zinc-600">Application inventory unavailable.</p>
      ) : groups.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600">
          No identified application or service specification groups.
        </p>
      ) : (
        <>
          <div className="overview-application-controls mt-4">
            <label>
              Search groups
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, provider, or ID"
              />
            </label>
            <label>
              Rank groups by
              <select
                value={sort}
                onChange={(event) => {
                  const metric = inventoryMetricKeys.find((key) => key === event.target.value);
                  if (metric) setSort(metric);
                }}
              >
                {inventoryMetricKeys.map((key) => (
                  <option key={key} value={key}>
                    {inventoryMetrics[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {visible?.length === 0 && (
            <p className="mt-3 text-sm text-zinc-600" role="status">No groups match this search.</p>
          )}
          <div
            className="table-shell"
            tabIndex={0}
            role="region"
            aria-label="Application resource usage table"
          >
            <table className="data-table numeric-columns">
              <thead>
                <tr>
                  <th scope="col">Group</th>
                  <th scope="col">Service instances</th>
                  {inventoryMetricKeys.map((key) => (
                    <th scope="col" key={key}>
                      {inventoryMetrics[key]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible?.map((group) => (
                  <tr key={JSON.stringify([group.id, group.providerId])}>
                    <th scope="row">
                      <div>{group.name || "Name unavailable"}</div>
                      <div className="text-xs text-zinc-600">
                        {group.kind === "application"
                          ? "Application registration"
                          : "Service specification"}
                        {group.version && ` · ${group.version}`}
                      </div>
                      <details className="mt-1 text-xs text-zinc-600">
                        <summary>
                          {group.kind === "application" ? "Registration ID" : "Specification ID"}
                        </summary>
                        <span className="break-all font-normal">{group.id}</span>
                        <div>Provider {group.providerId || "unavailable"}</div>
                      </details>
                    </th>
                    <td>{group.serviceInstanceCount}</td>
                    {inventoryMetricKeys.map((key) => {
                      const { total, share, measured, complete } = group.metrics[key];
                      return (
                        <td key={key}>
                          <div className="font-medium">
                            {key === "cpu_millicores" ? formatCpu(total) : formatBytes(total)}
                          </div>
                          <div className="text-xs text-zinc-600">
                            {complete}/{group.workloadCount} workloads complete · {measured}{" "}
                            measured
                          </div>
                          {share !== null && (
                            <div className="text-xs text-zinc-600">
                              {percent.format(share)} of local usage
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
