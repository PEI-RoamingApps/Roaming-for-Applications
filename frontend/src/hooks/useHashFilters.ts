import { useEffect, useState } from "react";
import { NO_FILTERS, type MonitoringFilters } from "../lib/developerMonitoring";

const keys = Object.keys(NO_FILTERS) as (keyof MonitoringFilters)[];

function read(): MonitoringFilters {
  const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  const filters = { ...NO_FILTERS };
  for (const key of keys) filters[key] = params.get(key) ?? "";
  return filters;
}

/** Filters live in the address, so they survive a reload and can be shared (§8). */
export function useHashFilters() {
  const [filters, setFilters] = useState(read);
  useEffect(() => {
    const onChange = () => setFilters(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const query = new URLSearchParams(
    keys.filter((key) => filters[key]).map((key) => [key, filters[key]]),
  ).toString();

  function update(next: MonitoringFilters) {
    const params = new URLSearchParams(
      keys.filter((key) => next[key]).map((key) => [key, next[key]]),
    ).toString();
    const path = window.location.hash.split("?")[0] || "#/applications";
    window.history.replaceState(null, "", `${path}${params ? `?${params}` : ""}`);
    setFilters(next);
  }

  return { filters, update, active: query !== "", search: query ? `?${query}` : "" };
}
