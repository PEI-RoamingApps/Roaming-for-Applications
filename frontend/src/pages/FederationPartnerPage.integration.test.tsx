// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import App from "../App";
import { SessionGuard } from "../components/SessionGuard";
import { click, deferred, mount } from "../test/mount";
import { operator, scope } from "../test/monitoringFixtures";
import type { FederationStatus } from "../types/federationApi";

const partnerId = "c170f234-10d7-460c-abc2-a4ef56510c44";
const prefix = "/api/oeg/platform/v1";
const federations = `${prefix}/federation/partners/${partnerId}/federations`;
const at = "2026-12-01T09:00:00Z";
const problem = (status: number, code: string, detail: string) =>
  Response.json({ type: `urn:oop:fm:error:${code}`, title: code, status, detail }, { status });
const change = (
  id: number,
  from: FederationStatus | null,
  to: FederationStatus,
  source: string,
) => ({
  id: `change-${id}`,
  previous_status: from,
  new_status: to,
  source,
  partner_event_time: null,
  recorded_at: `2026-12-${String(id).padStart(2, "0")}T09:00:00Z`,
});

type Backend = {
  status: FederationStatus | null;
  history?: unknown;
  partner?: Record<string, unknown>;
  connectivity?: Record<string, unknown> | null;
  inventoryDown?: boolean;
  /** The context read of an FM that reports any status and the term's dates. */
  context?: Record<string, unknown>;
  renew?: () => Response | Promise<Response>;
};

