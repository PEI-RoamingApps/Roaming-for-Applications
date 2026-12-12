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
    if (path in answers) return Response.json(reply ?? answers[path]);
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
  expect(only.links).toEqual(["Overview", "Zones", "Federation", "History"]);
  expect(only.element.querySelector("h1")?.textContent).toBe("Infrastructure Overview");
  expect(only.paths().some((path) => path.startsWith(eam))).toBe(false);
  await only.unmount();
  const both = await start("applications", {
    user: { ...operator, roles: ["operator", "app-provider"] },
  });
  expect(both.links).toEqual(["Overview", "Zones", "Federation", "History", "Applications"]);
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
