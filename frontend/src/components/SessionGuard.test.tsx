// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import App from "../App";
import { SESSION_CHECK_TIMEOUT_MS } from "../lib/session";
import { advance, click, deferred, mount } from "../test/mount";
import {
  ambiguousWorkloadUsage,
  evaluatedAt,
  metricSampleAt,
  observedAt,
  operator,
  scope,
  usage,
} from "../test/monitoringFixtures";
import { SessionGuard } from "./SessionGuard";

const paths = {
  session: "/api/auth/me",
  scope: "/api/oeg/platform/v1/monitoring/zones",
  usage: "/api/oeg/platform/v1/monitoring/operator/resource-usage",
};
type Endpoint = keyof typeof paths;
type Reply = Response | Promise<Response>;
const conflict = () => Response.json({ message: "private upstream payload" }, { status: 409 });
const success = { session: operator, scope, usage };

function prepare() {
  window.history.replaceState(null, "", "/#/overview");
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
  const queued: Record<Endpoint, Reply[]> = { session: [], scope: [], usage: [] };
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const endpoint = (Object.keys(paths) as Endpoint[]).find((key) => paths[key] === url);
    if (!endpoint) throw new Error("Unexpected request");
    return queued[endpoint].shift() ?? Response.json(success[endpoint]);
  });
  vi.stubGlobal("fetch", fetchMock);
  const ui = mount();
  return {
    ...ui,
    queued,
    calls: (endpoint: Endpoint) => fetchMock.mock.calls.filter(([url]) => url === paths[endpoint]),
    start: () =>
      ui.render(
        <SessionGuard>
          <App />
        </SessionGuard>,
      ),
  };
}

it("mounts the live dashboard, keeps state during an ordinary session check, and refreshes both endpoints", async () => {
  const ui = prepare();
  const pending = deferred<Response>();
  ui.queued.session.push(pending.promise);
  await ui.start();
  expect(ui.element.textContent).toContain("Checking your session");
  expect(ui.calls("scope")).toHaveLength(0);
  await act(async () => pending.resolve(Response.json(operator)));

  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  expect(ui.element.textContent).toContain("0 B");
  expect(ui.element.textContent).toContain("Last successful usage response");
  await click(ui.element, "Collapse navigation");
  expect(ui.element.querySelector(".shell")?.classList.contains("is-expanded")).toBe(false);
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(ui.calls("session")).toHaveLength(2);
  expect(ui.element.querySelector(".shell")?.classList.contains("is-expanded")).toBe(false);
  await click(ui.element, "Refresh");
  expect(ui.calls("scope")).toHaveLength(2);
  expect(ui.calls("usage")).toHaveLength(2);
});

it("times out an initial Portal check and ignores its late success during a manual retry", async () => {
  const ui = prepare();
  const late = deferred<Response>();
  const retry = deferred<Response>();
  ui.queued.session.push(late.promise, retry.promise);
  await ui.start();
  const signal = ui.calls("session")[0][1]?.signal;
  await advance(SESSION_CHECK_TIMEOUT_MS - 1);
  expect(ui.element.textContent).toContain("Checking your session");
  expect(signal?.aborted).toBe(false);

  await advance(1);
  expect(signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("Authentication unavailable");
  expect(ui.calls("scope")).toHaveLength(0);

  await click(ui.element, "Retry");
  expect(ui.calls("session")).toHaveLength(2);
  await act(async () => late.resolve(Response.json(operator)));
  expect(ui.element.textContent).toContain("Checking your session");
  expect(ui.calls("scope")).toHaveLength(0);

  await act(async () => retry.resolve(Response.json(operator)));
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
});

it("recovers on focus after a background session timeout releases the shared check", async () => {
  const ui = prepare();
  await ui.start();
  const late = deferred<Response>();
  ui.queued.session.push(late.promise);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("pageshow"));
  });
  expect(ui.calls("session")).toHaveLength(2);
  expect(ui.element.textContent).toContain("0.00000005 vCPU");

  await advance(SESSION_CHECK_TIMEOUT_MS);
  expect(ui.calls("session")[1][1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("Authentication unavailable");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");

  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(ui.calls("session")).toHaveLength(3);
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  await act(async () => late.resolve(new Response(null, { status: 401 })));
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
});

