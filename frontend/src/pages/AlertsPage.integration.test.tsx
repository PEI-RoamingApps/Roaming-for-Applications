// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { parseAlert, sortOpenAlerts, type OperatorAlert } from "../lib/alertsApi";
import { click, deferred, mount } from "../test/mount";
import { operator, scope } from "../test/monitoringFixtures";

const developer = { ...operator, username: "dev", roles: ["app-provider"] };

const prefix = "/api/oeg/platform/v1";
const partnerId = "c170f234-10d7-460c-abc2-a4ef56510c44";
const ids = {
  partner: "0b6b1d0e-5c2a-4a43-9d47-0a8b8f0e1c01",
  slow: "0b6b1d0e-5c2a-4a43-9d47-0a8b8f0e1c02",
  acked: "0b6b1d0e-5c2a-4a43-9d47-0a8b8f0e1c03",
  closed: "0b6b1d0e-5c2a-4a43-9d47-0a8b8f0e1c04",
};

function alert(overrides: Partial<OperatorAlert>): OperatorAlert {
  return {
    alert_id: ids.partner,
    kind: "partner_unavailable",
    severity: "critical",
    status: "active",
    title: "Federation partner Peer North is unavailable",
    detail: "status failed · HTTP 503",
    tenant_id: null,
    app_provider_id: null,
    operation_id: null,
    resource_id: null,
    partner_id: partnerId,
    context: { federation_context_id: "fed-ctx-1" },
    occurrences: 3,
    first_seen_at: "2026-12-13T09:00:00Z",
    last_seen_at: "2026-12-13T09:10:00Z",
    acknowledged_at: null,
    acknowledged_by: null,
    resolved_at: null,
    ...overrides,
  };
}

const partnerDown = alert({});
const slow = alert({
  alert_id: ids.slow,
  kind: "operation_slow",
  severity: "warning",
  title: "Deployment is taking longer than expected",
  detail: "in progress for 12 min",
  partner_id: null,
  operation_id: "9f1c6a2e-1111-4c3b-8d7e-2a1b3c4d5e6f",
  app_provider_id: "provider-a",
  context: {},
  occurrences: 1,
  last_seen_at: "2026-12-13T09:20:00Z",
});
const acked = alert({
  alert_id: ids.acked,
  status: "acknowledged",
  title: "Instance failed",
  kind: "instance_failed",
  partner_id: null,
  resource_id: "inst-7",
  context: {},
  acknowledged_at: "2026-12-13T09:30:00Z",
  acknowledged_by: "ops-1",
  last_seen_at: "2026-12-13T09:40:00Z",
});
const closed = alert({
  alert_id: ids.closed,
  status: "resolved",
  resolved_at: "2026-12-12T08:00:00Z",
});

type Backend = {
  open?: () => Response | Promise<Response>;
  action?: (url: string) => Response | Promise<Response>;
  user?: unknown;
};

