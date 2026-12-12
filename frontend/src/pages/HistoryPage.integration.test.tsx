// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { MONITORING_TIMEOUT_MS } from "../hooks/useMonitoringEndpoint";
import { advance, click, deferred, mount } from "../test/mount";
import {
  comparisonResponse,
  emptyHistory,
  operatorHistory,
  usageResponse,
} from "../test/historyFixtures";
import { localZone, operator, usage } from "../test/monitoringFixtures";
import { secondZone, zoneScope, zoneUsage, nodeUsage } from "../test/zoneMonitoringFixtures";
import type { HistoryRange, HistoryPeriods, HistoryTarget } from "../lib/historyQuery";

const epoch = Date.parse("2026-12-07T18:35:12Z");
const base = "/api/oeg/platform/v1/monitoring";
const scopePath = `${base}/zones`;
const sessionPath = "/api/auth/me";
const operatorUsage = `${base}/operator/resource-usage`;
const zoneResource = (id: string) => `${scopePath}/${id}/resource-usage`;
const zoneTarget = (id: string): HistoryTarget => ({ dimension: "zone", id });

function range(url: URL): HistoryRange {
  const { searchParams } = url;
  return {
    start: searchParams.get("start")!,
    end: searchParams.get("end")!,
    step_seconds: Number(searchParams.get("step_seconds")),
  };
}

function periods(url: URL): HistoryPeriods {
  const { searchParams } = url;
  return {
    baseline_start: searchParams.get("baseline_start")!,
    baseline_end: searchParams.get("baseline_end")!,
    current_start: searchParams.get("current_start")!,
    current_end: searchParams.get("current_end")!,
    step_seconds: Number(searchParams.get("step_seconds")),
  };
}