it("clears both snapshots on a 401, aborts the other request, and only reloads after Portal confirms the session", async () => {
  const ui = prepare();
  await ui.start();
  const lateScope = deferred<Response>();
  const sessionCheck = deferred<Response>();
  ui.queued.scope.push(lateScope.promise);
  ui.queued.usage.push(new Response(null, { status: 401 }));
  ui.queued.session.push(sessionCheck.promise);
  await click(ui.element, "Refresh");

  expect(ui.element.textContent).toContain("Checking monitoring access");
  expect(ui.element.textContent).not.toContain("local-provider");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  expect(ui.calls("scope")[1][1]?.signal?.aborted).toBe(true);
  expect(ui.calls("session")).toHaveLength(2);
  await act(async () =>
    lateScope.resolve(Response.json({ ...scope, provider_id: "late-provider" })),
  );
  expect(ui.element.textContent).not.toContain("late-provider");
  await act(async () => sessionCheck.resolve(Response.json(operator)));

  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  expect(ui.calls("scope")).toHaveLength(3);
  expect(ui.calls("usage")).toHaveLength(3);
});

it("leaves persistent endpoint-specific 403s blocked until explicit retry", async () => {
  const ui = prepare();
  ui.queued.usage.push(new Response(null, { status: 403 }));
  await ui.start();
  expect(ui.element.textContent).toContain(
    "Your session does not have access to this monitoring endpoint",
  );
  expect(ui.element.textContent).toContain("local-provider");
  expect(ui.calls("usage")).toHaveLength(1);
  await advance(90_000);
  expect(ui.calls("usage")).toHaveLength(1);
  // Initial, authorization recheck and routine Portal polling at 60 seconds.
  expect(ui.calls("session")).toHaveLength(3);
  ui.queued.usage.push(new Response(null, { status: 403 }));
  await click(ui.element, "Refresh");
  expect(ui.calls("usage")).toHaveLength(2);
  expect(ui.calls("session")).toHaveLength(4);
  expect(ui.element.textContent).toContain("Your session does not have access");
});

it("bounds retries when 401 persists despite an operator session", async () => {
  const ui = prepare();
  ui.queued.usage.push(new Response(null, { status: 401 }), new Response(null, { status: 401 }));
  await ui.start();
  expect(ui.calls("usage")).toHaveLength(2);
  expect(ui.element.textContent).toContain("The monitoring endpoint did not accept your session.");
  await advance(30_000);
  expect(ui.calls("usage")).toHaveLength(2);
  expect(ui.calls("session")).toHaveLength(3);
});

it("waits for an in-flight Portal check before requesting a fresh verification", async () => {
  const ui = prepare();
  await ui.start();
  const routine = deferred<Response>();
  ui.queued.session.push(routine.promise, new Response(null, { status: 401 }));
  await act(async () => window.dispatchEvent(new Event("focus")));
  ui.queued.usage.push(new Response(null, { status: 401 }));
  await click(ui.element, "Refresh");
  expect(ui.calls("session")).toHaveLength(2);
  expect(ui.element.textContent).toContain("Checking monitoring access");
  await act(async () => routine.resolve(Response.json(operator)));
  expect(ui.calls("session")).toHaveLength(3);
  expect(ui.element.textContent).toContain("Sign in to OpenOP");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
});

it("starts the queued authorization check when an earlier Portal request times out", async () => {
  const ui = prepare();
  await ui.start();
  const routine = deferred<Response>();
  const verification = deferred<Response>();
  ui.queued.session.push(routine.promise, verification.promise);
  await act(async () => window.dispatchEvent(new Event("focus")));
  ui.queued.usage.push(new Response(null, { status: 401 }));
  await click(ui.element, "Refresh");
  expect(ui.calls("session")).toHaveLength(2);

  await advance(SESSION_CHECK_TIMEOUT_MS);
  expect(ui.calls("session")[1][1]?.signal?.aborted).toBe(true);
  expect(ui.calls("session")).toHaveLength(3);
  expect(ui.element.textContent).toContain("Authentication unavailable");
  await act(async () => routine.resolve(Response.json(operator)));
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");

  await act(async () => verification.resolve(Response.json(operator)));
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
});

