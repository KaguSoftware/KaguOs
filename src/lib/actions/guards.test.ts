import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  ctx: {} as Record<string, unknown>,
  finance: false,
}));

vi.mock("@/lib/fin/access", () => ({
  blockIfNotFinance: async () => (session.finance ? null : { ok: false, error: "Finance is limited to its members." }),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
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
    rpc: async () => ({ data: session.ctx, error: null }),
  }),
}));

import { financeWrite, sectionAdmin, sectionWrite } from "./guards";

const as = (over: { kind?: string; is_admin?: boolean; showcase_mode?: boolean; access?: "read" | "write" }) => {
  session.ctx = {
    profile: {
      id: "u-1",
      email: "a@example.com",
      is_admin: over.is_admin ?? false,
      showcase_mode: over.showcase_mode ?? false,
      last_seen_at: new Date().toISOString(),
    },
    sections: over.access ? ["work"] : [],
    access: over.access ? { work: over.access } : {},
    kind: over.kind ?? "member",
  };
};

describe("action guards", () => {
  beforeEach(() => {
    session.finance = false;
  });

  it("lets a writer through with their session", async () => {
    as({ access: "write" });
    const { stop, ctx } = await sectionWrite("work");
    expect(stop).toBeNull();
    expect(ctx?.userId).toBe("u-1");
  });

  it.each([
    ["a view-only member", { access: "read" as const }],
    ["someone outside the section", {}],
    ["a client", { kind: "client", access: "write" as const }],
    ["a showcase session", { is_admin: true, showcase_mode: true }],
  ])("refuses %s with a message and no session", async (_who, over) => {
    as(over);
    const { stop, ctx } = await sectionWrite("work");
    expect(stop).toMatchObject({ ok: false, message: expect.any(String) });
    expect(ctx).toBeNull();
  });

  it("sends a non-admin writer home from an admin action", async () => {
    as({ access: "write" });
    await expect(sectionAdmin("work")).rejects.toThrow("REDIRECT /");
    as({ is_admin: true });
    expect((await sectionAdmin("work")).stop).toBeNull();
  });

  it("keeps finance to its members", async () => {
    as({ is_admin: true });
    expect((await financeWrite()).stop).toEqual({ ok: false, message: "Finance is limited to its members." });
    session.finance = true;
    expect((await financeWrite()).ctx?.userId).toBe("u-1");
  });
});
