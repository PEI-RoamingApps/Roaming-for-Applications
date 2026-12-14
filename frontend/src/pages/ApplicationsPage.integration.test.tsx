// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { click, mount } from "../test/mount";
import { operator, scope, usage } from "../test/monitoringFixtures";

const eam = "/api/oeg/edge-application-management/v0.1alpha1";
const developerApi = "/api/oeg/platform/v1/developer";
const developer = { ...operator, username: "dev", roles: ["app-provider"] };
const at = "2026-12-12T10:00:00Z";
const instance = (id: string, appId: string, zone: string, status: string) => ({
  appInstanceId: id,
  appId,
  appProvider: "dev",
  edgeCloudZoneId: zone,
  name: `${id}-name`,
  status,
});
const operation = (id: string, type: string, status: string, reason: string | null) => ({
  operation_id: id,
  operation_type: type,
  status,
  failure_reason: reason,
  app_id: "app-video",
  app_name: "Video",
  started_at: at,
  completed_at: "2026-12-12T10:01:05Z",
  instances: type === "deploy" ? [{ app_instance_id: "in-2", edge_cloud_zone_id: "zone-b" }] : [],
});
const notification = (
  id: string,
  appId: string | null,
  appName: string | null,
  overrides: Record<string, unknown> = {},
) => ({
  delivery_id: id,
  state: "failed",
  reason: "failed",
  http_status: null,
  attempt: 1,
  attempted_at: at,
  api_family: "edge-application-management",
  sink: "https://hooks.example/notify",
  operation_id: "9f1c6a2e-1111-4c3b-8d7e-2a1b3c4d5e6f",
  operation_type: "deploy",
  app_id: appId,
  app_name: appName,
  ...overrides,
});
const answers: Record<string, unknown> = {
  [`${eam}/apps`]: [
    { appId: "app-shop", name: "Shop", version: "2.0" },
    { appId: "app-video", name: "Video", version: "1.0" },
  ],
  [`${eam}/appinstances`]: [
    instance("in-1", "app-video", "zone-a", "ready"),
    instance("in-2", "app-video", "zone-b", "failed"),
    instance("in-3", "app-shop", "zone-a", "ready"),
  ],
  [`${eam}/deployments`]: [],
  [`${eam}/edge-cloud-zones`]: [
    {
      edgeCloudZoneId: "zone-a",
      edgeCloudZoneName: "Aveiro",
      edgeCloudProvider: "Operator A",
      edgeCloudZoneStatus: "active",
    },
    {
      edgeCloudZoneId: "zone-b",
      edgeCloudZoneName: "Porto",
      edgeCloudProvider: "Operator B",
      edgeCloudZoneStatus: "active",
    },
  ],
  [`${developerApi}/alerts`]: [
    {
      alert_id: "al-1",
      kind: "operation_failed",
      title: "Termination failed",
      operation_id: "op-2",
      first_seen_at: at,
    },
  ],
  [`${developerApi}/operations`]: [
    operation("op-1", "deploy", "FAILED", "timed_out"),
    operation("op-2", "terminate", "FAILED", "failed"),
  ],
  [`${developerApi}/notification-failures`]: [
    notification("nf-1", "app-video", "Video", { reason: "http_error", http_status: 503 }),
    notification("nf-2", "app-shop", "Shop", {
      state: "skipped",
      reason: "credential_expired",
      attempted_at: null,
      attempt: 2,
    }),
  ],
  [`${developerApi}/usage-subscriptions`]: [],
};
const subscriptionId = "5d0c7b1e-2f4a-4c8e-9a6b-1c2d3e4f5a6b";
const subscription = (overrides: Record<string, unknown> = {}) => ({
  subscription_id: subscriptionId,
  app_id: "app-video",
  metric: "cpu_millicores",
  threshold: 1500,
  sink: "https://hooks.example/usage",
  created_at: at,
  level: "above",
  last_value: 2100,
  last_checked_at: at,
  last_notification: { attempted_at: at, delivered: false, reason: "http_error", http_status: 503 },
  ...overrides,
});

