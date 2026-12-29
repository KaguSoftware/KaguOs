import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { prefetch: vi.fn(), refresh: vi.fn() };
type Router = Parameters<typeof import("@/lib/warm-routes").warmRoute>[0];
const asRouter = router as unknown as Router;

describe("warm routes", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubGlobal("document", { visibilityState: "visible" });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function openAfter(ms: number, href = "/work") {
    const { warmRoute, settleRoute } = await import("@/lib/warm-routes");
    warmRoute(asRouter, "/work");
    vi.advanceTimersByTime(ms);
    settleRoute(asRouter, href);
    vi.advanceTimersByTime(2_000);
  }

  it("shows a page fetched just now as it is", async () => {
    await openAfter(5_000);
    expect(router.prefetch).toHaveBeenCalledWith("/work", { kind: "full" });
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("refreshes a page that was fetched a while ago", async () => {
    await openAfter(60_000);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves pages alone that the router fetches itself", async () => {
    await openAfter(200_000);
    await openAfter(60_000, "/debug");
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
