import { afterEach, beforeEach, expect, it, vi } from "vitest";

const reportCheck = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/system/checks", () => ({ reportCheck }));
import { refuseCron } from "../cron";

const call = (header?: string) =>
  refuseCron(new Request("https://x.test/api/cron/daily", { headers: header ? { authorization: header } : {} }), "daily");

beforeEach(() => reportCheck.mockClear());
afterEach(() => vi.unstubAllEnvs());

it("lets the scheduler in, even when the secret was pasted with a line break", async () => {
  vi.stubEnv("CRON_SECRET", "s3cret\n");
  expect(await call("Bearer s3cret")).toBeNull();
});
it("turns everyone else away without a word to the admins", async () => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  expect((await call())?.status).toBe(401);
  expect((await call("Bearer "))?.status).toBe(401);
  expect(reportCheck).not.toHaveBeenCalled();
});
it("says so when there is no secret, and still lets nobody in", async () => {
  vi.stubEnv("CRON_SECRET", " ");
  expect((await call("Bearer "))?.status).toBe(503);
  expect(reportCheck).toHaveBeenCalledWith("daily", expect.objectContaining({ ok: false }));
});
