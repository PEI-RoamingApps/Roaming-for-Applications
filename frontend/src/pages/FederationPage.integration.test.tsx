// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { summarizeIncomingFederation } from "../lib/federationMonitoring";
import { parseFederationInventory } from "../lib/monitoringValidation";
import { inventoryUsage } from "../test/applicationInventoryFixtures";
import { click, mount } from "../test/mount";
import { observedAt, operator, scope, usage } from "../test/monitoringFixtures";
import type { CurrentUsage, FederationMonitoringInventory } from "../types/monitoringApi";

const partnerId = "c170f234-10d7-460c-abc2-a4ef56510c44";
const partner = { id: partnerId, name: "Peer North", mcc_mnc: "268-01", status: "active" } as const;
const outgoing = {
  service_instance_id: "8a041318-6513-4fdb-bf8b-1da51d279b68",
  service_specification_id: "7455a85c-698b-496f-884a-a3f1275645a5",
  zone_id: "1df48b27-598b-42f9-8121-f5dbb4de46cf",
  partner_op_id: partnerId,
  app_provider_id: "outgoing-provider",
  state: "active",
  created_at: observedAt,
  updated_at: observedAt,
  terminated_at: null,
} as const;
const federation: FederationMonitoringInventory = {
  provider_id: scope.provider_id,
  partners: [partner],
  partners_complete: true,
  outgoing: [outgoing],
  outgoing_complete: false,
  outgoing_conflicts: 1,
};
const inbound = inventoryUsage.workloads[3];
const row = {
  ...inbound,
  inventory: { ...inbound.inventory!, app_provider_id: partnerId, federation_partner_ref: "26801" },
};
const current: CurrentUsage = {
  ...inventoryUsage,
  workloads: [
    { ...row, sample: usage.workloads[0].sample },
    {
      ...row,
      capability_instance_id: usage.workloads[1].capability_instance_id,
      sample: usage.workloads[1].sample,
    },
    { ...inventoryUsage.workloads[2], inventory: null },
  ],
};

it("resolves incoming only with matching provider UUID and MCC/MNC and deduplicates capabilities", () => {
  const match = summarizeIncomingFederation(
    { ...current, workloads: [...current.workloads, current.workloads[0]] },
    federation,
  );
  expect(match.incoming).toHaveLength(1);
  expect(match.unknown).toHaveLength(1);
  expect(match.usageByPartner[0]).toMatchObject({ partner, instances: 1 });
  expect(match.usageByPartner[0].workloads).toHaveLength(2);
  const conflict = summarizeIncomingFederation(current, {
    ...federation,
    partners: [{ ...partner, mcc_mnc: "268-02" }],
  });
  expect(conflict.incoming[0]).toMatchObject({ issue: "Partner UUID and MCC/MNC conflict" });
  expect(conflict.usageByPartner).toEqual([]);
  const unavailable = summarizeIncomingFederation(current, null);
  expect(unavailable.incoming[0].issue).toBe("Partner registry unavailable");
});

it("validates lifecycle, partial partner references and duplicate outgoing identities", () => {
  expect(parseFederationInventory(federation)).toEqual(federation);
  expect(() => parseFederationInventory({ ...federation, outgoing: [outgoing, outgoing] })).toThrow(
    "duplicate",
  );
  expect(() =>
    parseFederationInventory({
      ...federation,
      outgoing: [{ ...outgoing, state: "terminated" }],
    }),
  ).toThrow("lifecycle");
  expect(() => parseFederationInventory({ ...federation, partners: [] })).toThrow("missing");
  expect(
    parseFederationInventory({ ...federation, partners: [], partners_complete: false }).outgoing,
  ).toHaveLength(1);
});

async function start(route: string, initial: FederationMonitoringInventory | null) {
  window.history.replaceState(null, "", `/#/${route}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  let reply = initial;
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    switch (String(url)) {
      case "/api/auth/me":
        return Response.json(operator);
      case "/api/oeg/platform/v1/monitoring/zones":
        return Response.json(scope);
      case "/api/oeg/platform/v1/monitoring/operator/resource-usage":
        return Response.json(current);
      case "/api/oeg/platform/v1/monitoring/federation":
        return reply ? Response.json(reply) : new Response(null, { status: 503 });
      default:
        return new Response(null, { status: 503 });
    }
  });
  vi.stubGlobal("fetch", fetchMock);
  const ui = mount();
  await ui.render(
    <SessionGuard>
      <App />
    </SessionGuard>,
  );
  return {
    ...ui,
    fetchMock,
    setReply: (next: FederationMonitoringInventory | null) => {
      reply = next;
    },
  };
}

it("renders registry status, outgoing lifecycle, local usage and partial coverage", async () => {
  const { element, fetchMock } = await start("federation", federation);
  expect(element.textContent).toContain("Federation Monitoring");
  expect(element.textContent).toContain("Federation inventory is partial");
  expect(element.textContent).toContain("Confirmed outgoing active instancesAt least 1");
  expect(element.textContent).toContain("Confirmed incoming monitored instancesAt least 1");
  expect(element.textContent).toContain("1 monitored service instance with unknown");
  const registry = element.querySelector('[aria-label="Registered partners"]');
  expect(registry?.textContent).toContain("Peer North");
  expect(registry?.textContent).toContain("268-01");
  const inboundUsage = element.querySelector('[aria-label="Local usage by incoming partner"]');
  expect(inboundUsage?.textContent).toContain("0 B");
  expect(inboundUsage?.textContent).toContain("0/2 workloads complete · 1 measured");
  expect(element.querySelector('[aria-label="Outgoing instances"]')?.textContent).toContain(
    outgoing.service_instance_id,
  );
  expect(
    fetchMock.mock.calls.find(([url]) => String(url).endsWith("/federation"))?.[1]?.signal,
  ).toBeInstanceOf(AbortSignal);
});

it("distinguishes confirmed empty data from unavailable data during refresh", async () => {
  const empty = {
    ...federation,
    partners: [],
    outgoing: [],
    outgoing_complete: true,
    outgoing_conflicts: 0,
  };
  const ui = await start("federation", empty);
  expect(ui.element.textContent).toContain("Confirmed outgoing active instances0");
  expect(ui.element.textContent).toContain("No registered partners.");
  ui.setReply(null);
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("Confirmed outgoing active instancesUnavailable");
  expect(ui.element.textContent).toContain("Partner registry unavailable.");
  expect(ui.element.textContent).toContain("Partner registry unavailable");
});

it("keeps Overview and its operator usage available during an FM failure", async () => {
  const { element } = await start("", null);
  expect(element.textContent).toContain("Infrastructure Overview");
  expect(element.textContent).toContain("Monitored service instances");
  expect(element.textContent).toContain("Confirmed outgoing active instancesUnavailable");
  expect(element.querySelector('a[href="#/federation"]')).not.toBeNull();
});
