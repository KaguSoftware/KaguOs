import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ result: {} as { data: unknown; error: unknown } }));

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  // One result per test, not one per process.
  cache: <T,>(fn: T) => fn,
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "u-1" } } }) },
    rpc: async () => db.result,
  }),
}));

import { blockIfShowcase, getSessionContext, requireAdmin } from "./session";

function signedInAs(profile: Record<string, unknown>) {
  db.result = {
    data: {
      profile: { id: "u-1", email: "a@example.com", is_admin: true, showcase_mode: false, ...profile },
      sections: [],
      kind: "member",
    },
    error: null,
  };
}

describe("getSessionContext", () => {
  beforeEach(() => {
    process.env.REVIEW_ACCOUNT_EMAILS = "review@example.com";
    signedInAs({});
  });

  it("an admin is an admin outside showcase", async () => {
    expect(await getSessionContext()).toMatchObject({ isAdmin: true, showcase: false });
    expect(await blockIfShowcase()).toBeNull();
  });

  it("showcase takes the admin powers away", async () => {
    signedInAs({ showcase_mode: true });
    expect(await getSessionContext()).toMatchObject({ isAdmin: false, showcase: true });
    await expect(requireAdmin()).rejects.toThrow("REDIRECT /");
    expect(await blockIfShowcase()).toMatchObject({ ok: false });
  });

  it("a review account is always in showcase", async () => {
    signedInAs({ email: "Review@example.com" });
    expect(await getSessionContext()).toMatchObject({ isAdmin: false, showcase: true });
  });

  it("a failed read throws instead of looping through /login", async () => {
    db.result = { data: null, error: { message: "timeout", code: "57014" } };
    await expect(getSessionContext()).rejects.toThrow("session_context: 57014 timeout");
  });

  it("a deleted account goes where its cookies are cleared", async () => {
    db.result = { data: { profile: null }, error: null };
    await expect(getSessionContext()).rejects.toThrow("REDIRECT /signed-out");
  });
});