async function start(backend: Backend = {}, route = "alerts") {
  window.history.replaceState(null, "", `/#/${route}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const fetchMock = vi.fn<typeof fetch>(async (url, options) => {
    const request = `${options?.method ?? "GET"} ${String(url)}`;
    if (request.startsWith(`POST ${prefix}/alerts/`)) return backend.action!(String(url));
    switch (request) {
      case "GET /api/auth/me":
        return Response.json(backend.user ?? operator);
      case `GET ${prefix}/monitoring/zones`:
        return Response.json(scope);
      case `GET ${prefix}/alerts`:
        return backend.open ? backend.open() : Response.json([partnerDown, slow, acked]);
      case `GET ${prefix}/alerts?status=resolved`:
        return Response.json([closed]);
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
  const writes = () =>
    fetchMock.mock.calls
      .filter(([, options]) => options?.method === "POST")
      .map(([url]) => String(url));
  const rows = () => [
    ...ui.element.querySelectorAll(
      '[aria-label="Open alerts"] tbody tr, [aria-label="Resolved alerts"] tbody tr',
    ),
  ];
  return { ...ui, fetchMock, writes, rows };
}

it("lists open alerts, active first by severity, with their source", async () => {
  const { element, rows } = await start();
  expect(element.querySelector("h1")?.textContent).toBe("Alerts");
  expect(element.querySelector('a[href="#/alerts"]')?.getAttribute("aria-current")).toBe("page");
  const [first, second, third] = rows();
  expect(first.textContent).toContain("Critical");
  expect(first.textContent).toContain("Federation partner Peer North is unavailable");
  expect(first.textContent).toContain("Federation fed-ctx-1");
  expect(first.textContent).toContain("3 times since");
  expect(first.querySelector(`a[href="#/federation/${partnerId}"]`)).not.toBeNull();
  expect(second.textContent).toContain("Operation 9f1c6a2e");
  expect(second.textContent).toContain("Once since");
  expect(third.textContent).toContain("Acknowledged");
  expect(third.textContent).toContain("By ops-1");
  expect(third.textContent).not.toContain("Acknowledge" + "Resolve");
  const summary = element.querySelector(".metric-summary")?.textContent;
  expect(summary).toContain("Active2");
  expect(summary).toContain("Critical1");
  expect(summary).toContain("Acknowledged1");
});

it("shows resolved alerts without actions", async () => {
  const { element, rows } = await start();
  await click(element, "Resolved");
  const [row] = rows();
  expect(rows()).toHaveLength(1);
  expect(row.textContent).toContain("Resolved");
  expect(row.querySelector("button")).toBeNull();
});

it("acknowledges an alert and refreshes the list", async () => {
  const answer = deferred<Response>();
  const { element, writes } = await start({ action: () => answer.promise });
  await click(element, `Acknowledge ${partnerDown.title}`);
  expect(writes()).toEqual([`${prefix}/alerts/${ids.partner}/acknowledge`]);
  expect(element.textContent).toContain("Acknowledging…");
  await act(async () => answer.resolve(Response.json({ ...partnerDown, status: "acknowledged" })));
  expect(element.textContent).not.toContain("Acknowledging…");
  expect(writes()).toHaveLength(1);
});

it("resolves only after confirmation", async () => {
  const { element, writes } = await start({
    action: () => Response.json({ ...slow, status: "resolved" }),
  });
  await click(element, `Resolve ${slow.title}`);
  expect(writes()).toEqual([]);
  await click(element, "Cancel");
  expect(writes()).toEqual([]);
  await click(element, `Resolve ${slow.title}`);
  await click(element, "Confirm resolve");
  expect(writes()).toEqual([`${prefix}/alerts/${ids.slow}/resolve`]);
});

it.each([
  [404, "This alert no longer exists."],
  [403, "not allowed to change alerts"],
  [503, "The alert was not acknowledged."],
])("explains a failed action (HTTP %i)", async (status, shown) => {
  const { element } = await start({ action: () => new Response(null, { status }) });
  await click(element, `Acknowledge ${partnerDown.title}`);
  expect(element.textContent).toContain(shown);
});

it("says so when there are no open alerts", async () => {
  const { element } = await start({ open: () => Response.json([]) });
  expect(element.textContent).toContain("No open alerts.");
});

it("rejects an alert with an unknown severity", async () => {
  const { element, rows } = await start({
    open: () => Response.json([{ ...partnerDown, severity: "fatal" }]),
  });
  expect(rows()).toHaveLength(0);
  expect(element.textContent).not.toContain("Peer North is unavailable");
});

it("is not offered to developers", async () => {
  const { element } = await start({ user: developer }, "alerts");
  expect(element.querySelector('a[href="#/alerts"]')).toBeNull();
});

it("validates and orders alerts", () => {
  expect(parseAlert({ ...partnerDown, context: null }).context).toEqual({});
  expect(() => parseAlert({ ...partnerDown, alert_id: "x" })).toThrow();
  expect(() => parseAlert({ ...partnerDown, occurrences: 0 })).toThrow();
  expect(() => parseAlert({ ...partnerDown, last_seen_at: "2026-12-13T09:10:00" })).toThrow();
  expect(sortOpenAlerts([acked, slow, partnerDown]).map((a) => a.alert_id)).toEqual([
    ids.partner,
    ids.slow,
    ids.acked,
  ]);
});
