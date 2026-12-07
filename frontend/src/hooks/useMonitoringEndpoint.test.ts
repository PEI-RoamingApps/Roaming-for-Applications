import { afterEach, expect, it, vi } from "vitest";
import { MonitoringApiError } from "../lib/monitoringApi";
import { MonitoringError } from "../lib/monitoringError";
import { watchMonitoring, type MonitoringSnapshot } from "./useMonitoringEndpoint";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function environment() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const browser = Object.assign(new EventTarget(), {
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", browser);
  return { page, browser };
}
async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

it("loads, polls every 30 seconds, skips hidden tabs and refreshes when visible", async () => {
  const { page } = environment();
  const load = vi.fn(async () => "live");
  const states: MonitoringSnapshot<string>[] = [];
  const watcher = watchMonitoring(load, (state) => states.push(state));
  await flush();
  expect(states.at(-1)?.data).toBe("live");
  expect(states.at(-1)?.updatedAt).toEqual(expect.any(Number));
  vi.advanceTimersByTime(30_000);
  await flush();
  expect(load).toHaveBeenCalledTimes(2);
  page.visibilityState = "hidden";
  vi.advanceTimersByTime(30_000);
  watcher.refresh();
  expect(load).toHaveBeenCalledTimes(2);
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  await flush();
  expect(load).toHaveBeenCalledTimes(3);
  watcher.stop();
});

it("prevents overlapping requests and ignores late responses after cancellation", async () => {
  environment();
  let finish!: (value: string) => void;
  const load = vi.fn(
    (_signal: AbortSignal) =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const states: MonitoringSnapshot<string>[] = [];
  const watcher = watchMonitoring(load, (state) => states.push(state));
  watcher.refresh();
  await flush();
  vi.advanceTimersByTime(60_000);
  expect(load).toHaveBeenCalledTimes(1);
  const signal = load.mock.calls[0][0];
  watcher.stop();
  expect(signal.aborted).toBe(true);
  finish("late");
  await flush();
  expect(states.at(-1)?.data).toBeNull();
});

it("does not let a previous session response overwrite a new watcher", async () => {
  environment();
  let finishOld!: (value: string) => void;
  const oldStates: MonitoringSnapshot<string>[] = [];
  const old = watchMonitoring(
    () =>
      new Promise<string>((resolve) => {
        finishOld = resolve;
      }),
    (state) => oldStates.push(state),
  );
  await flush();
  old.stop();
  const newStates: MonitoringSnapshot<string>[] = [];
  const next = watchMonitoring(
    async () => "new operator",
    (state) => newStates.push(state),
  );
  await flush();
  finishOld("previous operator");
  await flush();
  expect(newStates.at(-1)?.data).toBe("new operator");
  expect(oldStates.at(-1)?.data).toBeNull();
  next.stop();
});

it("retains the last good response after a refresh error", async () => {
  environment();
  const load = vi
    .fn(async (_signal: AbortSignal): Promise<string> => "live")
    .mockResolvedValueOnce("live")
    .mockRejectedValueOnce(new TypeError("offline"));
  const states: MonitoringSnapshot<string>[] = [];
  const watcher = watchMonitoring(load, (state) => states.push(state));
  await flush();
  watcher.refresh();
  await flush();
  expect(states.at(-1)).toMatchObject({
    data: "live",
    error: new MonitoringError("communication"),
    refreshing: false,
  });
  watcher.stop();
});

it.each([401, 403])("clears data and requests session revalidation on HTTP %i", async (status) => {
  environment();
  const response = new Response(null, { status });
  const load = vi
    .fn(async (_signal: AbortSignal): Promise<string> => "live")
    .mockResolvedValueOnce("live")
    .mockRejectedValueOnce(new MonitoringApiError(response, {}));
  const onAuthorizationFailure = vi.fn();
  const states: MonitoringSnapshot<string>[] = [];
  const watcher = watchMonitoring(load, (state) => states.push(state), { onAuthorizationFailure });
  await flush();
  watcher.refresh();
  await flush();
  expect(states.at(-1)?.data).toBeNull();
  expect(onAuthorizationFailure).toHaveBeenCalledOnce();
  watcher.stop();
});
