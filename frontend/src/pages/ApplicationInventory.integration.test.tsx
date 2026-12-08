// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { inventoryUsage, registrationId } from "../test/applicationInventoryFixtures";
import { mount } from "../test/mount";
import { localZone, operator, scope } from "../test/monitoringFixtures";

const prefix = "/api/oeg/platform/v1/monitoring";

async function start(path: string) {
  window.history.replaceState(null, "", `/#/${path}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      switch (String(url)) {
        case "/api/auth/me":
          return Response.json(operator);
        case `${prefix}/zones`:
          return Response.json(scope);
        case `${prefix}/operator/resource-usage`:
          return Response.json(inventoryUsage);
        case `${prefix}/zones/${localZone}/resource-usage`:
          return Response.json({ ...inventoryUsage, dimension: "zone", dimension_id: localZone });
        default:
          return new Response(null, { status: 503 });
      }
    }),
  );
  const ui = mount();
  await ui.render(
    <SessionGuard>
      <App />
    </SessionGuard>,
  );
  return ui.element;
}

async function select(root: HTMLElement, label: string, value: string) {
  const select = [...root.querySelectorAll("label")]
    .find((element) => element.firstChild?.textContent?.trim() === label)
    ?.querySelector("select");
  if (!select) throw new Error(`Missing ${label}`);
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("shows distinct instances, safe inventory labels, and per-metric coverage in the live Overview", async () => {
  const overview = await start("");
  const card = (name: string) =>
    [...overview.querySelectorAll("article")]
      .find((article) => article.querySelector("h3")?.textContent === name)
      ?.querySelector(".metric-value")?.textContent;
  expect(card("Monitored inventory groups")).toBe("2");
  expect(card("Monitored service instances")).toBe("3");
  expect(card("Confirmed incoming federated instances")).toBe("1");
  const groups = overview.querySelector('[aria-label="Application resource usage table"]');
  expect(groups?.textContent).toContain("Video Analytics");
  expect(groups?.textContent).toContain("Application registration · 2.0");
  expect(groups?.textContent).toContain("Service specification · 2.0");
  expect(groups?.textContent).toContain("2/3 workloads complete · 2 measured");
  expect(groups?.textContent).toContain("0/3 workloads complete · 1 measured");
  expect(groups?.textContent).not.toContain("of local usage");
  expect(
    [...groups!.querySelectorAll("details")].some((item) =>
      item.textContent?.includes(registrationId),
    ),
  ).toBe(true);
});

it("searches, filters and sorts named live zone workloads while preserving missing and zero samples", async () => {
  const root = await start(`zones/${localZone}`);
  const workloads = root.querySelector<HTMLElement>('[aria-labelledby="workloads-title"]')!;
  const rows = () => [...workloads.querySelectorAll("tbody tr")];
  const names = () => rows().map((row) => row.querySelector("th div")?.textContent);
  expect(names()).toEqual(["Web tier", "Batch worker", "Web tier", "Stream worker"]);
  expect(workloads.textContent).toContain("video-eu-1");
  expect(workloads.textContent).toContain("Provider video-provider");
  expect(workloads.textContent).toContain("Service degraded");
  expect(workloads.textContent).toContain("Partner operator-peer");
  expect(rows()[0].textContent).toContain("0 B");
  expect(rows()[0].textContent).toContain("Verified reading");
  expect(rows()[3].textContent).toContain("No sample");

  await select(workloads, "Sort workloads", "cpu_millicores");
  expect(names()[0]).toBe("Batch worker");
  await select(workloads, "Origin", "incoming_federated");
  expect(names()).toEqual(["Stream worker"]);
  await select(workloads, "Service state", "active");
  expect(workloads.textContent).toContain("No workloads match these filters.");
  await select(workloads, "Origin", "");
  const search = workloads.querySelector<HTMLInputElement>("input[type=search]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      search,
      "VIDEO-EU-2",
    );
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(names()).toEqual(["Web tier"]);
  expect(rows()[0].querySelector("details")?.textContent).toContain(registrationId);
});