function prepare(fragment = "history") {
  vi.setSystemTime(epoch);
  window.history.replaceState(null, "", `/#/${fragment}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const queued = new Map<string, Array<(url: URL) => Response | Promise<Response>>>();
  const fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname;
    const next = queued.get(path)?.shift();
    if (next) return next(url);
    if (path === sessionPath) return Response.json(operator);
    if (path === scopePath) return Response.json(zoneScope);
    if (path === operatorUsage) return Response.json(usage);
    const zone = [localZone, secondZone].find((id) => path.startsWith(`${scopePath}/${id}/`));
    if (path.endsWith("/node-resource-usage") && zone) return Response.json(nodeUsage(zone));
    if (zone && path === zoneResource(zone)) return Response.json(zoneUsage(zone));
    const target = zone ? zoneTarget(zone) : operatorHistory;
    if (path.endsWith("/history/comparison"))
      return Response.json(comparisonResponse(periods(url), target));
    if (path.endsWith("/history")) return Response.json(usageResponse(range(url), target));
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", fetchMock);
  const ui = mount();
  return {
    ...ui,
    queue: (path: string, ...replies: Array<(url: URL) => Response | Promise<Response>>) =>
      queued.set(path, replies),
    calls: (path: string) =>
      fetchMock.mock.calls.filter(
        ([url]) => new URL(String(url), window.location.origin).pathname === path,
      ),
    historicalCalls: () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/history")),
    start: () =>
      ui.render(
        <SessionGuard>
          <App />
        </SessionGuard>,
      ),
  };
}

function requestUrl(call: Parameters<typeof fetch>) {
  return new URL(String(call[0]), window.location.origin);
}

async function changeSelect(root: HTMLElement, label: string, value: string) {
  const select = [...root.querySelectorAll("label")]
    .find((item) => item.firstChild?.textContent?.trim() === label)
    ?.querySelector("select");
  if (!select) throw new Error(`Missing select: ${label}`);
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    window.dispatchEvent(new Event("hashchange"));
  });
}

async function submitDates(root: HTMLElement, values: Record<string, string>) {
  const form = root.querySelector("form")!;
  await act(async () => {
    for (const [name, value] of Object.entries(values)) {
      form.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value = value;
    }
    form.requestSubmit();
  });
}

it("loads embedded operator history on demand and renders disconnected chart segments and accessible data", async () => {
  const ui = prepare("overview");
  await ui.start();
  expect(ui.historicalCalls()).toHaveLength(0);
  await click(ui.element, "15 minutes");
  const url = requestUrl(ui.calls(`${operatorUsage}/history`)[0]);
  expect(range(url)).toEqual({
    start: "2026-12-07T18:20:12.000Z",
    end: "2026-12-07T18:35:12.000Z",
    step_seconds: 30,
  });
  expect(ui.element.textContent).toContain("30-second resolution · 31 evaluation points");
  const chart = ui.element.querySelector<SVGSVGElement>('svg[aria-label^="CPU usage in vCPU"]')!;
  expect(chart).toBeTruthy();
  expect(
    chart.querySelector('[data-quality="provisional"] circle'),
  ).toBeTruthy();
  expect(
    chart.querySelector('[data-quality="provisional"]')?.getAttribute("stroke-dasharray"),
  ).toBe("5 4");
  expect(chart.querySelectorAll('[data-metric="cpu_millicores"] polyline')).toHaveLength(2);
  expect(
    [...chart.querySelectorAll("polyline")].map(
      (line) => line.getAttribute("points")?.split(" ").length,
    ),
  ).toEqual([2, 2]);

  vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 480, 184));
  await act(async () =>
    chart.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 98 })),
  );
  expect(chart.closest("figure")?.querySelector("figcaption")?.textContent).toContain(
    "Incomplete coverage",
  );

  const tableRegion = ui.element.querySelector('[aria-label="Historical observations table"]')!;
  await act(async () =>
    (tableRegion.closest("details")!.querySelector("summary") as HTMLElement).click(),
  );
  expect(tableRegion.getAttribute("tabindex")).toBe("0");
  expect(tableRegion.querySelector('th[scope="col"]')?.textContent).toBe("Evaluation time (UTC)");
  const data = [...tableRegion.querySelectorAll("tbody tr")];
  expect(data[0].textContent).toContain("No expected workloads");
  expect(data[1].textContent).toContain("Verified0 vCPU");
  expect(data[3].textContent).toContain("Incomplete coverageUnavailable1.2 vCPU");
  expect(data[4].textContent).toContain("Missing observation");
  const statistics = ui.element.querySelector(
    '[aria-label="Verified historical statistics table"]',
  );
  expect(statistics?.textContent).toContain("0.0045 vCPU");
  expect(statistics?.textContent).not.toContain("1.2 vCPU");
  expect(
    ui.element.querySelector('[aria-label="Provisional historical statistics table"]')?.textContent,
  ).toContain("1.2 vCPU");
});

it("queries embedded zone history without fetching a second scope", async () => {
  const ui = prepare(`zones/${localZone}`);
  await ui.start();
  expect(ui.historicalCalls()).toHaveLength(0);
  await click(ui.element, "24 hours");
  const url = requestUrl(ui.calls(`${zoneResource(localZone)}/history`)[0]);
  expect(range(url).step_seconds).toBe(120);
  expect(ui.calls(scopePath)).toHaveLength(1);
  expect(ui.element.querySelector('a[href^="#/history/"]')?.getAttribute("href")).toBe(
    `#/history/${localZone}`,
  );
  expect(ui.element.textContent).toContain("Verified statistics and coverage");
});

it("does not refetch fixed history on polling or visibility and manually refreshes the same range", async () => {
  const ui = prepare();
  await ui.start();
  const path = `${operatorUsage}/history`;
  expect(ui.calls(path)).toHaveLength(1);
  const initialUrl = ui.calls(path)[0][0];
  await advance(90_000);
  const visibility = vi.spyOn(document, "visibilityState", "get");
  visibility.mockReturnValue("hidden");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  visibility.mockReturnValue("visible");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(ui.calls(path)).toHaveLength(1);
  expect(ui.element.textContent).not.toContain("Stale · Updated");
  await click(ui.element, "Refresh history");
  expect(ui.calls(path)).toHaveLength(2);
  expect(ui.calls(path)[1][0]).toBe(initialUrl);
});