async function start(
  hash: string,
  { user = developer, ...replies }: { user?: typeof operator; [path: string]: unknown } = {},
) {
  window.history.replaceState(null, "", `/#/${hash}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const requests: { method: string; path: string; body: unknown }[] = [];
  const requestUrls: string[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    requests.push({ method, path, body });
    requestUrls.push(url);
    const reply = replies[`${method} ${path}`] ?? replies[path];
    if (typeof reply === "function") return (reply as (init?: RequestInit) => Response)(init);
    if (typeof reply === "number") return new Response(null, { status: reply });
    if (reply !== undefined) return Response.json(reply);
    if (path === "/api/auth/me") return Response.json(user);
    if (path.endsWith("/monitoring/zones")) return Response.json(scope);
    if (path.endsWith("/monitoring/operator/resource-usage")) return Response.json(usage);
    if (path in answers) return Response.json(answers[path]);
    return new Response(null, { status: 503 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const ui = mount();
  await ui.render(
    <SessionGuard>
      <App />
    </SessionGuard>,
  );
  const links = [...ui.element.querySelectorAll('nav[aria-label="Primary navigation"] a')].map(
    (link) => link.textContent,
  );
  const table = (name: string) =>
    ui.element.querySelector(`.table-shell[aria-label="${name}"]`)?.textContent ?? null;
  return {
    ...ui,
    links,
    table,
    requests,
    paths: () => requests.map((request) => request.path),
    urls: () => requestUrls,
    calls: () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), init })),
  };
}

function control(root: HTMLElement, label: string): HTMLInputElement | HTMLSelectElement {
  const field = [...root.querySelectorAll("label")].find(
    (element) => element.firstChild?.textContent?.trim() === label,
  );
  const input = field?.querySelector("input, select, textarea");
  if (!input) throw new Error(`Missing field: ${label}`);
  return input as HTMLInputElement | HTMLSelectElement;
}

async function type(root: HTMLElement, label: string, value: string) {
  const input = control(root, label) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function choose(root: HTMLElement, label: string, value: string) {
  const select = control(root, label) as HTMLSelectElement;
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it.each(["", "overview", "federation", "zones/some-zone"])(
  "opens only the developer's own pages and never calls operator APIs (#/%s)",
  async (hash) => {
    const { element, links, paths } = await start(hash);
    expect(links).toEqual(["Applications"]);
    expect(element.querySelector("h1")?.textContent).toBe("Applications");
    expect(paths().filter((path) => /\/(monitoring|federation)\//.test(path))).toEqual([]);
  },
);

it("keeps operators out of the developer page, and gives both menus to who has both roles", async () => {
  const only = await start("applications", { user: operator });
  expect(only.links).toEqual(["Overview", "Zones", "Federation", "Alerts", "History"]);
  expect(only.element.querySelector("h1")?.textContent).toBe("Infrastructure Overview");
  expect(only.paths().some((path) => path.startsWith(eam))).toBe(false);
  await only.unmount();
  const both = await start("applications", {
    user: { ...operator, roles: ["operator", "app-provider"] },
  });
  expect(both.links).toEqual([
    "Overview",
    "Zones",
    "Federation",
    "Alerts",
    "History",
    "Applications",
  ]);
  expect(both.element.querySelector("h1")?.textContent).toBe("Applications");
});

it("puts failing applications first and explains each failure once", async () => {
  const { element, table } = await start("applications");
  const names = [
    ...element.querySelectorAll('.table-shell[aria-label="Applications"] tbody th a'),
  ].map((item) => item.textContent);
  expect(names).toEqual(["Video", "Shop"]);
  const attention = element.querySelector(".monitoring-warning")?.textContent ?? "";
  expect(attention).toContain("in-2-name of Video failed in Porto (Operator B).");
  expect(attention).toContain("did not confirm the result in time");
  expect(attention.match(/Termination failed/g)).toHaveLength(1);
  expect(table("Recent operations")).toContain("1 min 5 s");
});

it("filters by operator, keeps the filter in the address, and clears it", async () => {
  const { element, table } = await start("applications?operator=Operator+B");
  expect(table("Applications")).toContain("Video");
  expect(table("Applications")).not.toContain("Shop");
  expect(element.textContent).toContain("1 of 2 applications");
  expect(
    element.querySelector('a[href="#/applications/app-video?operator=Operator+B"]'),
  ).not.toBeNull();
  await click(element, "Clear all");
  expect(window.location.hash).toBe("#/applications");
  expect(table("Applications")).toContain("Shop");
});

it("shows active filters as removable chips and clears them all", async () => {
  const { element, table } = await start("applications?operator=Operator+B&health=attention");
  const chips = () => element.querySelector('[aria-label="Active filters"]');
  expect(chips()?.textContent).toContain("Operator: Operator B");
  expect(chips()?.textContent).toContain("Status: Needs attention");

  await click(element, "Remove Operator filter: Operator B");
  expect(window.location.hash).toBe("#/applications?health=attention");
  expect(chips()?.textContent).not.toContain("Operator: Operator B");
  expect(table("Applications")).toContain("Video");
  expect(table("Applications")).not.toContain("Shop");

  await click(element, "Clear all");
  expect(window.location.hash).toBe("#/applications");
  expect(chips()).toBeNull();
  expect(table("Applications")).toContain("Shop");
});

it("explains when no applications match the filters", async () => {
  const { element } = await start("applications?operator=Nobody");
  expect(element.textContent).toContain("0 of 2 applications");
  expect(element.textContent).toContain("No applications match these filters.");
});

it("keeps list filters when opening an application and returning", async () => {
  const { element, table } = await start("applications?operator=Operator+B");
  const open = element.querySelector('a[href="#/applications/app-video?operator=Operator+B"]');
  expect(open).not.toBeNull();
  await act(async () => {
    window.history.replaceState(null, "", "#/applications/app-video?operator=Operator+B");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(element.querySelector("h1")?.textContent).toBe("Video");

  const back = element.querySelector('a[href="#/applications?operator=Operator+B"]');
  expect(back).not.toBeNull();
  await act(async () => {
    window.history.replaceState(null, "", "#/applications?operator=Operator+B");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(table("Applications")).toContain("Video");
  expect(table("Applications")).not.toContain("Shop");
});

function section(root: HTMLElement, title: string) {
  const heading = [...root.querySelectorAll("h2")].find(
    (item) => item.textContent?.trim() === title,
  );
  return heading?.closest("section") ?? null;
}

function disclosure(root: HTMLElement, title: string) {
  return section(root, title)?.querySelector("details") ?? null;
}

it("keeps recent operations and failed notifications collapsed with counts until opened", async () => {
  const { element, table } = await start("applications");
  const operations = disclosure(element, "Recent operations");
  expect(operations?.open).toBe(false);
  expect(operations?.querySelector("summary")?.textContent).toContain("2 operations");
  const notifications = disclosure(element, "Failed notifications");
  expect(notifications?.open).toBe(false);
  expect(notifications?.querySelector("summary")?.textContent).toContain(
    "2 undelivered notifications",
  );

  await act(async () => operations?.querySelector("summary")?.click());
  expect(operations?.open).toBe(true);
  expect(table("Recent operations")).toContain("1 min 5 s");

  await act(async () => notifications?.querySelector("summary")?.click());
  expect(notifications?.open).toBe(true);
  expect(table("Failed notifications")).toContain("HTTP 503");
});

it("keeps failed-notification load errors visible instead of collapsing them", async () => {
  const { element } = await start("applications", {
    [`${developerApi}/notification-failures`]: 503,
  });
  const notifications = section(element, "Failed notifications");
  expect(notifications?.querySelector("details")).toBeNull();
  expect(notifications?.textContent).toContain("Failed notifications could not be loaded.");
});

it("shows one application with its instances on each operator", async () => {
  const { element, table } = await start("applications/app-video");
  expect(element.querySelector("h1")?.textContent).toBe("Video");
  expect(table("Instances")).toContain("Operator A");
  expect(table("Instances")).toContain("Operator B");
});

function instanceShell(root: HTMLElement) {
  return root.querySelector('.table-shell[aria-label="Instances"]');
}

function instanceRow(root: HTMLElement, name: string) {
  const shell = instanceShell(root);
  return (
    [...(shell?.querySelectorAll("tbody tr") ?? [])].find((row) =>
      row.querySelector('th[scope="row"]')?.textContent?.includes(name),
    ) ?? null
  );
}

it("keeps instance details scannable and reveals technical metadata on demand", async () => {
  const ui = await start(`applications/${appId}`, { ...inventory, [url]: consumption() });
  const shell = instanceShell(ui.element);
  expect(
    [...(shell?.querySelectorAll("thead th") ?? [])].map((header) => header.textContent),
  ).toEqual([
    "Instance",
    "Status",
    "Operator",
    "Zone",
    "Access endpoints",
    "CPU",
    "Memory",
    "Actions",
  ]);

  const row = instanceRow(ui.element, `${secondId}-name`);
  expect(row?.textContent).toContain("Running");
  expect(row?.textContent).toContain("Local provider");
  expect(row?.textContent).toContain("0.75 vCPU");

  const details = [...(row?.querySelectorAll("details") ?? [])].find(
    (item) => item.querySelector("summary")?.textContent === "Technical details",
  );
  expect(details).not.toBeUndefined();
  expect(details!.open).toBe(false);
  expect(details!.textContent).toContain(secondId);
  expect(details!.textContent).toContain(appId);
  expect(details!.textContent).toContain(zone);
  expect(details!.textContent).toContain("Operator ID");
  expect(details!.textContent).toContain("Local provider");

  await act(async () => details!.querySelector("summary")?.click());
  expect(details!.open).toBe(true);
});

it("distinguishes verified, provisional, and unavailable instance readings without showing zero", async () => {
  const base = consumption();
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: {
      ...base,
      instances: {
        [firstId]: {
          ...base.instances[firstId],
          readings: [
            {
              ...base.instances[firstId].readings[0],
              cpu_millicores: metric(250),
              memory_bytes: metric(null),
            },
          ],
        },
        [secondId]: {
          ...base.instances[secondId],
          readings: [
            {
              ...base.instances[secondId].readings[0],
              cpu_millicores: metric(500, true),
              memory_bytes: metric(1073741824),
            },
          ],
        },
      },
    },
  });
  const first = instanceRow(ui.element, `${firstId}-name`)?.textContent ?? "";
  expect(first).toContain("0.25 vCPU");
  expect(first).toContain("Verified");
  expect(first).toContain("Unavailable");
  expect(first).not.toContain("0 vCPU");

  const second = instanceRow(ui.element, `${secondId}-name`)?.textContent ?? "";
  expect(second).toContain("0.5 vCPU");
  expect(second).toContain("Provisional");
  expect(second).toContain("1 GiB");
});

it("reports failure feedback when standalone Instance termination cannot be confirmed", async () => {
  const ui = await start("applications/app-shop", {
    [`DELETE ${eam}/appinstances/in-3`]: 503,
  });

  await click(ui.element, "Terminate Instance");
  await click(ui.element, "Confirm terminate instance");

  expect(ui.element.textContent).toContain(
    "This request could not be confirmed. Refresh Application details before trying again.",
  );
  expect(ui.element.textContent).toContain("in-3-name");
});

it("groups the application context, freshness, and page actions in the detail header", async () => {
  const { element } = await start("applications/app-video");
  const header = element.querySelector("h1")?.closest("header");
  expect(header?.textContent).toContain("Video");
  expect(header?.textContent).toContain("Version 1.0");
  expect(header?.textContent).toContain("Needs attention");
  expect(header?.textContent).toContain("Up to date");
  expect(header?.textContent).toContain("Updated");
  expect(header?.querySelector('a[href="#/applications"]')?.textContent).toContain("Applications");

  const actions = header?.querySelector('[role="group"][aria-label="Application page actions"]');
  expect(actions).not.toBeNull();
  expect(
    [...actions!.querySelectorAll("button")].map((button) => button.textContent?.trim()),
  ).toEqual(["Deploy", "Unregister Application", "Refresh"]);
  expect(header?.textContent).not.toContain("Refresh usage");
  expect(header?.textContent).not.toContain("Refresh history");
});

it("keeps Unregister in the header with its disabled prerequisite explanation", async () => {
  const { element } = await start("applications/app-shop");
  const header = element.querySelector("h1")?.closest("header");
  const actions = header?.querySelector('[role="group"][aria-label="Application page actions"]');
  const unregister = [...(actions?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === "Unregister Application",
  ) as HTMLButtonElement | undefined;
  expect(unregister?.disabled).toBe(true);
  expect(header?.textContent).toContain(
    "Terminate all Instances and Deployments, then wait until they are no longer listed before unregistering.",
  );
});

it("places a labelled Application totals summary before Instances and history after it", async () => {
  const ui = await start(`applications/${appId}`, { ...inventory, [url]: consumption() });
  const usage = section(ui.element, "Application consumption");
  const instances = section(ui.element, "Instances");
  const history = section(ui.element, "Consumption history");
  const operations = section(ui.element, "Recent operations");
  expect(usage).not.toBeNull();
  expect(instances).not.toBeNull();
  expect(history).not.toBeNull();
  expect(operations).not.toBeNull();
  expect(
    usage!.compareDocumentPosition(instances!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    instances!.compareDocumentPosition(history!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    history!.compareDocumentPosition(operations!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();

  const totals = usage!.querySelector('dl[aria-label="Application totals"]');
  expect(totals?.textContent).toContain("CPU");
  expect(totals?.textContent).toContain("Memory");
  expect(totals?.textContent).toContain("0.75 vCPU");
  expect(ui.table("Instances")).toContain("0.75 vCPU");

  const usageRefresh = [...(usage?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === "Refresh usage",
  );
  const historyRefresh = [...(history?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === "Refresh history",
  );
  expect(usageRefresh).not.toBeUndefined();
  expect(historyRefresh).not.toBeUndefined();
});

it.each(["applications/missing", "applications/%E0%A4%A"])(
  "handles an address with no such application: %s",
  async (hash) => {
    const { element } = await start(hash);
    expect(element.querySelector("h1")?.textContent).toBe("Application not found");
  },
);

it("keeps the page when only alerts and operations fail", async () => {
  const { element, table } = await start("applications", { [`${developerApi}/alerts`]: 503 });
  expect(table("Applications")).toContain("Video");
  expect(element.textContent).toContain("Alerts and recent operations could not be loaded");
});

it("works where OEG has no multi-zone deployments, and explains missing access", async () => {
  const partial = await start("applications", { [`${eam}/deployments`]: 501 });
  expect(partial.table("Applications")).toContain("Video");
  await partial.unmount();
  const denied = await start("applications", { [`${eam}/apps`]: 403 });
  expect(denied.element.textContent).toContain(
    "Your account does not have access to Edge Application Management",
  );
  expect(denied.element.textContent).not.toContain("operator role");
});

const appId = "3293a7af-70d6-4b79-86cf-f14da41e3495";
const otherId = "8308e699-f8ae-479c-9a65-0293fecd418c";
const firstId = "221fef06-32dd-40f3-aa3d-00253f34bcad";
const secondId = "df2a5c60-145e-4da9-be4c-9af61c8a9eb0";
const zone = "2bf21d8a-0084-4bad-b905-92b39302947e";
const url = `${developerApi}/applications/${appId}/resource-usage`;
const metric = (value: number | null, provisional = false) => ({
  value,
  quality: value === null ? "unavailable" : provisional ? "provisional" : "verified",
  expected_workloads: 1,
  measured_workloads: Number(value !== null),
  complete_workloads: Number(value !== null && !provisional),
  missing_instances: 0,
});
function consumption(history = false) {
  const end = Math.floor(Date.now() / 60000) * 60000;
  const points = (cpu: number) =>
    Array.from({ length: history ? 61 : 1 }, (_, n) => ({
      timestamp: new Date(history ? end - (60 - n) * 60000 : end).toISOString(),
      cpu_millicores: metric(n === 5 ? null : cpu, n === 2),
      memory_bytes: metric(1048576, true),
    }));
  const row = (cpu: number) => ({
    zone_id: zone,
    operator_id: "Local provider",
    reason: null,
    readings: points(cpu),
  });
  return {
    app_id: appId,
    step_seconds: history ? 60 : null,
    totals: points(750),
    instances: { [firstId]: row(0), [secondId]: row(750) },
  };
}

const historyRequestUrls = (urls: string[]) =>
  urls.filter((path) => path.includes("/resource-usage/history"));

function withoutMeasurements() {
  const base = consumption(true);
  const blank = (row: (typeof base.totals)[number]) => ({
    ...row,
    cpu_millicores: metric(null),
    memory_bytes: metric(null),
  });
  return {
    ...base,
    totals: base.totals.map(blank),
    instances: Object.fromEntries(
      Object.entries(base.instances).map(([id, item]) => [
        id,
        { ...item, readings: item.readings.map(blank) },
      ]),
    ),
  };
}

const inventory = {
  [`${eam}/apps`]: [
    { appId, name: "Owner app", version: "1" },
    { appId: otherId, name: "Second app", version: "2" },
  ],
  [`${eam}/appinstances`]: [
    instance(firstId, appId, zone, "ready"),
    instance(secondId, appId, zone, "ready"),
  ],
};

it("compares two authorized instances on one grid and discards results on navigation", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: consumption(true),
  });
  expect(ui.table("Instances")).toContain("Local provider");
  expect(ui.table("Instances")).toContain("Provisional");
  expect(ui.table("Instances")).toMatch(/0(?:\.0+)? vCPU/);
  expect(ui.table("Instances")).toContain("0.75 vCPU");
  expect(ui.paths().filter((path) => path.includes("/resource-usage"))).toHaveLength(2);
  expect(ui.paths().every((path) => !path.includes("provider_id"))).toBe(true);
  const [first, second] = ui.element.querySelectorAll<HTMLSelectElement>(
    "section[aria-labelledby=usage-history] select",
  );
  for (const [select, value] of [
    [first, firstId],
    [second, secondId],
  ] as const) {
    await act(async () => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  const chart = ui.element.querySelector(".history-chart")!;
  expect(chart.textContent).toContain(firstId.slice(0, 8));
  expect(chart.textContent).toContain(secondId.slice(0, 8));
  expect(chart.querySelectorAll('[data-quality="verified"] polyline').length).toBeGreaterThan(2);
  expect(chart.querySelectorAll('[data-quality="provisional"] circle')).toHaveLength(2);
  await act(async () => {
    window.history.replaceState(null, "", `/#/applications/${otherId}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(ui.element.querySelector("h1")?.textContent).toBe("Second app");
  expect(ui.element.textContent).not.toContain("0.75 vCPU");
  expect(ui.element.querySelector(".history-chart")).toBeNull();
});

