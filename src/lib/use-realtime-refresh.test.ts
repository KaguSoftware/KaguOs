import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The module keeps its queue per tab, so every test gets a fresh tab. */
async function openTab() {
  vi.resetModules();
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: "visible",
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("document", doc);
  const { queueRefresh } = await import("@/lib/use-realtime-refresh");
  return {
    queueRefresh,
    show(state: "visible" | "hidden") {
      doc.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("answers a burst from several callers with one refresh", async () => {
  const { queueRefresh } = await openTab();
  const shell = vi.fn();
  const page = vi.fn();
  queueRefresh(shell, false);
  queueRefresh(page, false);
  vi.advanceTimersByTime(5000);
  expect(shell.mock.calls.length + page.mock.calls.length).toBe(1);
});

it("spaces refreshes out while changes keep coming, and never drops the last", async () => {
  const { queueRefresh } = await openTab();
  const refresh = vi.fn();
  for (let ms = 0; ms < 2000; ms += 100) {
    queueRefresh(refresh, false);
    vi.advanceTimersByTime(100);
  }
  expect(refresh).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(3);
});

it("holds a hidden tab's refreshes and pays one when it is shown", async () => {
  const { queueRefresh, show } = await openTab();
  const refresh = vi.fn();
  show("hidden");
  queueRefresh(refresh, false);
  queueRefresh(refresh, false);
  vi.advanceTimersByTime(60_000);
  expect(refresh).not.toHaveBeenCalled();
  show("visible");
  vi.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("refreshes a hidden tab for a caller that shows there", async () => {
  const { queueRefresh, show } = await openTab();
  const refresh = vi.fn();
  show("hidden");
  queueRefresh(refresh, true);
  vi.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(1);
});
