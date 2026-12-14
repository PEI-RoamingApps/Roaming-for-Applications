// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { mount } from "../test/mount";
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
    { edgeCloudZoneId: "zone-a", edgeCloudZoneName: "Aveiro", edgeCloudProvider: "Operator A" },
    { edgeCloudZoneId: "zone-b", edgeCloudZoneName: "Porto", edgeCloudProvider: "Operator B" },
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
};

async function start(
  hash: string,
  { user = developer, ...replies }: { user?: typeof operator; [path: string]: unknown } = {},
) {
  window.history.replaceState(null, "", `/#/${hash}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const path = String(url).split("?")[0];
    const reply = replies[path];
    if (typeof reply === "number") return new Response(null, { status: reply });
    if (path === "/api/auth/me") return Response.json(user);
    if (path.endsWith("/monitoring/zones")) return Response.json(scope);
    if (path.endsWith("/monitoring/operator/resource-usage")) return Response.json(usage);
    if (path in answers || reply !== undefined) return Response.json(reply ?? answers[path]);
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
  return { ...ui, links, table, paths: () => fetchMock.mock.calls.map(([url]) => String(url)) };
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

it("filters by operator, keeps the filter in the address, and resets it", async () => {
  const { element, table } = await start("applications?operator=Operator+B");
  expect(table("Applications")).toContain("Video");
  expect(table("Applications")).not.toContain("Shop");
  expect(element.textContent).toContain("1 of 2 applications");
  expect(
    element.querySelector('a[href="#/applications/app-video?operator=Operator+B"]'),
  ).not.toBeNull();
  const reset = [...element.querySelectorAll("button")].find(
    (button) => button.textContent === "Reset filters",
  );
  await act(async () => reset?.click());
  expect(window.location.hash).toBe("#/applications");
  expect(table("Applications")).toContain("Shop");
});

it("shows one application with its instances on each operator", async () => {
  const { element, table } = await start("applications/app-video");
  expect(element.querySelector("h1")?.textContent).toBe("Video");
  expect(table("Instances")).toContain("Operator A");
  expect(table("Instances")).toContain("Operator B");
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

it("lists notifications that were not delivered, with a plain reason", async () => {
  const { table, paths } = await start("applications");
  const failures = table("Failed notifications") ?? "";
  expect(failures).toContain("Your endpoint answered HTTP 503.");
  expect(failures).toContain("Not sent: the token for your endpoint has expired.");
  expect(failures).toContain("Time not recorded");
  expect(failures).toContain("Attempt 2");
  expect(failures).toContain("https://hooks.example/notify");
  expect(failures).toContain("Application status");
  expect(failures).toContain("Deployment 9f1c6a2e");
  const request = paths().find((path) => path.includes("/notification-failures?"));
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
