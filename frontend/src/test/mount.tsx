import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";

const roots: Array<{ root: ReturnType<typeof createRoot>; element: HTMLElement }> = [];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.useFakeTimers();
});

afterEach(async () => {
  await act(async () => {
    for (const { root, element } of roots.splice(0)) {
      root.unmount();
      element.remove();
    }
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

export function mount() {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  roots.push({ root, element });
  return {
    element,
    render: async (node: ReactNode) => act(async () => root.render(node)),
    unmount: async () =>
      act(async () => {
        root.unmount();
        roots.splice(
          roots.findIndex((item) => item.root === root),
          1,
        );
        element.remove();
      }),
  };
}

export async function click(root: HTMLElement, label: string) {
  const button = [...root.querySelectorAll("button")].find(
    (item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === label,
  );
  if (!button) throw new Error(`Missing button: ${label}`);
  await act(async () => button.click());
}

export async function advance(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}