it("shows a compact no-data state when the selected period has no measurements", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: withoutMeasurements(),
  });
  const history = section(ui.element, "Consumption history");
  expect(history?.textContent).toContain(
    "No measurements for this period. Try another period or refresh.",
  );
  expect(history?.textContent).not.toContain("CPU usage");
  expect(history?.textContent).not.toContain("Memory usage");
});

it("shows the compact no-data state for an instance with no measurements", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: { ...withoutMeasurements(), totals: consumption(true).totals },
  });
  const history = section(ui.element, "Consumption history")!;
  expect(history.textContent).toContain("CPU usage");

  await choose(ui.element, "Show", firstId);
  expect(history.textContent).toContain("No measurements for this period.");
  expect(history.textContent).not.toContain("CPU usage");
});

it("keeps unavailable-history explanations when history data exists", async () => {
  const base = consumption(true);
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: {
      ...base,
      instances: {
        [firstId]: base.instances[firstId],
        [secondId]: {
          zone_id: zone,
          operator_id: null,
          reason: "remote_or_unverified_zone",
          readings: [],
        },
      },
    },
  });
  const history = section(ui.element, "Consumption history")!;
  await choose(ui.element, "Show", secondId);
  expect(history.textContent).toContain("History unavailable");
  expect(history.textContent).not.toContain("No measurements for this period.");
  expect(history.textContent).not.toContain("CPU usage");
});