it("cancels the previous range and ignores a late result while loading the selected range", async () => {
  const ui = prepare();
  const first = deferred<Response>();
  const next = deferred<Response>();
  const path = `${operatorUsage}/history`;
  ui.queue(
    path,
    () => first.promise,
    () => next.promise,
  );
  await ui.start();
  await click(ui.element, "7 days");
  expect(ui.calls(path)[0][1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("600-second resolution");
  await act(async () =>
    first.resolve(Response.json(usageResponse(range(requestUrl(ui.calls(path)[0]))))),
  );
  expect(ui.element.textContent).toContain("Loading historical usage");
  expect(ui.element.textContent).not.toContain("0.0045 vCPU");
  await act(async () =>
    next.resolve(Response.json(usageResponse(range(requestUrl(ui.calls(path)[1]))))),
  );
  expect(ui.element.textContent).toContain("0.0045 vCPU");
});

it("switches between zone queries and cancels work when the zone leaves scope", async () => {
  const ui = prepare(`history/${localZone}`);
  const pending = deferred<Response>();
  const other = deferred<Response>();
  const firstPath = `${zoneResource(localZone)}/history`;
  const secondPath = `${zoneResource(secondZone)}/history`;
  ui.queue(firstPath, () => pending.promise);
  ui.queue(secondPath, () => other.promise);
  await ui.start();
  expect(ui.calls(firstPath)).toHaveLength(1);
  await changeSelect(ui.element, "Monitoring scope", secondZone);
  expect(ui.calls(firstPath)[0][1]?.signal?.aborted).toBe(true);
  expect(ui.calls(secondPath)).toHaveLength(1);
  ui.queue(scopePath, () => Response.json({ ...zoneScope, zones: [zoneScope.zones[0]] }));
  await advance(30_000);
  expect(ui.calls(secondPath)[0][1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("This zone is absent from the monitoring scope");
  await act(async () => {
    pending.resolve(
      Response.json(
        usageResponse(range(requestUrl(ui.calls(firstPath)[0])), zoneTarget(localZone)),
      ),
    );
    other.resolve(
      Response.json(
        usageResponse(range(requestUrl(ui.calls(secondPath)[0])), zoneTarget(secondZone)),
      ),
    );
  });
  expect(ui.element.textContent).not.toContain("0.0045 vCPU");
});

it("uses only the comparison endpoint and renders signed changes and a zero-baseline gap", async () => {
  const ui = prepare();
  const pending = deferred<Response>();
  const path = `${operatorUsage}/history`;
  ui.queue(path, () => pending.promise);
  await ui.start();
  await click(ui.element, "Compare periods");
  expect(ui.calls(path)[0][1]?.signal?.aborted).toBe(true);
  const url = requestUrl(ui.calls(`${path}/comparison`)[0]);
  const request = periods(url);
  expect(request.current_start).toBe(range(requestUrl(ui.calls(path)[0])).start);
  expect(Date.parse(request.current_start) - Date.parse(request.baseline_end)).toBe(30_000);
  expect(ui.element.textContent).toContain("242 evaluation points across both periods");
  const table = ui.element.querySelector('[aria-label="Verified period differences table"]')!;
  const rows = table.querySelectorAll("tbody tr");
  expect(rows[0].textContent).toContain("Minimum0 vCPU0.002 vCPU0.002 vCPUUnavailable");
  expect(rows[1].textContent).toContain("−0.0025 vCPU-50%");
  expect(ui.element.textContent).toContain("Coverage is incomplete or unavailable for this metric");
  expect(
    ui.element.querySelector('[aria-label="Provisional period statistics table"]')?.textContent,
  ).toContain("0.008 vCPU");
  await changeSelect(ui.element, "Comparison metric", "memory_bytes");
  expect(table.textContent).toContain("−1.5 B-100%");
  expect(ui.historicalCalls()).toHaveLength(2);
  await act(async () =>
    pending.resolve(Response.json(emptyHistory(range(requestUrl(ui.calls(path)[0]))))),
  );
  expect(ui.element.querySelector('[aria-label="Verified period differences table"]')).toBeTruthy();
});

it("applies custom zone ranges and rejects unequal comparison periods before issuing a request", async () => {
  const ui = prepare(`history/${localZone}`);
  await ui.start();
  const path = `${zoneResource(localZone)}/history`;
  await click(ui.element, "Custom range");
  await submitDates(ui.element, { start: "2026-01-01T00:00", end: "2026-02-01T00:00" });
  const custom = range(requestUrl(ui.calls(path).at(-1)!));
  expect(custom).toEqual({
    start: "2026-01-01T00:00:00.000Z",
    end: "2026-02-01T00:00:00.000Z",
    step_seconds: 893,
  });
  await click(ui.element, "Compare periods");
  const comparisonPath = `${path}/comparison`;
  expect(ui.calls(comparisonPath)).toHaveLength(1);
  await click(ui.element, "Custom periods");
  const fields = {
    baseline_start: "2026-03-01T00:00",
    baseline_end: "2026-03-02T00:00",
    current_start: "2026-03-03T00:00",
    current_end: "2026-03-05T00:00",
  };
  await submitDates(ui.element, fields);
  expect(ui.element.textContent).toContain(
    "Baseline and current periods must have equal durations",
  );
  expect(ui.calls(comparisonPath)).toHaveLength(1);
  await submitDates(ui.element, { ...fields, current_end: "2026-03-04T00:00" });
  const comparison = periods(requestUrl(ui.calls(comparisonPath).at(-1)!));
  expect(comparison).toMatchObject({
    baseline_start: "2026-03-01T00:00:00.000Z",
    current_end: "2026-03-04T00:00:00.000Z",
  });
  expect(ui.element.textContent).toContain("evaluation points across both periods");
});

it("retains the same range on a transient failure, clears it on a conflict, and rejects a different provider", async () => {
  const ui = prepare();
  const path = `${operatorUsage}/history`;
  await ui.start();
  ui.queue(
    path,
    () => new Response(null, { status: 503 }),
    () => new Response(null, { status: 409 }),
    (url) => Response.json(usageResponse(range(url), { ...operatorHistory, id: "foreign" })),
    (url) => Response.json(emptyHistory(range(url))),
  );
  await click(ui.element, "Refresh history");
  expect(ui.element.textContent).toContain("Stale · Updated");
  expect(ui.element.textContent).toContain("0.0045 vCPU");
  await click(ui.element, "Refresh history");
  expect(ui.element.textContent).toContain("The local operator identity is ambiguous.");
  expect(ui.element.textContent).not.toContain("0.0045 vCPU");
  await click(ui.element, "Refresh history");
  expect(ui.element.textContent).toContain("Monitoring returned data in an unexpected format.");
  await click(ui.element, "Refresh history");
  expect(ui.element.textContent).toContain("No expected workloads in this period.");
  expect(ui.element.querySelector('[aria-label="Historical observations table"]')).toBeNull();
});

it("aborts a timed-out historical request and retries the same period only on demand", async () => {
  const ui = prepare();
  const pending = deferred<Response>();
  const path = `${operatorUsage}/history`;
  ui.queue(path, () => pending.promise);
  await ui.start();
  const original = ui.calls(path)[0];
  await advance(MONITORING_TIMEOUT_MS);
  expect(original[1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("The monitoring request timed out.");
  expect(ui.calls(path)).toHaveLength(1);
  await click(ui.element, "Refresh history");
  expect(ui.calls(path)[1][0]).toBe(original[0]);
  await act(async () => pending.resolve(Response.json(emptyHistory(range(requestUrl(original))))));
  expect(ui.element.textContent).toContain("0.0045 vCPU");
});

it("withholds operator history when provider identity is ambiguous", async () => {
  const ui = prepare();
  ui.queue(scopePath, () => Response.json({ ...zoneScope, ambiguous_provider: true }));
  await ui.start();
  expect(ui.historicalCalls()).toHaveLength(0);
  expect(ui.element.textContent).toContain(
    "Operator history is unavailable while provider identity is ambiguous",
  );
});

it("invalidates visible history and revalidates the session on 401", async () => {
  const ui = prepare();
  await ui.start();
  const verification = deferred<Response>();
  const path = `${operatorUsage}/history`;
  ui.queue(path, () => new Response(null, { status: 401 }));
  ui.queue(sessionPath, () => verification.promise);
  await click(ui.element, "Refresh history");
  expect(ui.calls(sessionPath)).toHaveLength(2);
  expect(ui.element.textContent).toContain("Checking monitoring access");
  expect(ui.element.textContent).not.toContain("0.0045 vCPU");
  await act(async () => verification.resolve(new Response(null, { status: 401 })));
  expect(ui.element.textContent).toContain("Sign in to OpenOP");
  expect(ui.historicalCalls()).toHaveLength(2);
});
