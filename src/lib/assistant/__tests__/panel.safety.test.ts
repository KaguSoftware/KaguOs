/**
 * Safety tests for the assistant panel. A failure blocks merging.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrainError } from "../brain";
import { CONVERSATION, SPOKEN, TURN, chunked, interruptedTurn, liveRoom, sse, turn } from "./fixtures";

const root = join(__dirname, "../../../..");

// ── 1. No service role key anywhere in the panel ───────────────────────────

const PANEL_PATHS = [
  "src/lib/assistant",
  "src/lib/actions/assistant.ts",
  "src/components/assistant",
  "src/app/(app)/assistant",
  "src/app/(app)/urgent",
  "src/app/api/assistant",
];

function files(path: string): string[] {
  const full = join(root, path);
  if (statSync(full).isFile()) return [full];
  return readdirSync(full).flatMap((name) => files(join(path, name)));
}

describe("assistant panel safety: Kagu OS access is always as the user", () => {
  it("panel code never imports the service-role client or reads the service role key", () => {
    const offenders = PANEL_PATHS.flatMap(files)
      .filter((f) => !f.includes("__tests__"))
      .filter((f) => /supabase\/service|SUPABASE_SERVICE_ROLE_KEY|createServiceClient/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(offenders).toEqual([]);
  });
});

// ── 2. The admin gate ───────────────────────────────────────────────────────

const session = vi.hoisted(() => ({ ctx: { isAdmin: true, kind: "member", showcase: false } as Record<string, unknown> }));
const supabaseAuth = vi.hoisted(() => ({ userId: "u-1" as string | null, token: "user-token" as string | null }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/lib/data/session", () => ({
  getSessionContext: async () => session.ctx,
  getUserId: async () => supabaseAuth.userId,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getSession: async () => ({ data: { session: supabaseAuth.token ? { access_token: supabaseAuth.token } : null } }) },
  }),
}));

beforeEach(() => {
  session.ctx = { isAdmin: true, kind: "member", showcase: false };
  supabaseAuth.userId = "u-1";
  supabaseAuth.token = "user-token";
  process.env.ASSISTANT_BRAIN_URL = "https://brain.example.com";
  process.env.ASSISTANT_BRAIN_KEY = "g".repeat(40);
});

describe("assistant panel safety: admin gate", () => {
  it("admin gate: a team member without admin gets a 404 for the panel pages", async () => {
    const { requireAssistantPage } = await import("../access");
    session.ctx = { isAdmin: false, kind: "member", showcase: false };
    await expect(requireAssistantPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("admin gate: a client account gets a 404 even if flagged admin", async () => {
    const { requireAssistantPage } = await import("../access");
    session.ctx = { isAdmin: true, kind: "client", showcase: false };
    await expect(requireAssistantPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("admin gate: a showcase session gets neither the pages nor a brain client", async () => {
    const { assistantBrain, canUseAssistant, requireAssistantPage } = await import("../access");
    session.ctx = { isAdmin: true, kind: "member", showcase: true };
    await expect(requireAssistantPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await canUseAssistant()).toBe(false);
    await expect(assistantBrain()).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  it("admin gate: a non-admin never gets a brain client", async () => {
    const { assistantBrain } = await import("../access");
    session.ctx = { isAdmin: false, kind: "member", showcase: false };
    await expect(assistantBrain()).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  it("admin gate: a signed-out caller never gets a brain client", async () => {
    const { assistantBrain } = await import("../access");
    supabaseAuth.userId = null;
    await expect(assistantBrain()).rejects.toMatchObject({ code: "unauthorized", status: 401 });
  });
});

// ── 3. The chat route ───────────────────────────────────────────────────────

describe("assistant panel safety: chat route", () => {
  it("chat route: refuses a non-admin with 403 and never calls the brain", async () => {
    session.ctx = { isAdmin: false, kind: "member", showcase: false };
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { POST } = await import("@/app/api/assistant/chat/route");
    const response = await POST(new Request("http://x/api/assistant/chat", { method: "POST", body: JSON.stringify({ message: "hi" }) }));
    expect(response.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("chat route: refuses a malformed body with 400", async () => {
    const { POST } = await import("@/app/api/assistant/chat/route");
    const response = await POST(new Request("http://x/api/assistant/chat", { method: "POST", body: JSON.stringify({ message: "" }) }));
    expect(response.status).toBe(400);
  });

  it("chat route: forwards only the message and conversation id, and streams the AI SDK protocol back", async () => {
    let sent: { headers: Record<string, string>; body: unknown } | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      sent = { headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
      return new Response(chunked(sse(turn)), { headers: { "content-type": "text/event-stream" } });
    });
    const { POST } = await import("@/app/api/assistant/chat/route");
    const response = await POST(
      new Request("http://x/api/assistant/chat", {
        method: "POST",
        body: JSON.stringify({ message: "add a note", conversationId: CONVERSATION, sneaky: "drop me" }),
      }),
    );
    const text = await response.text();
    fetchSpy.mockRestore();

    expect(sent?.body).toEqual({ message: "add a note", conversationId: CONVERSATION });
    expect(sent?.headers.authorization).toBe("Bearer user-token");
    expect(response.headers.get("x-vercel-ai-ui-message-stream")).toBe("v1");
    expect(text).toContain(`"messageId":"${TURN}"`);
    expect(text).toContain("I drafted the note. Approve it in the inbox.");
    expect(text).toContain('"type":"data-draft"');
  });

  it("chat route: opts in to interrupted and streams a cut-off turn as an answer with the spoken text", async () => {
    let headers: Record<string, string> | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      headers = init?.headers as Record<string, string>;
      return new Response(chunked(sse(interruptedTurn)), { headers: { "content-type": "text/event-stream" } });
    });
    const { POST } = await import("@/app/api/assistant/chat/route");
    const response = await POST(new Request("http://x/api/assistant/chat", { method: "POST", body: JSON.stringify({ message: "what's tomorrow" }) }));
    const text = await response.text();
    fetchSpy.mockRestore();

    expect(headers?.["x-assistant-stop-reasons"]).toBe("interrupted");
    expect(text).toContain('"stopReason":"interrupted"');
    expect(text).toContain(`"delta":${JSON.stringify(SPOKEN)}`);
    expect(text).not.toContain('"type":"error"');
  });

  it("chat route: an offline brain answers 503 with a plain message", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const { POST } = await import("@/app/api/assistant/chat/route");
    const response = await POST(new Request("http://x/api/assistant/chat", { method: "POST", body: JSON.stringify({ message: "hi" }) }));
    fetchSpy.mockRestore();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "unreachable" } });
  });
});

// ── 3b. The socket's ticket ─────────────────────────────────────────────────

describe("assistant panel safety: socket ticket route", () => {
  const post = async () => (await import("@/app/api/assistant/socket/route")).POST();

  it("socket ticket: refuses a non-admin, a client and a signed-out caller, and never calls the brain", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    session.ctx = { isAdmin: false, kind: "member", showcase: false };
    expect((await post()).status).toBe(403);
    session.ctx = { isAdmin: true, kind: "client", showcase: false };
    expect((await post()).status).toBe(403);
    supabaseAuth.userId = null;
    expect((await post()).status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("socket ticket: asks with the caller's own token, and gives the browser a ticket but never the gate key or the login", async () => {
    let sent: { url: string; headers: Record<string, string> } | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      sent = { url: String(url), headers: init?.headers as Record<string, string> };
      return Response.json({ ticket: "t".repeat(43), expiresAt: "2026-12-23T10:00:00.000Z", extra: "drop me" });
    });
    const response = await post();
    const text = await response.text();
    fetchSpy.mockRestore();

    expect(sent?.url).toBe("https://brain.example.com/v1/socket/ticket");
    expect(sent?.headers.authorization).toBe("Bearer user-token");
    expect(JSON.parse(text)).toEqual({ url: "wss://brain.example.com/v1/socket", ticket: "t".repeat(43), expiresAt: "2026-12-23T10:00:00.000Z" });
    expect(text).not.toContain("g".repeat(40));
    expect(text).not.toContain("user-token");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

// ── 4. The live-talk route ──────────────────────────────────────────────────

describe("assistant panel safety: live-talk route", () => {
  const post = async (body?: string) => {
    const { POST } = await import("@/app/api/assistant/live/route");
    return POST(new Request("http://x/api/assistant/live", { method: "POST", ...(body === undefined ? {} : { body }) }));
  };

  it("live route: refuses a non-admin with 403 and never calls the brain", async () => {
    session.ctx = { isAdmin: false, kind: "member", showcase: false };
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const response = await post("{}");
    fetchSpy.mockRestore();
    expect(response.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("live route: refuses a signed-out caller with 401 and never calls the brain", async () => {
    supabaseAuth.userId = null;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const response = await post("{}");
    fetchSpy.mockRestore();
    expect(response.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("live route: refuses any body other than {} with 400 and never calls the brain", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const body of ['{"room":"live-x"}', '{"identity":"someone"}', "not json", "[]"]) {
      expect((await post(body)).status).toBe(400);
    }
    fetchSpy.mockRestore();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("live route: forwards the user's own token and {} (never the service role key) and returns the room with no-store", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret-that-must-never-leave";
    let sent: { url: string; headers: Record<string, string>; body: unknown } | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      sent = { url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
      return Response.json(liveRoom);
    });
    const response = await post();
    fetchSpy.mockRestore();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    expect(sent?.url).toBe("https://brain.example.com/v1/voice/live/token");
    expect(sent?.body).toEqual({});
    expect(sent?.headers.authorization).toBe("Bearer user-token");
    expect(JSON.stringify(sent)).not.toContain("service-role-secret");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(liveRoom);
  });

  it("live route: another admin gets the brain's 403", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ error: { code: "forbidden", message: "Live voice is limited to Majed." } }, { status: 403 }));
    const response = await post("{}");
    fetchSpy.mockRestore();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: "forbidden", message: "Live voice is limited to Majed." } });
  });

  it("live route: a stopped worker comes back as 503 with the brain's message", async () => {
    const message = "The live voice worker is not running on the Mac. Run pnpm run doctor there.";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: { code: "live_unavailable", message } }, { status: 503 }));
    const response = await post("{}");
    fetchSpy.mockRestore();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "live_unavailable", message } });
  });
});

// Keeps the import used so a broken BrainError export fails loudly here too.
void BrainError;
