// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { advance, click, deferred, mount } from "../test/mount";
import { MonitoringAccessProvider } from "./monitoringAccess";
import {
  MONITORING_POLL_MS,
  MONITORING_TIMEOUT_MS,
  useMonitoringEndpoint,
} from "./useMonitoringEndpoint";

const revalidate = async () => true;

function Query({
  identity,
  load,
}: {
  identity: string | null;
  load: (signal: AbortSignal) => Promise<string>;
}) {
  const snapshot = useMonitoringEndpoint(identity, load);
  return (
    <>
      <output>{snapshot.data ?? (snapshot.loading ? "Loading" : "No result")}</output>
      {snapshot.stale && <span>Stale data</span>}
      {snapshot.refreshing && <span>Refreshing</span>}
      {snapshot.error && <p role="status">{snapshot.error.message}</p>}
      <button type="button" onClick={snapshot.refresh}>
        Refresh query
      </button>
    </>
  );
}

function query(identity: string | null, load: (signal: AbortSignal) => Promise<string>) {
  return (
    <MonitoringAccessProvider revalidate={revalidate}>
      <Query identity={identity} load={load} />
    </MonitoringAccessProvider>
  );
}

it("keeps one slow request in flight across polling intervals, flags stale data, and recovers after timeout", async () => {
  const slow = deferred<string>();
  const load = vi
    .fn<(signal: AbortSignal) => Promise<string>>()
    .mockResolvedValueOnce("original reading")
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValue("fresh reading");
  const ui = mount();
  await ui.render(query("operator", load));
  expect(ui.element.textContent).toContain("original reading");

  await click(ui.element, "Refresh query");
  await advance(2 * MONITORING_POLL_MS);
  expect(load).toHaveBeenCalledTimes(2);
  expect(ui.element.textContent).toContain("Stale data");
  expect(ui.element.textContent).toContain("Refreshing");
  expect(load.mock.calls[1][0].aborted).toBe(false);
  await advance(MONITORING_TIMEOUT_MS - 2 * MONITORING_POLL_MS);
  expect(load.mock.calls[1][0].aborted).toBe(true);
  expect(ui.element.textContent).toContain("The monitoring request timed out");
  expect(ui.element.textContent).toContain("original reading");

  await advance(MONITORING_POLL_MS);
  expect(load).toHaveBeenCalledTimes(3);
  expect(ui.element.textContent).toContain("fresh reading");
  await act(async () => slow.resolve("late reading"));
  expect(ui.element.textContent).not.toContain("late reading");
});

it.each([
  ["zone-a:24h", "zone-b:24h"],
  ["zone-a:24h", "zone-a:7d"],
])("resets the snapshot when the key changes from %s to %s", async (first, next) => {
  const late = deferred<string>();
  const newResult = deferred<string>();
  const previous = vi
    .fn<(signal: AbortSignal) => Promise<string>>()
    .mockResolvedValueOnce("previous reading")
    .mockReturnValueOnce(late.promise);
  const current = vi.fn((_signal: AbortSignal) => newResult.promise);
  const ui = mount();
  await ui.render(query(first, previous));
  expect(ui.element.textContent).toContain("previous reading");
  await click(ui.element, "Refresh query");
  await ui.render(query(next, current));
  expect(previous.mock.calls[1][0].aborted).toBe(true);
  expect(ui.element.textContent).toContain("Loading");
  expect(ui.element.textContent).not.toContain("previous reading");

  await act(async () => newResult.resolve("current reading"));
  await act(async () => late.resolve("late previous reading"));
  expect(ui.element.textContent).toContain("current reading");
  expect(ui.element.textContent).not.toContain("late previous reading");
});

it.each(["zone-b", null])("discards zone A across a hidden transition through %s", async (next) => {
  const visibility = vi.spyOn(document, "visibilityState", "get");
  const fresh = deferred<string>();
  const loadA = vi
    .fn<(signal: AbortSignal) => Promise<string>>()
    .mockResolvedValueOnce("previous zone A reading")
    .mockReturnValueOnce(fresh.promise);
  const loadB = vi.fn(async () => "zone B reading");
  const ui = mount();
  await ui.render(query("zone-a", loadA));
  expect(ui.element.querySelector("output")?.textContent).toBe("previous zone A reading");

  visibility.mockReturnValue("hidden");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await ui.render(query(next, loadB));
  expect(ui.element.querySelector("output")?.textContent).toBe(
    next === null ? "No result" : "Loading",
  );
  await ui.render(query("zone-a", loadA));
  expect(loadB).not.toHaveBeenCalled();
  expect(loadA).toHaveBeenCalledOnce();
  expect(ui.element.querySelector("output")?.textContent).toBe("Loading");

  visibility.mockReturnValue("visible");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(loadA).toHaveBeenCalledTimes(2);
  expect(ui.element.querySelector("output")?.textContent).toBe("Loading");
  await act(async () => fresh.resolve("fresh zone A reading"));
  expect(ui.element.querySelector("output")?.textContent).toBe("fresh zone A reading");
});

it("skips hidden-tab polling and aborts on unmount", async () => {
  const late = deferred<string>();
  const load = vi.fn((_signal: AbortSignal) => late.promise);
  const ui = mount();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await ui.render(query("operator", load));
  await advance(MONITORING_POLL_MS);
  expect(load).not.toHaveBeenCalled();
  visibility.mockReturnValue("visible");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(load).toHaveBeenCalledOnce();
  await ui.unmount();
  expect(load.mock.calls[0][0].aborted).toBe(true);
  await act(async () => late.resolve("ignored"));
  await advance(MONITORING_POLL_MS);
  expect(load).toHaveBeenCalledOnce();
});