it("requests the selected history period on demand", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: consumption(true),
  });
  const historyRequests = () => historyRequestUrls(ui.urls());
  expect(historyRequests()).toHaveLength(1);
  expect(historyRequests()[0]).toContain("step_seconds=60");

  await choose(ui.element, "Period", "6");
  expect(historyRequests()).toHaveLength(2);
  expect(historyRequests()[1]).toContain("step_seconds=300");
});

it("refreshes consumption history on demand beside the section", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: consumption(true),
  });
  const history = section(ui.element, "Consumption history")!;
  const historyRequests = () => historyRequestUrls(ui.urls());
  expect(historyRequests()).toHaveLength(1);
  expect(history.textContent).toContain("CPU usage");

  await click(history, "Refresh history");
  expect(historyRequests()).toHaveLength(2);
  expect(history.textContent).toContain("CPU usage");
});

it("keeps unavailable remote instances explicit and rejects another app's history", async () => {
  const current = consumption();
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: {
      ...current,
      instances: {
        [firstId]: current.instances[firstId],
        [secondId]: {
          zone_id: zone,
          operator_id: null,
          reason: "remote_or_unverified_zone",
          readings: [],
        },
      },
      totals: [
        { ...current.totals[0], cpu_millicores: { ...metric(0, true), missing_instances: 1 } },
      ],
    },
    [`${url}/history`]: { ...consumption(true), app_id: otherId },
  });
  expect(ui.table("Instances")).toContain("Unavailable · Remote or unverified zone");
  const remote = instanceRow(ui.element, `${secondId}-name`);
  const details = [...(remote?.querySelectorAll("details") ?? [])].find(
    (item) => item.querySelector("summary")?.textContent === "Technical details",
  );
  expect(details?.textContent).toContain("Operator ID");
  expect(details?.textContent).toContain("Unavailable");
  expect(ui.element.querySelector(".history-chart")).toBeNull();
  expect(ui.element.textContent).not.toContain("0.75 vCPU");
});

