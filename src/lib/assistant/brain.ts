import "server-only";
import { z } from "zod";
import {
  API_VERSION,
  ApiErrorSchema,
  ConversationListResponseSchema,
  ConversationResponseSchema,
  DraftListResponseSchema,
  DraftResponseSchema,
  LiveRoomSchema,
  LiveUnavailableSchema,
  STOP_REASONS_HEADER,
  SocketTicketResponseSchema,
  StatusResponseSchema,
  type ApiErrorCode,
  type ChatRequest,
  type ConversationResponse,
  type ConversationSummary,
  type Draft,
  type DraftStatus,
  type LiveRoom,
  type SocketTicket,
  type StatusResponse,
} from "./brain-api";

/**
 * Kagu OS's server talking to the assistant brain on Majed's Mac.
 *
 * The path: this server → Tailscale Funnel → the gate on Majed's Mac → the
 * brain. Two locks:
 *   1. The gate (scripts/assistant-tunnel/gate.ts) lets a request through only
 *      with the gate key, which lives in Vercel's env and never reaches a
 *      browser, and only to /health and /v1/.
 *   2. The brain checks the caller's own Kagu OS login token (forwarded as
 *      the bearer) with Supabase, and the admin flag as that user.
 *
 * The only Kagu OS credential sent is the signed-in user's own access token.
 * Never the service role key.
 */

export type BrainErrorCode = ApiErrorCode | "live_unavailable" | "not_configured" | "unreachable" | "bad_response";

export class BrainError extends Error {
  constructor(
    readonly code: BrainErrorCode,
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = "BrainError";
  }
}

export type BrainConfig = {
  baseUrl: string;
  gateKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const EnvSchema = z.object({
  ASSISTANT_BRAIN_URL: z.url(),
  ASSISTANT_BRAIN_KEY: z.string().min(32),
});

/** From Vercel's env. Throws a BrainError if the panel isn't set up yet. */
export function brainConfigFromEnv(env: Record<string, string | undefined> = process.env): BrainConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new BrainError("not_configured", "The assistant isn't connected yet: its tunnel settings are missing.", 503);
  }
  return {
    baseUrl: parsed.data.ASSISTANT_BRAIN_URL,
    gateKey: parsed.data.ASSISTANT_BRAIN_KEY,
  };
}

function checkedBase(url: string): string {
  const parsed = new URL(url);
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) {
    throw new BrainError("not_configured", "The assistant's address must use https.", 503);
  }
  return parsed.origin;
}

/** Approving runs the draft before it answers, and a send can be slow. */
const APPROVE_TIMEOUT_MS = 60_000;

export type BrainClient = ReturnType<typeof createBrainClient>;

