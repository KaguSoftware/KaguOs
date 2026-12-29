import { beforeEach, describe, expect, it, vi } from "vitest";

const result = vi.hoisted(() => ({ value: { error: null } as { error: unknown } | Error }));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: () => ({
            abortSignal: async () => {
              if (result.value instanceof Error) throw result.value;
              return result.value;
            },
          }),
        }),
      }),
    }),
  }),
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("returns 200 ok when the database answers", async () => {
    result.value = { error: null };
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: "ok", db: "ok" });
    expect(typeof body.latencyMs).toBe("number");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("names the running commit, up or down, so a deployment can be confirmed", async () => {
    vi.stubEnv("APP_VERSION", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abc123");
    result.value = { error: null };
    expect(await (await GET()).json()).toMatchObject({ version: "abc123" });
    result.value = new Error("down");
    expect(await (await GET()).json()).toMatchObject({ version: "abc123" });
    vi.unstubAllEnvs();
  });

  it("returns 503 without leaking the error when the query fails", async () => {
    result.value = { error: { code: "PGRST", message: "secret http://db.internal key=abc" } };
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", db: "error" });
  });

  it("returns 503 when the client throws (timeout / network)", async () => {
    result.value = new Error("fetch failed http://db.internal");
    const res = await GET();
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("internal");
  });
});