it("clears the previous developer's readings when the Portal changes subject", async () => {
  const ui = await start(`applications/${appId}`, {
    ...inventory,
    [url]: consumption(),
    [`${url}/history`]: consumption(true),
  });
  expect(ui.element.textContent).toContain("0.75 vCPU");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      input === "/api/auth/me"
        ? Response.json({ ...developer, subject: "another-provider" })
        : Response.json([]),
    ),
  );
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(ui.element.textContent).not.toContain("0.75 vCPU");
  expect(ui.element.textContent).not.toContain("Owner app");
});

const registered = { appId: "app-weather", name: "Weather", version: "1.0.0" };
const withRegistered = [...(answers[`${eam}/apps`] as unknown[]), registered];

it("registers a public application with provider metadata and a generated identifier", async () => {
  const ui = await start("applications", {
    [`${eam}/apps`]: withRegistered,
    [`POST ${eam}/apps`]: { appId: registered.appId },
  });
  await click(ui.element, "Register application");
  expect(ui.element.querySelector("h2")?.textContent).toBe("Register application");

  await type(ui.element, "Application name", "Weather");
  await type(ui.element, "Application Provider", "Acme_Edge");
  await type(ui.element, "Image path", "https://charts.example.com/weather:1.2.3");
  await type(ui.element, "CPU (vCPU)", "2");
  await type(ui.element, "Memory (GiB)", "4");
  await type(ui.element, "Component name", "web");
  await type(ui.element, "Interface ID", "http_if");
  await type(ui.element, "Port", "8080");
  await click(ui.element, "Register application");

  const post = ui.requests.find(
    (request) => request.method === "POST" && request.path === `${eam}/apps`,
  );
  expect(post?.body).toEqual({
    name: "Weather",
    version: "1.0.0",
    appProvider: "Acme_Edge",
    packageType: "HELM",
    appRepo: { type: "PUBLICREPO", imagePath: "https://charts.example.com/weather:1.2.3" },
    requiredResources: {
      infraKind: "kubernetes",
      isStandalone: true,
      applicationResources: {
        cpuPool: {
          numCPU: 2,
          memory: 4096,
          topology: { minNumberOfNodes: 1, minNodeCpu: 2, minNodeMemory: 4096 },
        },
      },
    },
    componentSpec: [
      {
        componentName: "web",
        networkInterfaces: [
          {
            interfaceId: "http_if",
            protocol: "TCP",
            port: 8080,
            visibilityType: "VISIBILITY_EXTERNAL",
          },
        ],
      },
    ],
  });
  expect(ui.element.textContent).toContain("Weather is registered");
  expect(ui.element.querySelector('a[href="#/applications/app-weather"]')).not.toBeNull();
  expect(ui.element.textContent).not.toContain("Acme_Edge is registered");

  await click(ui.element, "Finish");
  expect(ui.element.querySelector("h1")?.textContent).toBe("Applications");
  expect(ui.table("Applications")).toContain("Weather");
});

function allControls(root: HTMLElement, label: string) {
  return [...root.querySelectorAll("label")]
    .filter((element) => element.firstChild?.textContent?.trim() === label)
    .map((element) => element.querySelector("input, select, textarea") as HTMLInputElement);
}