export function createBrainClient(config: BrainConfig, accessToken: string) {
  const base = checkedBase(config.baseUrl);
  const doFetch = config.fetch ?? fetch;
  const timeoutMs = config.timeoutMs ?? 15_000;
  if (!accessToken) throw new BrainError("unauthorized", "Sign in to Kagu OS again.", 401);

  const headers = (json: boolean): Record<string, string> => ({
    authorization: `Bearer ${accessToken}`,
    "x-assistant-gate-key": config.gateKey,
    // The panel shows a cut-off answer as it is, labelled, so it takes `interrupted`.
    [STOP_REASONS_HEADER]: "interrupted",
    accept: json ? "application/json" : "text/event-stream",
    ...(json ? { "content-type": "application/json" } : {}),
  });

  async function send(path: string, init: { method: "GET" | "POST"; body?: unknown; signal?: AbortSignal; stream?: boolean; timeoutMs?: number }) {
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: init.stream ? { ...headers(false), "content-type": "application/json" } : headers(true),
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: init.signal ?? AbortSignal.timeout(init.timeoutMs ?? timeoutMs),
        cache: "no-store",
        redirect: "manual",
      });
    } catch {
      throw new BrainError("unreachable", "Can't reach the assistant. Is Majed's Mac awake and online?", 503);
    }
    if (response.ok) return response;

    // A 403 or redirect without the brain's error shape means the gate or the
    // tunnel stopped us, not the brain.
    const body: unknown = await response.json().catch(() => undefined);
    const error = ApiErrorSchema.safeParse(body);
    if (error.success) throw new BrainError(error.data.error.code, error.data.error.message, response.status);
    // Only the live token route sends live_unavailable, and its message says what to fix on the Mac.
    const live = path === "/v1/voice/live/token" ? LiveUnavailableSchema.safeParse(body) : undefined;
    if (live?.success && response.status === 503) throw new BrainError("live_unavailable", live.data.error.message, 503);
    if ((response.status >= 300 && response.status < 400) || response.status === 403 || response.status === 404) {
      throw new BrainError("unreachable", "The gate on Majed's Mac refused the request. Check ASSISTANT_BRAIN_KEY.", 502);
    }
    throw new BrainError(
      response.status >= 500 ? "unreachable" : "bad_response",
      response.status >= 500 ? "Can't reach the assistant. Is Majed's Mac awake and online?" : "The assistant gave an unexpected answer.",
      response.status >= 500 ? 503 : 502,
    );
  }

  async function json<T extends z.ZodType>(schema: T, path: string, init: { method: "GET" | "POST"; body?: unknown; timeoutMs?: number }): Promise<z.infer<T>> {
    const response = await send(path, init);
    const body: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return undefined;
      // The connection dropped or timed out halfway through the answer.
      throw new BrainError("unreachable", "Can't reach the assistant. Is Majed's Mac awake and online?", 503);
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new BrainError("bad_response", "The assistant gave an unexpected answer.");
    return parsed.data;
  }

  const id = (value: string) => {
    if (!z.uuid().safeParse(value).success) throw new BrainError("invalid_request", "That id isn't valid.", 400);
    return encodeURIComponent(value);
  };

  return {
    async status(): Promise<StatusResponse> {
      const status = await json(StatusResponseSchema, "/v1/status", { method: "GET" });
      if (status.apiVersion !== API_VERSION) {
        throw new BrainError("bad_response", `The assistant speaks API version ${status.apiVersion}; the panel expects ${API_VERSION}.`);
      }
      return status;
    },

    /** Returns the raw SSE response; read it with readChatEvents. */
    async chat(request: ChatRequest, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
      const response = await send("/v1/chat", { method: "POST", body: request, signal, stream: true });
      if (!response.body) throw new BrainError("bad_response", "The assistant sent an empty answer.");
      return response.body;
    },

    /** My past chats, newest first. `query` searches what I asked and what was answered. */
    async conversations(query?: string): Promise<ConversationSummary[]> {
      const q = query?.trim();
      const path = q ? `/v1/conversations?q=${encodeURIComponent(q.slice(0, 200))}` : "/v1/conversations";
      return (await json(ConversationListResponseSchema, path, { method: "GET" })).conversations;
    },

    conversation(conversationId: string): Promise<ConversationResponse> {
      return json(ConversationResponseSchema, `/v1/conversations/${id(conversationId)}`, { method: "GET" });
    },

    /** A LiveKit room on Majed's Mac for the live-talk button. The brain answers only for Majed. */
    liveToken(): Promise<LiveRoom> {
      return json(LiveRoomSchema, "/v1/voice/live/token", { method: "POST", body: {} });
    },

    /** A one-time ticket for this browser's own WebSocket to the Mac, and its address. */
    async socketTicket(): Promise<SocketTicket> {
      const ticket = await json(SocketTicketResponseSchema, "/v1/socket/ticket", { method: "POST", body: {} });
      return { ...ticket, url: `${base.replace(/^http/, "ws")}/v1/socket` };
    },

    async feedback(turnId: string, rating: "up" | "down", note?: string): Promise<void> {
      await send(`/v1/turns/${id(turnId)}/feedback`, { method: "POST", body: { rating, ...(note ? { note } : {}) } });
    },

    async drafts(status?: DraftStatus): Promise<Draft[]> {
      const query = status ? `?status=${encodeURIComponent(status)}` : "";
      return (await json(DraftListResponseSchema, `/v1/drafts${query}`, { method: "GET" })).drafts;
    },

    async draft(draftId: string): Promise<Draft> {
      return (await json(DraftResponseSchema, `/v1/drafts/${id(draftId)}`, { method: "GET" })).draft;
    },

    async approve(draftId: string, payloadHash: string): Promise<Draft> {
      return (await json(DraftResponseSchema, `/v1/drafts/${id(draftId)}/approve`, { method: "POST", body: { payloadHash }, timeoutMs: APPROVE_TIMEOUT_MS })).draft;
    },

    async edit(draftId: string, payload: unknown): Promise<Draft> {
      return (await json(DraftResponseSchema, `/v1/drafts/${id(draftId)}/edit`, { method: "POST", body: { payload } })).draft;
    },

    async cancel(draftId: string, reason?: string): Promise<Draft> {
      return (await json(DraftResponseSchema, `/v1/drafts/${id(draftId)}/cancel`, { method: "POST", body: reason ? { reason } : {} })).draft;
    },
  };
}