async function start(backend: Backend, route = `federation/${partnerId}`) {
  window.history.replaceState(null, "", `/#/${route}`);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const partner = () => ({
    id: partnerId,
    name: "Peer North",
    mcc_mnc: "268-01",
    status: "active",
    our_client_id: "must-not-be-shown",
    connectivity:
      backend.connectivity === undefined
        ? {
            federation_context_id: "fed-ctx-1",
            checked_at: at,
            result: "available",
            failure_category: null,
            last_success_at: at,
          }
        : backend.connectivity,
    ...backend.partner,
  });
  const fetchMock = vi.fn<typeof fetch>(async (url, options) => {
    switch (`${options?.method ?? "GET"} ${String(url)}`) {
      case "GET /api/auth/me":
        return Response.json(operator);
      case `GET ${prefix}/monitoring/zones`:
        return Response.json(scope);
      case `GET ${prefix}/monitoring/federation`:
        if (backend.inventoryDown) return new Response(null, { status: 503 });
        return Response.json({
          provider_id: scope.provider_id,
          partners: [{ id: partnerId, name: "Peer North", mcc_mnc: "268-01", status: "active" }],
          partners_complete: true,
          outgoing: [],
          outgoing_complete: true,
          outgoing_conflicts: 0,
        });
      case `GET ${prefix}/federation/partners`:
        return Response.json([partner()]);
      case `GET ${federations}`:
        if (backend.context)
          return Response.json({ FederationContextId: "fed-ctx-1", ...backend.context });
        return backend.status === "available"
          ? Response.json({ FederationContextId: "fed-ctx-1" })
          : problem(404, "federation-context-unknown", "No federation.");
      case `GET ${federations}/fed-ctx-1/history`:
        return backend.history === undefined
          ? Response.json([
              change(1, null, "available", "creation"),
              ...(backend.status && backend.status !== "available"
                ? [change(2, "available", backend.status, "partner_callback")]
                : []),
            ])
          : backend.history === null
            ? new Response(null, { status: 503 })
            : Response.json(backend.history);
      case `POST ${federations}/fed-ctx-1/renew`:
        return backend.renew!();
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
  const writes = () => fetchMock.mock.calls.filter(([, options]) => options?.method === "POST");
  const button = (label: string) =>
    [...ui.element.querySelectorAll("button")].find((item) => item.textContent === label);
  return { ...ui, writes, button };
}

const renewed = () =>
  Response.json({
    FederationContextId: "fed-ctx-1",
    federationRenewalDate: "2026-12-12T10:00:00Z",
    federationExpiryDate: "2027-12-12T10:00:00Z",
  });

it("lists each partner's federation status and links to its page", async () => {
  const { element } = await start({ status: "locked" }, "federation");
  const registry = element.querySelector('[aria-label="Registered partners"]');
  expect(registry?.textContent).toContain("Locked");
  expect(registry?.textContent).toContain("Passed");
  expect(registry?.querySelector(`a[href="#/federation/${partnerId}"]`)).not.toBeNull();
});

it("keeps the partner list when only the monitoring inventory fails", async () => {
  const { element } = await start({ status: "available", inventoryDown: true }, "federation");
  const registry = element.querySelector('[aria-label="Registered partners"]');
  expect(registry?.textContent).toContain("Peer North");
  expect(registry?.textContent).toContain("Available");
});

it("shows a federation that is not available, with its history newest first", async () => {
  const { element, button } = await start({ status: "locked" });
  expect(element.querySelector("h1")?.textContent).toBe("Peer North");
  expect(element.textContent).toContain("The partner has locked this federation.");
  const rows = [...element.querySelectorAll('[aria-label="Status history"] tbody tr')];
  expect(rows).toHaveLength(2);
  expect(rows[0].textContent).toContain("Reported by the partner");
  expect(rows[1].textContent).toContain("Federation created");
  expect(button("Renew federation")?.disabled).toBe(true);
  expect(element.textContent).not.toContain("must-not-be-shown");
});

it("keeps the history of an ended federation and drops its renewal and old health check", async () => {
  const { element, button } = await start({ status: "terminated" });
  expect(element.textContent).toContain("This federation has ended");
  expect(element.querySelector('[aria-label="Status history"]')).not.toBeNull();
  expect(button("Renew federation")).toBeUndefined();
  expect(element.textContent).not.toContain("Passed");
});

it("separates a partner that was never federated from one whose status cannot be read", async () => {
  const never = await start({ status: null, connectivity: null });
  expect(never.element.textContent).toContain("There is no federation with this partner");
  await never.unmount();
  const unread = await start({ status: "failed", history: null });
  expect(unread.element.textContent).toContain("Unknown");
  expect(unread.element.textContent).toContain("The status history could not be loaded");
  expect(unread.button("Renew federation")?.disabled).toBe(true);
});

it("renews only after confirmation, once, and shows the new expiry date", async () => {
  const answer = deferred<Response>();
  const { element, writes, button } = await start({
    status: "available",
    renew: () => answer.promise,
  });
  await click(element, "Renew federation");
  expect(writes()).toHaveLength(0);
  await click(element, "Cancel");
  await click(element, "Renew federation");
  await click(element, "Confirm renewal");
  expect(button("Renewing…")?.disabled).toBe(true);
  button("Renewing…")?.click();
  expect(writes()).toHaveLength(1);
  answer.resolve(renewed());
  await vi.waitFor(() => expect(element.textContent).toContain("Valid until December 12, 2027"));
  expect(writes()).toHaveLength(1);
});

it.each([
  ["The federation has expired.", "has expired and can no longer be renewed"],
  [
    "Federation renewal requires status available; current status is locked.",
    "no longer available",
  ],
])("explains a refused renewal: %s", async (detail, shown) => {
  const { element } = await start({
    status: "available",
    renew: () => problem(409, "federation-renewal-not-allowed", detail),
  });
  await click(element, "Renew federation");
  await click(element, "Confirm renewal");
  expect(element.textContent).toContain(shown);
});

it("does not claim failure when the answer to a renewal is lost", async () => {
  const { element } = await start({
    status: "available",
    renew: () => new Response(null, { status: 504 }),
  });
  await click(element, "Renew federation");
  await click(element, "Confirm renewal");
  expect(element.textContent).toContain("could not be confirmed");
});

it("does not offer renewal when the partner registration is not active", async () => {
  const { element, button } = await start({
    status: "available",
    partner: { status: "suspended" },
  });
  expect(button("Renew federation")?.disabled).toBe(true);
  expect(element.textContent).toContain("Renewing needs it active");
});

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

it("shows the end of the term and warns when it is close", async () => {
  const { element } = await start({
    status: "available",
    context: {
      status: "available",
      federationRenewalDate: "2026-12-12T10:00:00Z",
      federationExpiryDate: inDays(5),
    },
  });
  const summary = element.querySelector(".metric-summary")?.textContent ?? "";
  expect(summary).toContain("Valid until");
  expect(summary).toContain("Expires in 5 days");
  expect(summary).toContain("Last renewed");
  expect(element.querySelector(".metric-summary .status-label")).not.toBeNull();
});

it("reads the status of a federation that is no longer available from FM directly", async () => {
  const { element } = await start(
    {
      status: "available",
      history: [change(1, null, "available", "creation")],
      context: { status: "not_available", federationExpiryDate: inDays(-1) },
    },
    "federation",
  );
  const registry = element.querySelector('[aria-label="Registered partners"]')?.textContent;
  expect(registry).toContain("Not available");
  expect(registry).toContain("Expired");
});

it("says when the partner has not reported the expiry date", async () => {
  const { element } = await start({ status: "available", context: { status: "available" } });
  expect(element.querySelector(".metric-summary")?.textContent).toContain("Not reported");
});

it("falls back to the status history when the context cannot be read", async () => {
  const { element } = await start(
    {
      status: "locked",
      context: { status: "sideways", federationExpiryDate: inDays(30) },
    },
    "federation",
  );
  const registry = element.querySelector('[aria-label="Registered partners"]')?.textContent;
  expect(registry).toContain("Locked");
  expect(registry).not.toContain("Expires in");
});