async function fill(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("validates the form, keeps entered values, and registers multiple components with advanced resources", async () => {
  const ui = await start("applications", {
    [`POST ${eam}/apps`]: { appId: registered.appId },
  });
  await click(ui.element, "Register application");
  await type(ui.element, "Application name", "Weather");
  await click(ui.element, "Register application");

  expect(ui.element.textContent).toContain("Enter the Application Provider name.");
  expect(ui.element.textContent).toContain("Enter the public image path.");
  expect(control(ui.element, "Application name").value).toBe("Weather");
  expect(ui.requests.some((request) => request.method === "POST")).toBe(false);

  await type(ui.element, "Application Provider", "Acme_Edge");
  await type(ui.element, "Image path", "https://charts.example.com/weather:1.2.3");
  await type(ui.element, "CPU (vCPU)", "4");
  await type(ui.element, "Memory (GiB)", "8");
  await type(ui.element, "Additional storage (GB, optional)", "20");
  await type(ui.element, "Minimum nodes", "3");
  await type(ui.element, "CPU per node (vCPU)", "2");
  await type(ui.element, "Memory per node (GiB)", "4");

  await click(ui.element, "Add component");
  const names = allControls(ui.element, "Component name");
  expect(names).toHaveLength(2);
  await fill(names[0], "web");
  await fill(names[1], "worker");
  const interfaceIds = allControls(ui.element, "Interface ID");
  const ports = allControls(ui.element, "Port");
  await fill(interfaceIds[0], "http_if");
  await fill(interfaceIds[1], "worker_if");
  await fill(ports[0], "8080");
  await fill(ports[1], "9000");

  await click(ui.element, "Register application");
  const post = ui.requests.find(
    (request) => request.method === "POST" && request.path === `${eam}/apps`,
  );
  expect(post?.body).toMatchObject({
    requiredResources: {
      applicationResources: {
        cpuPool: {
          numCPU: 4,
          memory: 8192,
          topology: { minNumberOfNodes: 3, minNodeCpu: 2, minNodeMemory: 4096 },
        },
      },
      additionalStorage: "20GB",
    },
    componentSpec: [
      {
        componentName: "web",
        networkInterfaces: [{ interfaceId: "http_if", port: 8080 }],
      },
      {
        componentName: "worker",
        networkInterfaces: [{ interfaceId: "worker_if", port: 9000 }],
      },
    ],
  });
});

it("removes added components and interfaces before registering", async () => {
  const ui = await start("applications", {
    [`POST ${eam}/apps`]: { appId: registered.appId },
  });
  await click(ui.element, "Register application");
  await click(ui.element, "Add component");
  await click(ui.element, "Add interface");
  expect(allControls(ui.element, "Component name")).toHaveLength(2);
  expect(allControls(ui.element, "Interface ID")).toHaveLength(3);
  await click(ui.element, "Remove interface");
  await click(ui.element, "Remove component");
  expect(allControls(ui.element, "Component name")).toHaveLength(1);
  expect(allControls(ui.element, "Interface ID")).toHaveLength(1);
});

async function registerMinimal(root: HTMLElement) {
  await click(root, "Register application");
  await type(root, "Application name", "Weather");
  await type(root, "Application Provider", "Acme_Edge");
  await type(root, "Image path", "https://charts.example.com/weather:1.2.3");
  await type(root, "CPU (vCPU)", "2");
  await type(root, "Memory (GiB)", "4");
  await type(root, "Component name", "web");
  await type(root, "Interface ID", "http_if");
  await type(root, "Port", "8080");
  await click(root, "Register application");
}

async function check(root: HTMLElement, label: string) {
  const input = [...root.querySelectorAll("label")]
    .find((element) => element.textContent?.trim() === label)
    ?.querySelector('input[type="checkbox"]');
  if (!input) throw new Error(`Missing checkbox: ${label}`);
  await act(async () => (input as HTMLInputElement).click());
}

it("deploys a just-registered Application to one Zone as an Instance", async () => {
  const ui = await start("applications", {
    [`POST ${eam}/apps`]: { appId: registered.appId },
    [`POST ${eam}/appinstances`]: { appInstanceId: "in-weather" },
  });
  await registerMinimal(ui.element);
  expect(
    ui.requests.some(
      (request) => request.method === "POST" && request.path === `${eam}/appinstances`,
    ),
  ).toBe(false);

  await click(ui.element, "Deploy");
  await check(ui.element, "Aveiro");
  await click(ui.element, "Deploy");

  const post = ui.requests.find(
    (request) => request.method === "POST" && request.path === `${eam}/appinstances`,
  );
  expect(post?.body).toMatchObject({ appId: "app-weather", edgeCloudZoneId: "zone-a" });
  expect(typeof (post?.body as { name?: unknown }).name).toBe("string");
  expect(ui.element.textContent).toContain("Instance request accepted for Aveiro.");
  expect(ui.element.textContent).toContain("Instances are starting.");
  expect(
    ui.requests.some(
      (request) => request.method === "POST" && request.path === `${eam}/deployments`,
    ),
  ).toBe(false);
});

it("shows and copies the access endpoint returned with an Instance", async () => {
  const ui = await start("applications/app-video", {
    [`${eam}/appinstances`]: [
      {
        ...instance("in-1", "app-video", "zone-a", "ready"),
        componentEndpointInfo: [
          { interfaceId: "http", accessPoints: { port: 31291, fqdn: "172.18.0.2" } },
        ],
      },
      instance("in-2", "app-video", "zone-b", "failed"),
    ],
  });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  expect(ui.element.textContent).toContain("http: 172.18.0.2:31291");
  await click(ui.element, "Copy endpoint 172.18.0.2:31291");
  expect(writeText).toHaveBeenCalledWith("172.18.0.2:31291");
});

it("shows an access endpoint returned directly by the single-Zone deployment request", async () => {
  const ui = await start("applications", {
    [`POST ${eam}/apps`]: { appId: registered.appId },
    [`POST ${eam}/appinstances`]: {
      appInstanceId: "in-weather",
      componentEndpointInfo: [
        { interfaceId: "http", accessPoints: { port: 31291, ipv4Addresses: ["192.0.2.9"] } },
      ],
    },
  });
  await registerMinimal(ui.element);
  await click(ui.element, "Deploy");
  await check(ui.element, "Aveiro");
  await click(ui.element, "Deploy");

  expect(ui.element.textContent).toContain("Access endpoints");
  expect(ui.element.textContent).toContain("http: 192.0.2.9:31291");
  expect(ui.element.textContent).not.toContain("Instances are starting.");
});

it("terminates a standalone Instance only after confirmation and keeps it visible while pending", async () => {
  const ui = await start("applications/app-shop", {
    [`DELETE ${eam}/appinstances/in-3`]: 202,
  });

  await click(ui.element, "Terminate Instance");
  expect(ui.element.textContent).toContain("Terminate in-3-name? The workload will stop.");
  await click(ui.element, "Confirm terminate instance");

  expect(ui.requests).toContainEqual({
    method: "DELETE",
    path: `${eam}/appinstances/in-3`,
    body: null,
  });
  expect(ui.element.textContent).toContain(
    "Termination requested. This Instance remains listed until OEG confirms it is gone.",
  );
  expect(ui.element.textContent).toContain("in-3-name");
});

it("terminates a multi-Zone Deployment as a unit, not its member Instances individually", async () => {
  const ui = await start("applications/app-video", {
    [`${eam}/deployments`]: [
      {
        appDeploymentId: "dep-1",
        appDeploymentName: "video-deployment",
        appId: "app-video",
        edgeCloudZones: ["zone-a", "zone-b"],
        appInstances: ["in-1", "in-2"],
      },
    ],
    [`DELETE ${eam}/deployments/dep-1`]: 202,
  });

  expect(ui.element.textContent).toContain("Terminate with video-deployment");
  expect(ui.element.querySelectorAll("button")).not.toHaveLength(0);
  expect(
    [...ui.element.querySelectorAll("button")].some((button) =>
      button.textContent?.includes("Terminate Instance"),
    ),
  ).toBe(false);
  await click(ui.element, "Terminate Deployment");
  await click(ui.element, "Confirm terminate deployment");

  expect(ui.requests).toContainEqual({
    method: "DELETE",
    path: `${eam}/deployments/dep-1`,
    body: null,
  });
  expect(ui.element.textContent).toContain(
    "Termination requested. This Deployment remains listed until OEG confirms it is gone.",
  );
});

it("allows Application unregistration only after all workloads are gone", async () => {
  const blocked = await start("applications/app-shop");
  const unregister = [...blocked.element.querySelectorAll("button")].find(
    (button) => button.textContent === "Unregister Application",
  );
  expect(unregister?.disabled).toBe(true);
  expect(blocked.element.textContent).toContain("wait until they are no longer listed");

  const available = await start("applications/app-shop", {
    [`${eam}/appinstances`]: [],
    [`${eam}/deployments`]: [],
    [`DELETE ${eam}/apps/app-shop`]: 204,
  });
  const readyButton = [...available.element.querySelectorAll("button")].find(
    (button) => button.textContent === "Unregister Application",
  );
  expect(readyButton?.disabled).toBe(false);
  await click(available.element, "Unregister Application");
  await click(available.element, "Confirm unregister application");
  expect(available.requests).toContainEqual({
    method: "DELETE",
    path: `${eam}/apps/app-shop`,
    body: null,
  });
  expect(available.element.textContent).toContain("Unregistration requested.");
});

it("keeps recent operations visible when no Application registrations remain", async () => {
  const ui = await start("applications", {
    [`${eam}/apps`]: [],
    [`${eam}/appinstances`]: [],
    [`${eam}/deployments`]: [],
  });

  expect(ui.element.textContent).toContain("You have no applications registered yet.");
  expect(ui.element.textContent).toContain("Recent operations");
  expect(ui.element.textContent).toContain("Video");
});

it("deploys an existing Application to several Zones as one Deployment", async () => {
  const ui = await start("applications/app-video", {
    [`POST ${eam}/deployments`]: { appDeploymentId: "dep-1" },
  });
  await click(ui.element, "Deploy");
  await check(ui.element, "Aveiro");
  await check(ui.element, "Porto");
  await click(ui.element, "Deploy");

  const post = ui.requests.find(
    (request) => request.method === "POST" && request.path === `${eam}/deployments`,
  );
  expect(post?.body).toMatchObject({
    appId: "app-video",
    edgeCloudZones: ["zone-a", "zone-b"],
  });
  expect(typeof (post?.body as { appDeploymentName?: unknown }).appDeploymentName).toBe("string");
  expect(ui.element.textContent).toContain("Deployment request accepted for Aveiro, Porto.");
  expect(
    ui.requests.some(
      (request) => request.method === "POST" && request.path === `${eam}/appinstances`,
    ),
  ).toBe(false);
});

it("tells equal Zone names apart and leaves inactive Zones out", async () => {
  const ui = await start("applications/app-video", {
    [`${eam}/edge-cloud-zones`]: [
      {
        edgeCloudZoneId: "zone-a",
        edgeCloudZoneName: "Aveiro",
        edgeCloudProvider: "Operator A",
        edgeCloudRegion: "Lisbon",
        edgeCloudZoneStatus: "active",
      },
      {
        edgeCloudZoneId: "zone-b",
        edgeCloudZoneName: "Aveiro",
        edgeCloudProvider: "Operator B",
        edgeCloudRegion: "Porto",
        edgeCloudZoneStatus: "active",
      },
      {
        edgeCloudZoneId: "zone-c",
        edgeCloudZoneName: "Braga",
        edgeCloudProvider: "Operator C",
        edgeCloudZoneStatus: "inactive",
      },
      {
        edgeCloudZoneId: "zone-d",
        edgeCloudZoneName: "Evora",
        edgeCloudProvider: "Operator D",
      },
    ],
  });
  await click(ui.element, "Deploy");
  expect(ui.element.textContent).toContain("Aveiro — Operator A · Lisbon");
  expect(ui.element.textContent).toContain("Aveiro — Operator B · Porto");
  expect(ui.element.textContent).not.toContain("Braga");
  expect(ui.element.textContent).not.toContain("Evora");
});

it("explains an unconfirmed deployment without leaving the form", async () => {
  const ui = await start("applications/app-video", {
    [`POST ${eam}/deployments`]: 409,
  });
  await click(ui.element, "Deploy");
  await check(ui.element, "Aveiro");
  await check(ui.element, "Porto");
  await click(ui.element, "Deploy");
  expect(ui.element.textContent).toContain(
    "This Application is already deployed in the selected Zones. Choose different Zones.",
  );
  expect(ui.element.querySelector('input[type="checkbox"]')).not.toBeNull();
});

it("says when no active Zone is available and keeps the Application registered", async () => {
  const ui = await start("applications/app-video", {
    [`${eam}/edge-cloud-zones`]: [
      {
        edgeCloudZoneId: "zone-c",
        edgeCloudZoneName: "Braga",
        edgeCloudZoneStatus: "inactive",
      },
    ],
  });
  await click(ui.element, "Deploy");
  expect(ui.element.textContent).toContain("No active Zones are available right now.");
  expect(ui.element.querySelector('input[type="checkbox"]')).toBeNull();
  expect(ui.element.querySelector("h1")?.textContent).toBe("Video");
});

it("explains a failed Zone load separately from a successful empty Zone list", async () => {
  const ui = await start("applications", {
    [`${eam}/edge-cloud-zones`]: 503,
    [`POST ${eam}/apps`]: { appId: registered.appId },
  });
  await registerMinimal(ui.element);
  await click(ui.element, "Deploy");
  expect(ui.element.textContent).toContain("The Zone list could not be loaded.");
  expect(ui.element.textContent).not.toContain("No active Zones are available");
});

it("explains a partial Deployment without implying a rollback", async () => {
  const partial = operation("op-3", "deploy", "PARTIALLY_COMPLETED", null);
  const ui = await start("applications/app-video", {
    [`${developerApi}/operations`]: [
      ...(answers[`${developerApi}/operations`] as unknown[]),
      partial,
    ],
  });
  expect(ui.element.textContent).toContain(
    "Some Instances of this Deployment could not be started. Instances that did start remain running; nothing was rolled back.",
  );
});

it("explains a rejected registration and keeps the entered values", async () => {
  const ui = await start("applications", { [`POST ${eam}/apps`]: 409 });
  await registerMinimal(ui.element);
  expect(ui.element.textContent).toContain(
    "An Application with these details already exists. Change the name or version and try again.",
  );
  expect(control(ui.element, "Application name").value).toBe("Weather");
  expect(ui.element.textContent).not.toContain("Weather is registered");
});

it("lists notifications that were not delivered, with a plain reason", async () => {
  const { table, urls } = await start("applications");
  const failures = table("Failed notifications") ?? "";
  expect(failures).toContain("Your endpoint answered HTTP 503.");
  expect(failures).toContain("Not sent: the token for your endpoint has expired.");
  expect(failures).toContain("Time not recorded");
  expect(failures).toContain("Attempt 2");
  expect(failures).toContain("https://hooks.example/notify");
  expect(failures).toContain("Application status");
  expect(failures).toContain("Deployment 9f1c6a2e");
  const request = urls().find((url) => url.includes("/notification-failures?"));
  expect(request).toMatch(/since=\d{4}-\d{2}-\d{2}T.*&limit=50/);
});

it("filters failed notifications by application and shows them on the application page", async () => {
  const filtered = await start("applications?app=app-shop");
  expect(filtered.table("Failed notifications")).toContain("token for your endpoint has expired");
  expect(filtered.table("Failed notifications")).not.toContain("HTTP 503");
  await filtered.unmount();
  const detail = await start("applications/app-video");
  const failures = detail.table("Failed notifications") ?? "";
  expect(failures).toContain("HTTP 503");
  expect(failures).not.toContain("expired");
  expect(
    detail.element.querySelector('[aria-label="Failed notifications"] th[scope="col"]'),
  ).not.toBeNull();
  expect(failures).not.toContain("Video");
});

it("says so when every notification was delivered", async () => {
  const { element, table } = await start("applications", {
    [`${developerApi}/notification-failures`]: [],
  });
  expect(table("Failed notifications")).toBeNull();
  expect(element.textContent).toContain("Every notification was delivered.");
});

it.each([503, 404])(
  "keeps the page when failed notifications cannot be loaded (HTTP %i)",
  async (status) => {
    const { element, table } = await start("applications", {
      [`${developerApi}/notification-failures`]: status,
    });
    expect(table("Applications")).toContain("Video");
    expect(table("Recent operations")).not.toBeNull();
    expect(element.textContent).toContain("Failed notifications could not be loaded.");
  },
);

it("rejects failed notifications with an unknown reason", async () => {
  const { element } = await start("applications", {
    [`${developerApi}/notification-failures`]: [
      notification("nf-9", null, null, { reason: "something" }),
    ],
  });
  expect(element.textContent).toContain("Failed notifications could not be loaded.");
});

const usagePath = `${developerApi}/usage-subscriptions`;

async function fillUsageForm(root: HTMLElement, label: string, value: string) {
  const field = [...root.querySelectorAll("label")]
    .find((item) => item.textContent?.trim().startsWith(label))
    ?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
  if (!field) throw new Error(`Missing field: ${label}`);
  const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype.prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(
      new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  });
}

