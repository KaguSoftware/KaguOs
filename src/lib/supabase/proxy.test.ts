import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ sub: null as string | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: auth.sub ? { claims: { sub: auth.sub } } : null }) },
  }),
}));

import { updateSession } from "./proxy";

const visit = (path: string, method = "GET") => updateSession(new NextRequest(`https://os.example.com${path}`, { method }));

beforeEach(() => {
  auth.sub = null;
});

it("a signed-out API call gets a JSON 401, not the login page", async () => {
  const response = await visit("/api/assistant/chat", "POST");
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ error: { code: "unauthorized" } });
});

it("a signed-out page visit still goes to /login", async () => {
  expect((await visit("/work")).headers.get("location")).toBe("https://os.example.com/login");
});

it("self-authenticating endpoints pass through", async () => {
  expect((await visit("/api/health")).status).toBe(200);
});

it("a signed-in visitor can reach /signed-out", async () => {
  auth.sub = "u-1";
  expect((await visit("/signed-out")).headers.get("location")).toBeNull();
});