it("cancels the previous operator requests, resets the shell, and discards late results after a subject change", async () => {
  const ui = prepare();
  await ui.start();
  await click(ui.element, "Collapse navigation");
  const oldUsage = deferred<Response>();
  const newUsage = deferred<Response>();
  ui.queued.usage.push(oldUsage.promise, newUsage.promise);
  await click(ui.element, "Refresh");
  ui.queued.session.push(Response.json({ ...operator, subject: "second-subject" }));
  await act(async () => window.dispatchEvent(new Event("focus")));

  expect(ui.element.querySelector(".shell")?.classList.contains("is-expanded")).toBe(true);
  expect(ui.calls("usage")[1][1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  await act(async () => oldUsage.resolve(Response.json(usage)));
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  await act(async () => newUsage.resolve(Response.json(usage)));
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
});

it("keeps stale totals on 503, clears them on 409 or malformed data, and supports retry", async () => {
  const ui = prepare();
  await ui.start();
  ui.queued.usage.push(
    Response.json({ message: "private upstream payload" }, { status: 503 }),
    conflict(),
    Response.json({ ...usage, status: ["partial"] }),
  );
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("Stale data");
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("The local operator identity is ambiguous.");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  expect(ui.element.textContent).toContain("local-provider");
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("Monitoring returned data in an unexpected format.");
  expect(ui.element.textContent).not.toContain("private upstream payload");
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
  ui.queued.usage.push(new Response(null, { status: 404 }));
  await click(ui.element, "Refresh");
  expect(ui.element.textContent).toContain("The requested monitoring resource was not found.");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
});

it("drops cached aggregates when the scope becomes ambiguous and fetches fresh data when it clears", async () => {
  const ui = prepare();
  await ui.start();
  const lateUsage = deferred<Response>();
  ui.queued.scope.push(Response.json({ ...scope, ambiguous_provider: true }));
  ui.queued.usage.push(lateUsage.promise);
  await click(ui.element, "Refresh");
  expect(ui.calls("usage")[1][1]?.signal?.aborted).toBe(true);
  expect(ui.element.textContent).toContain("Operator identity is ambiguous");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");

  const freshUsage = deferred<Response>();
  ui.queued.usage.push(freshUsage.promise);
  await click(ui.element, "Refresh");
  expect(ui.calls("usage")).toHaveLength(3);
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  await act(async () => lateUsage.resolve(Response.json(usage)));
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
  await act(async () => freshUsage.resolve(Response.json(usage)));
  expect(ui.element.textContent).toContain("0.00000005 vCPU");
});

it("shows ambiguous workload data as provisional and distinguishes measurement times from the HTTP response", async () => {
  const ui = prepare();
  ui.queued.usage.push(Response.json(ambiguousWorkloadUsage));
  await ui.start();
  const row = [...ui.element.querySelectorAll("tbody tr")].at(-1);
  expect(row?.textContent).toContain("Ambiguous workload identity. Excluded from operator totals.");
  expect(row?.textContent).toContain("Provisional reading");
  expect(row?.textContent).toContain("0 B");
  expect(row?.textContent).toContain("1/1 pods measured · 1/1 complete");
  expect(row?.textContent).toContain("Observed");
  expect(row?.textContent).toContain("Metric sample");
  expect([...row!.querySelectorAll("time")].map((time) => time.dateTime)).toEqual([
    observedAt,
    evaluatedAt,
    metricSampleAt,
  ]);
  expect(ui.element.textContent).toContain("Last successful usage response");
  expect(ui.element.textContent).not.toContain("0.00000005 vCPU");
});