function usageStore(initial: unknown[]) {
  const store = [...initial];
  return {
    store,
    replies: {
      [usagePath]: (init?: RequestInit) => {
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          const created = subscription({
            ...body,
            subscription_id: "7e1d2c3b-4a5f-4e6d-8c7b-9a0b1c2d3e4f",
            level: "unknown",
            last_value: null,
            last_checked_at: null,
            last_notification: null,
          });
          store.push(created);
          return Response.json(created, { status: 201 });
        }
        return Response.json(store);
      },
      [`${usagePath}/${subscriptionId}`]: (init?: RequestInit) => {
        if (init?.method !== "DELETE") return new Response(null, { status: 405 });
        store.splice(0, store.length, ...store.filter((item) => item !== initial[0]));
        return new Response(null, { status: 204 });
      },
    },
  };
}

it("shows the application's usage notifications with the level and a failed delivery", async () => {
  const other = subscription({
    subscription_id: "8f2e3d4c-5b6a-4f7e-9d8c-0b1a2c3d4e5f",
    app_id: "app-shop",
    sink: "https://hooks.example/shop",
  });
  const { table, element } = await start("applications/app-video", {
    [usagePath]: [subscription(), other],
  });
  const usage = table("Usage notifications") ?? "";
  expect(usage).toContain("CPU above 1.5 cores");
  expect(usage).toContain("https://hooks.example/usage");
  expect(usage).toContain("Above the limit");
  expect(usage).toContain("Last read 2.1 cores");
  expect(usage).toContain("Not delivered");
  expect(usage).toContain("HTTP 503");
  expect(usage).not.toContain("hooks.example/shop");
  expect(element.querySelector('form[aria-label="Add a usage notification"]')).not.toBeNull();
});

