import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrainError, brainConfigFromEnv, createBrainClient } from "../brain";
import { CONVERSATION, DRAFT_ID, HASH, SPOKEN, TURN, draft, liveRoom } from "./fixtures";

const USER_TOKEN = "user-access-token";
const SERVICE_ROLE = "service-role-secret-that-must-never-leave";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return respond(call);
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const GATE_KEY = "g".repeat(40);
const config = (f: typeof fetch) => ({
  baseUrl: "https://brain.example.com",
  gateKey: GATE_KEY,
  fetch: f,
});

const status = {
  apiVersion: 1,
  contractVersion: 1,
  role: "owner",
  tools: [],
  claude: { allowed: true, runs: 0, maxRuns: 50, costUsd: 0, maxUsd: 5 },
  health: null,
  pendingDrafts: 1,
};

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
});
afterEach(() => {
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

describe("brain client", () => {
  it("brain client: sends the user's own token and the gate key, never the service role key", async () => {
    const { fetch, calls } = fakeFetch(() => Response.json(status));
    await createBrainClient(config(fetch), USER_TOKEN).status();
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${USER_TOKEN}`);
    expect(headers["x-assistant-gate-key"]).toBe(GATE_KEY);
    expect(JSON.stringify(calls)).not.toContain(SERVICE_ROLE);
  });

  it("brain client: approve sends the payload hash that was on screen", async () => {
    const { fetch, calls } = fakeFetch(() => Response.json({ draft: { ...draft, status: "executed" } }));
    const result = await createBrainClient(config(fetch), USER_TOKEN).approve(DRAFT_ID, HASH);
    expect(calls[0].url).toBe(`https://brain.example.com/v1/drafts/${DRAFT_ID}/approve`);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ payloadHash: HASH });
    expect(result.status).toBe("executed");
  });

  it("brain client: passes the brain's error code through, e.g. stale", async () => {
    const { fetch } = fakeFetch(() => Response.json({ error: { code: "stale", message: "changed" } }, { status: 409 }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).approve(DRAFT_ID, HASH)).rejects.toMatchObject({ code: "stale", status: 409 });
  });

  it("brain client: the gate's plain 403 reads as a tunnel problem, not a brain answer", async () => {
    const { fetch } = fakeFetch(() => new Response("Forbidden", { status: 403 }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).status()).rejects.toMatchObject({ code: "unreachable" });
  });

  it("brain client: the brain's own 403 still comes through as the brain's answer", async () => {
    const { fetch } = fakeFetch(() => Response.json({ error: { code: "forbidden", message: "Admins only" } }, { status: 403 }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).status()).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  it("brain client: an unreachable Mac reads as unreachable", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof globalThis.fetch;
    await expect(createBrainClient(config(fetch), USER_TOKEN).status()).rejects.toMatchObject({ code: "unreachable", status: 503 });
  });

  it("brain client: an answer cut off halfway reads as unreachable, so an approval is looked up again", async () => {
    const cut = new ReadableStream({ start: (c) => c.error(new DOMException("timed out", "TimeoutError")) });
    const { fetch } = fakeFetch(() => new Response(cut));
    await expect(createBrainClient(config(fetch), USER_TOKEN).approve(DRAFT_ID, HASH)).rejects.toMatchObject({ code: "unreachable", status: 503 });
  });

  it("brain client: rejects a response that doesn't match the API schema", async () => {
    const { fetch } = fakeFetch(() => Response.json({ drafts: [{ id: "nope" }] }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).drafts()).rejects.toMatchObject({ code: "bad_response" });
  });

  it("brain client: refuses a brain on a different API version", async () => {
    const { fetch } = fakeFetch(() => Response.json({ ...status, apiVersion: 2 }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).status()).rejects.toMatchObject({ code: "bad_response" });
  });

  it("brain client: refuses a non-uuid id without calling the brain", async () => {
    const { fetch, calls } = fakeFetch(() => Response.json({}));
    await expect(createBrainClient(config(fetch), USER_TOKEN).draft("../status")).rejects.toMatchObject({ code: "invalid_request" });
    expect(calls).toHaveLength(0);
  });

  it("brain client: refuses a plain-http brain address unless it's this machine", () => {
    const { fetch } = fakeFetch(() => Response.json({}));
    expect(() => createBrainClient({ ...config(fetch), baseUrl: "http://brain.example.com" }, USER_TOKEN)).toThrow(BrainError);
    expect(() => createBrainClient({ ...config(fetch), baseUrl: "http://127.0.0.1:8787" }, USER_TOKEN)).not.toThrow();
  });

  it("brain client: opts in to the interrupted stop reason on chat and on the history", async () => {
    const { fetch, calls } = fakeFetch((call) =>
      call.url.includes("/v1/chat")
        ? new Response("", { headers: { "content-type": "text/event-stream" } })
        : Response.json({ conversationId: CONVERSATION, turns: [] }),
    );
    const client = createBrainClient(config(fetch), USER_TOKEN);
    await client.chat({ message: "hi" });
    await client.conversation(CONVERSATION);
    for (const call of calls) expect((call.init.headers as Record<string, string>)["x-assistant-stop-reasons"]).toBe("interrupted");
  });

  it("brain client: reads a stored interrupted turn from the history with its spoken text", async () => {
    const stored = { turnId: TURN, createdAt: "2026-12-09T18:00:00.000Z", model: "qwen", request: "what's tomorrow", answer: SPOKEN, stopReason: "interrupted" };
    const { fetch } = fakeFetch(() => Response.json({ conversationId: CONVERSATION, turns: [stored] }));
    const conversation = await createBrainClient(config(fetch), USER_TOKEN).conversation(CONVERSATION);
    expect(conversation.turns[0]).toMatchObject({ answer: SPOKEN, stopReason: "interrupted" });
  });

  it("brain client: lists my chats from /v1/conversations, and passes a search as ?q=", async () => {
    const chat = { conversationId: CONVERSATION, title: "what's tomorrow", lastRequest: "and Friday?", startedAt: "2026-12-09T18:00:00.000Z", lastAt: "2026-12-09T18:05:00.000Z", turns: 2, voice: true };
    const { fetch, calls } = fakeFetch(() => Response.json({ conversations: [chat] }));
    const client = createBrainClient(config(fetch), USER_TOKEN);
    expect(await client.conversations()).toEqual([chat]);
    await client.conversations("  smart fil & co ");
    expect(calls[0].url).toBe("https://brain.example.com/v1/conversations");
    expect(calls[1].url).toBe("https://brain.example.com/v1/conversations?q=smart%20fil%20%26%20co");
    expect((calls[1].init.headers as Record<string, string>).authorization).toBe(`Bearer ${USER_TOKEN}`);
  });

  it("brain client: liveToken posts {} to /v1/voice/live/token with the user's own token", async () => {
    const { fetch, calls } = fakeFetch(() => Response.json(liveRoom));
    const room = await createBrainClient(config(fetch), USER_TOKEN).liveToken();
    expect(calls[0].url).toBe("https://brain.example.com/v1/voice/live/token");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({});
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${USER_TOKEN}`);
    expect(room).toEqual(liveRoom);
  });

  it("brain client: liveToken refuses a room that isn't wss://, isn't a live- room or isn't for majed", async () => {
    for (const bad of [{ url: "ws://mac.tailnet.ts.net:7443" }, { room: "other-room" }, { identity: "someone" }, { token: "" }]) {
      const { fetch } = fakeFetch(() => Response.json({ ...liveRoom, ...bad }));
      await expect(createBrainClient(config(fetch), USER_TOKEN).liveToken()).rejects.toMatchObject({ code: "bad_response" });
    }
  });

  it("brain client: liveToken passes the brain's 503 through with its message", async () => {
    const message = "The live voice worker is not running on the Mac.";
    const { fetch } = fakeFetch(() => Response.json({ error: { code: "live_unavailable", message } }, { status: 503 }));
    await expect(createBrainClient(config(fetch), USER_TOKEN).liveToken()).rejects.toMatchObject({ code: "live_unavailable", status: 503, message });
  });

  it("brain client: says the panel isn't connected when the tunnel settings are missing", () => {
    expect(() => brainConfigFromEnv({})).toThrow(expect.objectContaining({ code: "not_configured" }));
  });

  it("brain client: refuses a gate key shorter than 32 characters", () => {
    expect(() => brainConfigFromEnv({ ASSISTANT_BRAIN_URL: "https://brain.example.com", ASSISTANT_BRAIN_KEY: "short" })).toThrow(
      expect.objectContaining({ code: "not_configured" }),
    );
  });
});
