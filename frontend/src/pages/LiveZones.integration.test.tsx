// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { advance, click, deferred, mount } from "../test/mount";
import {
  evaluatedAt,
  localZone,
  metricSampleAt,
  observedAt,
  operator,
} from "../test/monitoringFixtures";
import {
  allocationWorker,
  controlPath,
  missingZone,
  nodeUsage,
  pathChoices,
  secondPath,
  secondZone,
  worker,
  zoneCapacities,
  zoneCapacity,
  zoneScope,
  zoneUsage,
} from "../test/zoneMonitoringFixtures";

const prefix = "/api/oeg/platform/v1/monitoring";
const scopePath = `${prefix}/zones`;
const capacityPath = `${scopePath}/capacity`;
const sessionPath = "/api/auth/me";
const usagePath = (zoneId = localZone) => `${scopePath}/${zoneId}/resource-usage`;
function nodesPath(zoneId = localZone, path?: string) {
  return `${scopePath}/${zoneId}/node-resource-usage${path ? `?${new URLSearchParams({ control_path_ref: path })}` : ""}`;
}

function prepare(fragment = "zones") {
  window.history.replaceState(null, "", `/#/${fragment}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const queued = new Map<string, Array<Response | Promise<Response>>>();
  const defaults = new Map<string, unknown>([
    [sessionPath, operator],
    [scopePath, zoneScope],
    [capacityPath, zoneCapacities],
    [usagePath(), zoneUsage()],
    [usagePath(secondZone), zoneUsage(secondZone)],
    [nodesPath(), nodeUsage()],
    [nodesPath(secondZone), nodeUsage(secondZone)],
  ]);
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const path = String(url);
    const response = queued.get(path)?.shift();
    if (response) return response;
    if (!defaults.has(path)) throw new Error("Unexpected request");
    return Response.json(defaults.get(path));
  });
  vi.stubGlobal("fetch", fetchMock);
  const ui = mount();
  return {
    ...ui,
    queue: (path: string, ...responses: Array<Response | Promise<Response>>) =>
      queued.set(path, responses),
    calls: (path?: string) =>
      fetchMock.mock.calls.filter(([url]) => path === undefined || url === path),
    start: () =>
      ui.render(
        <SessionGuard>
          <App />
        </SessionGuard>,
      ),
    navigate: async (fragment: string) =>
      act(async () => {
        window.history.replaceState(null, "", `/#/${fragment}`);
        window.dispatchEvent(new Event("hashchange"));
      }),
  };
}
async function search(element: HTMLElement, value: string) {
  const input = element.querySelector<HTMLInputElement>("input[type=search]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function select(element: HTMLElement, label: string, value: string) {
  const field = [...element.querySelectorAll("label")]
    .find((item) => item.firstChild?.textContent?.trim() === label)
    ?.querySelector("select");
  if (!field) throw new Error(`Missing select: ${label}`);
  await act(async () => {
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("renders, searches and filters the shared scope without per-zone requests", async () => {
  const ui = prepare();
  const scopeRequest = deferred<Response>();
  ui.queue(scopePath, scopeRequest.promise);
  await ui.start();
  expect(ui.element.textContent).toContain("Loading zone scope");
  await act(async () => scopeRequest.resolve(Response.json(zoneScope)));
  expect(ui.element.textContent).toContain("2 zones");
  expect(ui.element.textContent).toContain("Compute South · compute · active");
  expect(ui.element.textContent).toContain("No associated domains");
  expect(ui.element.querySelectorAll(".zone-grid .zone-card")).toHaveLength(2);
  expect(
    ui.element.querySelector('[aria-label="View details for South Cluster"]')?.getAttribute("href"),
  ).toBe(`#/zones/${localZone}`);
  expect(ui.element.textContent).not.toMatch(/Demo Data|Utilization severity/);

  await search(ui.element, localZone.slice(0, 8));
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(1);
  expect(ui.element.textContent).toContain("South Cluster");
  expect(ui.element.textContent).not.toContain("North Cluster");
  await select(ui.element, "Status", "maintenance");
  expect(ui.element.textContent).toContain("No Availability Zones match these filters");
  await click(ui.element, "Reset filters");
  await select(ui.element, "Status", "maintenance");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(1);
  expect(ui.element.textContent).toContain("North Cluster");
  // One capacity request covers every zone; the list still makes no per-zone requests.
  expect(ui.calls().map(([url]) => url)).toEqual([sessionPath, scopePath, capacityPath]);

  await ui.navigate(`zones/${secondZone}`);
  expect(ui.calls(scopePath)).toHaveLength(1);
  expect(ui.calls(usagePath(secondZone))).toHaveLength(1);
  expect(ui.calls(nodesPath(secondZone))).toHaveLength(1);
});

it("summarizes the SRM zone capacity and filters zones by capacity status", async () => {
  const ui = prepare();
  await ui.start();
  const text = () => ui.element.textContent ?? "";
  expect(ui.element.querySelector("#capacity-title")?.textContent).toBe("Zone capacity");
  // The summary names the elevated zone, so the operator sees which one without scrolling.
  const summary = ui.element.querySelector(".capacity-status-list")?.textContent;
  expect(summary).toContain("0 overloaded");
  expect(summary).toContain("1 elevated: South Cluster");
  expect(summary).toContain("0 normal");
  expect(summary).toContain("1 not reported");
  expect(
    ui.element.querySelector(`.capacity-status-list a[href="#/zones/${localZone}"]`),
  ).not.toBeNull();
  // CPU and memory are not added across zones, which may share a cluster.
  expect(text()).not.toContain("Allocatable CPU");
  expect(text()).toContain("A zone is elevated from 80% reserved and overloaded from 90% reserved.");
  expect(text()).not.toContain("Partial data");
  const south = ui.element.querySelector(`[aria-labelledby="zone-${localZone}"]`);
  expect(south?.textContent).toContain("Elevated 83% reserved");
  // 15963.648 decimal MB is 14.9 GiB; the whole set stays in GiB.
  expect(south?.textContent).toContain("5.7 GiB of 14.9 GiB reserved · 9.2 GiB available");
  expect(south?.textContent).toContain("CPU · 83%");
  expect(south?.textContent).toContain("13.3 vCPU of 16 vCPU reserved · 2.7 vCPU available");
  // A warning and an overloaded marker on each of the CPU and memory bars.
  expect(south?.querySelectorAll(".capacity-bar-marker")).toHaveLength(4);
  expect(south?.querySelector(".capacity-bar-fill-warning")).not.toBeNull();
  const north = ui.element.querySelector(`[aria-labelledby="zone-${secondZone}"]`);
  // North Cluster is in maintenance, and only active zones have a capacity summary.
  expect(north?.textContent).toContain("Capacity is reported for active zones only.");

  await select(ui.element, "Capacity status", "warning");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(1);
  expect(text()).toContain("South Cluster");
  await select(ui.element, "Capacity status", "missing");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(1);
  expect(text()).toContain("North Cluster");
  await click(ui.element, "Reset filters");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
});

it("marks a zone counted from only some nodes as partial data", async () => {
  const ui = prepare();
  ui.queue(
    capacityPath,
    Response.json({
      zones: [
        zoneCapacity({
          status: "ok",
          utilization: 0.2,
          warning_threshold: undefined,
          nodes_reported: 2,
          nodes_counted: 1,
          complete: false,
          reason: "pod_accounting_disabled",
        }),
      ],
    }),
  );
  await ui.start();
  expect(ui.element.textContent).toContain(
    "◐ Partial data based on 1 of 2 nodes because pod accounting is turned off.",
  );
  expect(ui.element.querySelector(".live-zone-capacity-note .data-status-warning")).not.toBeNull();
  expect(ui.element.textContent).toContain("Partial data: 1 zone is missing some nodes.");
  // Without an SRM warning threshold the dashboard's elevated level (80%) applies.
  expect(ui.element.textContent).toContain(
    "A zone is elevated from 80% reserved and overloaded from 90% reserved.",
  );
  expect(ui.element.querySelector("#capacity-title")?.closest("section")?.textContent).toContain(
    "Partial data",
  );
});

it("shows why a zone's capacity is unavailable instead of zero figures", async () => {
  const ui = prepare();
  ui.queue(
    capacityPath,
    Response.json({
      zones: [
        zoneCapacity({
          status: "unknown",
          utilization: 0,
          nodes_counted: 0,
          complete: false,
          reason: "collection_unavailable",
          cpu_millicores: { total: 0, allocated: 0, available: 0 },
          memory_mb: { total: 0, allocated: 0, available: 0 },
        }),
      ],
    }),
  );
  await ui.start();
  const south = ui.element.querySelector(`[aria-labelledby="zone-${localZone}"]`);
  expect(south?.textContent).toContain("Capacity unavailable");
  expect(south?.textContent).toContain("The live reading did not finish in time.");
  expect(south?.querySelector(".capacity-bar")).toBeNull();
  expect(south?.textContent).not.toContain("0 vCPU");
  expect(ui.element.textContent).toContain("Partial data: 1 zone could not be read.");
  expect(ui.element.textContent).toContain("Unavailable");
  expect(ui.element.querySelector(".capacity-status-list")?.textContent).toContain(
    "1 unavailable: South Cluster",
  );
});

it("keeps every zone visible when a capacity refresh fails under an active filter", async () => {
  const ui = prepare();
  await ui.start();
  await select(ui.element, "Capacity status", "warning");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(1);

  ui.queue(capacityPath, Response.json({ zones: "malformed" }), Response.json(zoneCapacities));
  await advance(30_000);
  expect(ui.element.querySelector("#capacity-title")).toBeNull();
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
  // The hidden filter was cleared, so the next good reading does not filter on its own.
  await advance(30_000);
  expect(ui.element.querySelector("#capacity-title")).not.toBeNull();
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
});

it("shows a zone at 85% as elevated when the SRM sends no warning threshold", async () => {
  const ui = prepare();
  ui.queue(
    capacityPath,
    Response.json({
      zones: [
        zoneCapacity({
          status: "ok",
          utilization: 0.85,
          warning_threshold: undefined,
          cpu_millicores: { total: 1000, allocated: 850, available: 150 },
        }),
      ],
    }),
  );
  await ui.start();
  const south = ui.element.querySelector(`[aria-labelledby="zone-${localZone}"]`);
  expect(south?.textContent).toContain("Elevated");
  expect(south?.querySelector(".capacity-bar-fill-warning")).not.toBeNull();
  expect(ui.element.querySelector(".capacity-status-list")?.textContent).toContain(
    "1 elevated: South Cluster",
  );
});

it("keeps the zone list when the capacity summary cannot be read", async () => {
  const ui = prepare();
  ui.queue(capacityPath, new Response(null, { status: 503 }));
  await ui.start();
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
  expect(ui.element.textContent).toContain("Monitoring is temporarily unreachable");
  expect(ui.element.querySelector("#capacity-title")).toBeNull();
  expect(ui.element.textContent).not.toContain("Capacity status");
  expect(ui.element.querySelector(".live-zone-capacity")).toBeNull();
});

it("explains an empty capacity list instead of showing nothing", async () => {
  const ui = prepare();
  ui.queue(capacityPath, Response.json({ zones: [] }));
  await ui.start();
  expect(ui.element.textContent).toContain(
    "No zone capacity reported. Capacity is reported for active zones only.",
  );
  expect(ui.element.querySelector("#capacity-title")).toBeNull();
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
});

it("rejects a malformed capacity response without hiding the zones", async () => {
  const ui = prepare();
  ui.queue(capacityPath, Response.json({ zones: [zoneCapacity({ nodes_counted: 3 })] }));
  await ui.start();
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
  expect(ui.element.querySelector("#capacity-title")).toBeNull();
});

it("shows stale scope, retryable failures and an empty scope", async () => {
  const ui = prepare();
  ui.queue(
    scopePath,
    new Response(null, { status: 503 }),
    Response.json(zoneScope),
    new Response(null, { status: 503 }),
    Response.json({ ...zoneScope, zones: [] }),
  );
  await ui.start();
  expect(ui.element.textContent).toContain("Monitoring is temporarily unreachable");
  expect(ui.element.querySelector(".zone-card")).toBeNull();
  await click(ui.element, "Refresh zones");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
  await click(ui.element, "Refresh zones");
  expect(ui.element.textContent).toContain("Stale · Updated");
  expect(ui.element.querySelectorAll(".zone-card")).toHaveLength(2);
  await click(ui.element, "Refresh zones");
  expect(ui.element.textContent).toContain("0 zones");
  expect(ui.element.textContent).toContain("No local Availability Zones were reported");
});

it("opens a zone UUID directly and presents node and workload measurements separately", async () => {
  const ui = prepare(`zones/${localZone.toUpperCase()}`);
  await ui.start();
  expect(ui.element.querySelector("h1")?.textContent).toBe("South Cluster");
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  // Complete coverage is not repeated under each value (docs/ui-principles.md §5.2).
  expect(ui.element.textContent).not.toContain("2/2 workloads complete");
  expect(ui.element.textContent).toContain("A cluster can serve several zones");
  expect(ui.element.textContent).toContain(controlPath);
  expect(ui.element.textContent).toContain("Select a time range to load resource history.");
  expect(ui.element.querySelector(".zone-filters select")).toBeNull();

  const workloads = ui.element.querySelector('[aria-label="Monitored workloads table"]');
  const nodeTable = ui.element.querySelector('[aria-label="Infrastructure nodes table"]');
  expect(workloads?.getAttribute("tabindex")).toBe("0");
  expect(nodeTable?.getAttribute("tabindex")).toBe("0");
  expect(nodeTable?.classList.contains("table-shell")).toBe(true);
  expect(nodeTable?.querySelectorAll('th[scope="col"]')).toHaveLength(5);
  expect(nodeTable?.querySelector('th[scope="row"]')?.textContent).toBe("south-worker");
  expect(nodeTable?.querySelectorAll("time")).toHaveLength(3);
  expect(Array.from(nodeTable?.querySelectorAll("time") ?? [], (time) => time.dateTime)).toEqual([
    observedAt,
    evaluatedAt,
    metricSampleAt,
  ]);

  const columns = nodeTable?.querySelectorAll("tbody td");
  expect(columns?.[0].textContent).toContain("partial");
  expect(columns?.[1].textContent).toContain("Used0 vCPU");
  expect(columns?.[1].textContent).toContain("Capacity4 vCPU");
  expect(columns?.[1].textContent).toContain("Allocatable3.8 vCPU");
  expect(columns?.[1].textContent).toContain("Used / capacity0%");
  expect(columns?.[2].textContent).toContain("Used4 KiB");
  expect(columns?.[2].textContent).toContain("CapacityUnavailable");
  expect(columns?.[2].textContent).toContain("Used / capacityUnavailable");
  expect(columns?.[3].textContent).toContain("Mountpoint/var/lib");
  expect(columns?.[3].textContent).toContain("Capacity16 KiB");
  expect(columns?.[3].textContent).toContain("Used8 KiB");
  expect(columns?.[3].textContent).toContain("Free8 KiB");
  expect(columns?.[3].textContent).toContain("Available6 KiB");
  await act(async () => ui.element.querySelector<HTMLAnchorElement>(".skip-link")?.click());
  expect(document.activeElement?.id).toBe("main-content");
  expect(window.location.hash).toContain("/zones/");
});

it.each(["not-a-uuid", `${localZone}/extra`, missingZone])(
  "rejects invalid or unknown zone %s without requesting details",
  async (zoneId) => {
    const ui = prepare(`zones/${zoneId}`);
    await ui.start();
    expect(ui.element.querySelector("h1")?.textContent).toBe(
      zoneId === missingZone ? "Zone not found" : "Invalid zone identifier",
    );
    expect(ui.calls().map(([url]) => url)).toEqual([sessionPath, scopePath]);
  },
);

it("waits for the shared scope on direct navigation and cancels both requests if the zone is removed", async () => {
  const ui = prepare(`zones/${localZone}`);
  const pendingScope = deferred<Response>();
  const pendingUsage = deferred<Response>();
  const pendingNodes = deferred<Response>();
  ui.queue(
    scopePath,
    pendingScope.promise,
    Response.json({ ...zoneScope, zones: [zoneScope.zones[1]] }),
  );
  ui.queue(usagePath(), pendingUsage.promise);
  ui.queue(nodesPath(), pendingNodes.promise);
  await ui.start();
  expect(ui.calls().map(([url]) => url)).toEqual([sessionPath, scopePath]);
  await act(async () => pendingScope.resolve(Response.json(zoneScope)));
  expect(ui.calls(usagePath())).toHaveLength(1);
  expect(ui.calls(nodesPath())).toHaveLength(1);

  await click(ui.element, "Refresh zone");
  expect(ui.element.textContent).toContain("Zone not found");
  expect(ui.calls(usagePath())[0][1]?.signal?.aborted).toBe(true);
  expect(ui.calls(nodesPath())[0][1]?.signal?.aborted).toBe(true);
  await act(async () => {
    pendingUsage.resolve(Response.json(zoneUsage()));
    pendingNodes.resolve(Response.json(nodeUsage()));
  });
  expect(ui.element.textContent).not.toMatch(/south-worker|0\.00000005 vCPU/);
});

it("discards late workload and node data when switching between zones", async () => {
  const ui = prepare(`zones/${localZone}`);
  await ui.start();
  const lateUsage = deferred<Response>();
  const lateNodes = deferred<Response>();
  const freshUsage = deferred<Response>();
  const freshNodes = deferred<Response>();
  ui.queue(usagePath(), lateUsage.promise);
  ui.queue(nodesPath(), lateNodes.promise);
  ui.queue(usagePath(secondZone), freshUsage.promise);
  ui.queue(nodesPath(secondZone), freshNodes.promise);
  await click(ui.element, "Refresh zone");
  await click(ui.element, "Refresh nodes");
  await ui.navigate(`zones/${secondZone}`);
  expect(ui.element.querySelector("h1")?.textContent).toBe("North Cluster");
  expect(ui.element.textContent).not.toMatch(/south-worker|0\.00000005 vCPU/);
  expect(ui.calls(usagePath())[1][1]?.signal?.aborted).toBe(true);
  expect(ui.calls(nodesPath())[1][1]?.signal?.aborted).toBe(true);
  await act(async () => {
    lateUsage.resolve(Response.json(zoneUsage()));
    lateNodes.resolve(Response.json(nodeUsage()));
    freshUsage.resolve(Response.json(zoneUsage(secondZone)));
    freshNodes.resolve(Response.json(nodeUsage(secondZone)));
  });
  expect(ui.element.textContent).toContain("north-worker");
  expect(ui.element.textContent).not.toContain("south-worker");
  expect(ui.calls(scopePath)).toHaveLength(2);
});

it("requires explicit selection for multiple paths, cancels switching requests, and polls only the selected path", async () => {
  const ui = prepare(`zones/${localZone}`);
  const pending = deferred<Response>();
  const refs = pathChoices.control_path_refs;
  ui.queue(nodesPath(), Response.json(pathChoices));
  ui.queue(nodesPath(localZone, controlPath), pending.promise);
  const selected = nodeUsage(localZone, secondPath, refs);
  selected.nodes = [{ ...worker, name: "edge-worker", cpu_millicores: 5000 }];
  ui.queue(nodesPath(localZone, secondPath), Response.json(selected), Response.json(selected));
  await ui.start();
  expect(ui.element.textContent).toContain("Choose a cluster to view its nodes");
  expect(ui.element.querySelector('[aria-label="Infrastructure nodes table"]')).toBeNull();
  expect(ui.calls().filter(([url]) => String(url).includes("node-resource-usage"))).toHaveLength(1);
  await select(ui.element, "Cluster", controlPath);
  await select(ui.element, "Cluster", secondPath);
  expect(ui.calls(nodesPath(localZone, controlPath))[0][1]?.signal?.aborted).toBe(true);
  await act(async () => pending.resolve(Response.json(nodeUsage(localZone, controlPath, refs))));
  expect(ui.element.textContent).toContain("edge-worker");
  expect(ui.element.textContent).toContain("125%");
  expect(ui.element.textContent).not.toContain("south-worker");
  await advance(30_000);
  expect(ui.calls(nodesPath())).toHaveLength(1);
  expect(ui.calls(nodesPath(localZone, secondPath))).toHaveLength(2);
});

it.each([
  ["no_active_compute_path", "This zone has no active cluster."],
  ["adapter_does_not_support_node_metrics", "This cluster does not report node measurements."],
  ["collection_failed", "Node measurements could not be collected. Refresh to try again."],
  ["no_nodes_reported", "The selected cluster reported no nodes."],
])("renders node collection state %s", async (reason, message) => {
  const ui = prepare(`zones/${localZone}`);
  ui.queue(
    nodesPath(),
    Response.json({
      ...(reason === "no_active_compute_path"
        ? { ...pathChoices, control_path_refs: [] }
        : nodeUsage()),
      status: "unavailable",
      reason,
      nodes: [],
    }),
  );
  await ui.start();
  expect(ui.element.textContent).toContain(message);
  expect(ui.element.querySelector('[aria-label="Infrastructure nodes table"]')).toBeNull();
});

it("keeps reported capacity visible when node usage collection is unavailable", async () => {
  const ui = prepare(`zones/${localZone}`);
  ui.queue(
    nodesPath(),
    Response.json({
      ...nodeUsage(),
      status: "unavailable",
      reason: "no_usable_node_utilization",
      nodes: [
        {
          name: "capacity-only-worker",
          source: "metrics.k8s.io",
          status: "unavailable",
          cpu_capacity_millicores: 4000,
          cpu_allocatable_millicores: 3800,
          memory_capacity_bytes: 4096,
        },
      ],
    }),
  );
  await ui.start();
  expect(ui.element.textContent).toContain("No usable node usage measurements were reported");
  const columns = ui.element.querySelectorAll('[aria-label="Infrastructure nodes table"] tbody td');
  expect(columns[1].textContent).toContain("Capacity4 vCPU");
  expect(columns[1].textContent).toContain("UsedUnavailable");
  expect(columns[1].textContent).toContain("Used / capacityUnavailable");
  expect(columns[2].textContent).toContain("Capacity4 KiB");
});

it("renders pod-spec demand and pressure independently from node use and Kubernetes conditions", async () => {
  const ui = prepare(`zones/${localZone}`);
  ui.queue(nodesPath(), Response.json({ ...nodeUsage(), nodes: [allocationWorker] }));
  await ui.start();
  const columns = ui.element.querySelectorAll('[aria-label="Infrastructure nodes table"] tbody td');
  expect(columns[0].textContent).toContain("Kubernetes conditionsDisk pressure False");
  expect(columns[0].textContent).toContain("Pod API snapshot");
  expect(columns[1].textContent).toContain("Used3.2 vCPU");
  expect(columns[1].textContent).toContain("Elevated utilization");
  expect(columns[1].textContent).toContain("Reserved (Pod requests)4 vCPU");
  expect(columns[1].textContent).toContain(
    "Available to reserve (estimate)−0.2 vCPU · Overcommitted",
  );
  expect(columns[1].textContent).toContain("1/3 containers with a finite limit");
  expect(columns[2].textContent).toContain("Reserved (Pod requests)Unavailable");
  expect(columns[2].textContent).toContain("1/2 scheduled pods accounted for · 1 unsupported");
  expect(columns[2].textContent).toContain("Utilization unknown");
  expect(columns[3].textContent).toContain("High utilization");
});

it("recovers path discovery when a selected path is no longer available", async () => {
  const ui = prepare(`zones/${localZone}`);
  ui.queue(
    nodesPath(),
    Response.json(pathChoices),
    Response.json(nodeUsage(localZone, controlPath)),
  );
  ui.queue(nodesPath(localZone, secondPath), new Response(null, { status: 404 }));
  await ui.start();
  await select(ui.element, "Cluster", secondPath);
  expect(ui.element.textContent).toContain("The requested monitoring resource was not found.");
  await click(ui.element, "Reload clusters");
  expect(ui.calls(nodesPath())).toHaveLength(2);
  expect(ui.element.textContent).toContain("south-worker");
});

it("retains a stale node result after 503 and rejects mismatched workload and node responses", async () => {
  const ui = prepare(`zones/${localZone}`);
  await ui.start();
  ui.queue(nodesPath(), new Response(null, { status: 503 }), Response.json(nodeUsage(secondZone)));
  ui.queue(usagePath(), Response.json(zoneUsage(secondZone)));
  await click(ui.element, "Refresh nodes");
  expect(ui.element.textContent).toContain("Stale · Updated");
  expect(ui.element.textContent).toContain("south-worker");
  await click(ui.element, "Refresh zone");
  expect(ui.element.textContent).toContain("Monitoring returned data in an unexpected format.");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  expect(ui.element.textContent).toContain("south-worker");
  await click(ui.element, "Refresh nodes");
  expect(ui.element.textContent).not.toMatch(/south-worker|north-worker/);
});

it("clears zone and node data during authorization revalidation", async () => {
  const ui = prepare(`zones/${localZone}`);
  await ui.start();
  const verification = deferred<Response>();
  const lateNodes = deferred<Response>();
  ui.queue(sessionPath, verification.promise);
  ui.queue(nodesPath(), lateNodes.promise);
  ui.queue(usagePath(), new Response(null, { status: 403 }));
  await click(ui.element, "Refresh nodes");
  await click(ui.element, "Refresh zone");
  expect(ui.element.textContent).toContain("Checking monitoring access");
  expect(ui.element.textContent).not.toMatch(/South Cluster|south-worker|0\.00000005 vCPU/);
  expect(ui.calls(nodesPath())[1][1]?.signal?.aborted).toBe(true);
  await act(async () => lateNodes.resolve(Response.json(nodeUsage())));
  expect(ui.element.textContent).not.toContain("south-worker");
  await act(async () => verification.resolve(Response.json(operator)));
  expect(ui.element.textContent).toContain("south-worker");
  expect(ui.element.textContent).toContain(
    "Your session does not have access to this monitoring endpoint",
  );
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
});