it("adds a usage notification in the developer's units", async () => {
  const { store, replies } = usageStore([]);
  const { element, table, calls } = await start("applications/app-video", replies);
  expect(element.textContent).toContain("No usage notifications for this application yet.");
  const form = element.querySelector<HTMLFormElement>(
    'form[aria-label="Add a usage notification"]',
  )!;
  await fillUsageForm(form, "Resource", "memory_bytes");
  await fillUsageForm(form, "Limit", "512");
  await fillUsageForm(form, "Your endpoint", "https://hooks.example/memory");
  await click(form, "Add notification");
  await act(async () => {});
  const post = calls().find((call) => call.init?.method === "POST");
  expect(post?.url).toBe(usagePath);
  expect(JSON.parse(String(post?.init?.body))).toEqual({
    app_id: "app-video",
    metric: "memory_bytes",
    threshold: 512 * 1024 * 1024,
    sink: "https://hooks.example/memory",
  });
  expect(store).toHaveLength(1);
  expect(form.textContent).toContain("You will be notified when memory goes above 512 MiB.");
  expect(table("Usage notifications")).toContain("Memory above 512 MiB");
  expect(table("Usage notifications")).toContain("Not measured yet");
  expect(table("Usage notifications")).toContain("None yet");
});

it("checks the limit and endpoint before asking the platform", async () => {
  const { element, calls } = await start("applications/app-video");
  const form = element.querySelector<HTMLFormElement>(
    'form[aria-label="Add a usage notification"]',
  )!;
  await fillUsageForm(form, "Limit", "0");
  await fillUsageForm(form, "Your endpoint", "https://hooks.example/cpu");
  await click(form, "Add notification");
  expect(form.textContent).toContain("Enter a limit greater than zero.");
  await fillUsageForm(form, "Limit", "2");
  await fillUsageForm(form, "Your endpoint", "http://hooks.example/cpu");
  await click(form, "Add notification");
  expect(form.textContent).toContain("The endpoint must be an https:// URL.");
  expect(calls().some((call) => call.init?.method === "POST")).toBe(false);
});

it.each([
  [409, "maximum number of usage notifications"],
  [422, "did not accept these values"],
  [403, "not allowed to manage notifications"],
])("explains a refused usage notification (HTTP %i)", async (status, message) => {
  const { element } = await start("applications/app-video", {
    [usagePath]: (init?: RequestInit) =>
      init?.method === "POST" ? new Response(null, { status }) : Response.json([]),
  });
  const form = element.querySelector<HTMLFormElement>(
    'form[aria-label="Add a usage notification"]',
  )!;
  await fillUsageForm(form, "Limit", "1");
  await fillUsageForm(form, "Your endpoint", "https://hooks.example/cpu");
  await click(form, "Add notification");
  await act(async () => {});
  expect(form.textContent).toContain(message);
});

it("removes a usage notification after confirmation", async () => {
  const { store, replies } = usageStore([subscription()]);
  const { element, table, calls } = await start("applications/app-video", replies);
  const section = element.querySelector<HTMLElement>(
    '[aria-labelledby="usage-notifications-title"]',
  )!;
  await click(section, "Remove CPU above 1.5 cores");
  await click(section, "Cancel");
  expect(calls().some((call) => call.init?.method === "DELETE")).toBe(false);
  await click(section, "Remove CPU above 1.5 cores");
  await click(section, "Confirm remove");
  await act(async () => {});
  const removal = calls().find((call) => call.init?.method === "DELETE");
  expect(removal?.url).toBe(`${usagePath}/${subscriptionId}`);
  expect(store).toHaveLength(0);
  expect(table("Usage notifications")).toBeNull();
  expect(element.textContent).toContain("No usage notifications for this application yet.");
});

it("keeps the application page when usage notifications cannot be loaded", async () => {
  const { element, table } = await start("applications/app-video", { [usagePath]: 503 });
  expect(table("Instances")).toContain("Operator A");
  expect(element.textContent).toContain("Usage notifications could not be loaded.");
  expect(element.querySelector('form[aria-label="Add a usage notification"]')).toBeNull();
});

it("rejects usage notifications with an unknown metric", async () => {
  const { element } = await start("applications/app-video", {
    [usagePath]: [subscription({ metric: "disk" })],
  });
  expect(element.textContent).toContain("Usage notifications could not be loaded.");
});
