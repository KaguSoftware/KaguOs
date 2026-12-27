import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as unknown[], removed: [] as string[] }));

vi.mock("@/lib/data/session", () => ({ isReviewAccount: (email: string) => email === "review@example.com" }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => ({ in: async () => ({ data: db.rows, error: null }) }),
      delete: () => ({
        in: async (_column: string, tokens: string[]) => {
          db.removed.push(...tokens);
        },
      }),
    }),
  }),
}));

import { sendPush } from "./push";

const row = (token: string, email = "a@example.com", showcase_mode = false) => ({ token, profiles: { email, showcase_mode } });
const sentTo = (call: unknown[]) => (JSON.parse(String((call[1] as RequestInit).body)) as { to: string }[]).map((m) => m.to);

beforeEach(() => {
  db.removed = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it("never pushes to a phone in demo mode or to the review account", async () => {
  db.rows = [row("real"), row("demo", "b@example.com", true), row("review", "review@example.com")];
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: [{ status: "ok" }] }));
  await sendPush(["1", "2", "3"], { title: "hi" });
  expect(fetchSpy.mock.calls.flatMap(sentTo)).toEqual(["real"]);
});

it("one failed batch does not stop the next one or the clean-up", async () => {
  db.rows = Array.from({ length: 101 }, (_, i) => row(`t${i}`));
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("stalled"))
    .mockResolvedValueOnce(Response.json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] }));
  await sendPush(["1"], { title: "hi" });
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(db.removed).toEqual(["t100"]);
  expect(console.error).toHaveBeenCalled();
});
