/**
 * The assistant brain's HTTP API, version 1, as zod schemas.
 *
 * A copy of majed-assistant/apps/brain/src/api.ts (plus the pieces of
 * packages/mcp-server/src/contract.ts it uses). The brain owns the API; do not
 * change a shape here without changing it there first, which needs Majed's OK.
 * `getStatus` checks `apiVersion` at runtime so a mismatch shows up as an
 * error instead of a silently broken panel.
 *
 * No "server-only": the panel's client components use these types too.
 */
import { z } from "zod";

export const API_VERSION = 1;

/** Opts in to the `interrupted` stop reason on /v1/chat and /v1/conversations/:id. */
export const STOP_REASONS_HEADER = "x-assistant-stop-reasons";

// ── From the tool contract ──────────────────────────────────────────────────

export const ModelSchema = z.enum(["qwen", "claude"]);
export type Model = z.infer<typeof ModelSchema>;

export const ToolErrorCodeSchema = z.enum([
  "unknown_tool",
  "forbidden",
  "invalid_input",
  "invalid_output",
  "tool_failed",
  "step_cap",
  "egress_blocked",
]);

export const DraftStatusSchema = z.enum(["pending", "approved", "executed", "failed", "cancelled", "expired"]);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

/** The approval card: one-line title, the full text of what will happen, optional fields. */
export const DraftPreviewSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(20_000),
  fields: z
    .array(z.object({ label: z.string().min(1).max(60), value: z.string().max(2_000) }))
    .max(20)
    .optional(),
});
export type DraftPreview = z.infer<typeof DraftPreviewSchema>;

export const DraftSchema = z.object({
  id: z.uuid(),
  tool: z.string(),
  status: DraftStatusSchema,
  preview: DraftPreviewSchema,
  payload: z.unknown(),
  payloadHash: z.string().regex(/^[0-9a-f]{64}$/),
  originalPayload: z.unknown().optional(),
  privacy: z.enum(["private", "standard"]),
  taintedBy: z.array(z.string()),
  createdBy: z.object({
    userId: z.string(),
    model: ModelSchema,
    conversationId: z.string(),
    turnId: z.string(),
  }),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().optional(),
  decidedBy: z.string().optional(),
  cancelReason: z.string().max(500).optional(),
  result: z.unknown().optional(),
  error: z.string().optional(),
});
export type Draft = z.infer<typeof DraftSchema>;

export const DoctorResultSchema = z.object({
  status: z.enum(["ok", "fail", "skip"]),
  detail: z.string().max(300),
  fix: z.string().max(300).optional(),
});

// ── Chat ────────────────────────────────────────────────────────────────────

export const ChatRequestSchema = z.object({
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(20_000),
  think: z.boolean().optional(),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

/**
 * `interrupted`: the caller went away mid-answer (Majed talked over a live
 * voice answer, or pressed Stop); `answer` is the text streamed or spoken
 * before that. The brain sends it only to a client that opts in with
 * STOP_REASONS_HEADER, as this panel does; everyone else gets `error`.
 */
export const StopReasonSchema = z.enum(["answered", "step_cap", "claude_limit", "error", "interrupted"]);
export type StopReason = z.infer<typeof StopReasonSchema>;

export const ChatEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("turn.started"),
    turnId: z.uuid(),
    conversationId: z.uuid(),
    model: ModelSchema,
    reason: z.enum(["default", "asked", "task"]),
  }),
  z.object({ type: z.literal("text.delta"), text: z.string() }),
  z.object({
    type: z.literal("tool.call"),
    tool: z.string(),
    ok: z.boolean(),
    kind: z.enum(["read", "draft"]).nullable(),
    errorCode: ToolErrorCodeSchema.nullable(),
    durationMs: z.number(),
  }),
  z.object({ type: z.literal("draft.created"), draft: DraftSchema }),
  z.object({
    type: z.literal("turn.finished"),
    turnId: z.uuid(),
    conversationId: z.uuid(),
    model: ModelSchema,
    answer: z.string(),
    stopReason: StopReasonSchema,
    toolCalls: z.number().int(),
    durationMs: z.number(),
    costUsd: z.number().nullable(),
  }),
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

// ── The socket (added 23 Dec) ───────────────────────────────────────────────

export const SocketTicketResponseSchema = z.object({ ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expiresAt: z.iso.datetime() });
export type SocketTicketResponse = z.infer<typeof SocketTicketResponseSchema>;

/** `id` is the client's own, and comes back on everything about that message. */
const SocketMessageId = z.string().min(1).max(64);
export const SocketClientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("chat"),
    id: SocketMessageId,
    /** ChatRequest without the voice fields: strict, so a socket can never send the spoken approval. */
    request: z.strictObject({ conversationId: ChatRequestSchema.shape.conversationId, message: ChatRequestSchema.shape.message, think: ChatRequestSchema.shape.think }),
  }),
  z.strictObject({ type: z.literal("stop"), id: SocketMessageId }),
  /** Asked before a chat is sent: a phone that changed networks has a socket that looks open and is not. */
  z.strictObject({ type: z.literal("ping") }),
]);
export type SocketClientMessage = z.infer<typeof SocketClientMessageSchema>;

export const SocketServerMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready"), role: z.enum(["owner", "admin"]) }),
  z.object({ type: z.literal("pong") }),
  /** The same events as /v1/chat, in the same order. */
  z.object({ type: z.literal("event"), id: SocketMessageId, event: ChatEventSchema }),
  /** Drafts waiting for Majed, sent when the number changes. Owner only. */
  z.object({ type: z.literal("drafts"), pending: z.number().int().min(0) }),
  /** `busy` and `renew` mean the message was not started, so it can safely go another way. */
  z.object({ type: z.literal("error"), id: SocketMessageId.nullable(), code: z.enum(["invalid_request", "forbidden", "busy", "renew", "internal"]), message: z.string() }),
]);
export type SocketServerMessage = z.infer<typeof SocketServerMessageSchema>;

/** What /api/assistant/socket gives the browser: the brain's ticket, plus where to use it. */
export const SocketTicketSchema = SocketTicketResponseSchema.extend({ url: z.string().regex(/^wss?:\/\//) });
export type SocketTicket = z.infer<typeof SocketTicketSchema>;

export const ConversationResponseSchema = z.object({
  conversationId: z.uuid(),
  turns: z.array(
    z.object({
      turnId: z.uuid(),
      createdAt: z.iso.datetime(),
      model: ModelSchema,
      request: z.string(),
      answer: z.string(),
      stopReason: StopReasonSchema,
    }),
  ),
});
export type ConversationResponse = z.infer<typeof ConversationResponseSchema>;

/** Mirrors ConversationListResponseSchema in the brain's api.ts: my past chats, newest first. */
export const ConversationListResponseSchema = z.object({
  conversations: z.array(
    z.object({
      conversationId: z.uuid(),
      title: z.string(),
      lastRequest: z.string(),
      startedAt: z.iso.datetime(),
      lastAt: z.iso.datetime(),
      turns: z.number().int(),
      voice: z.boolean(),
    }),
  ),
});
export type ConversationListResponse = z.infer<typeof ConversationListResponseSchema>;
export type ConversationSummary = ConversationListResponse["conversations"][number];

export const FeedbackRequestSchema = z.object({
  rating: z.enum(["up", "down"]),
  note: z.string().trim().max(2_000).optional(),
});

// ── Drafts ──────────────────────────────────────────────────────────────────

export const DraftListResponseSchema = z.object({ drafts: z.array(DraftSchema) });
export const DraftResponseSchema = z.object({ draft: DraftSchema });
export const ApproveRequestSchema = z.object({ payloadHash: z.string().regex(/^[0-9a-f]{64}$/) });
export const EditRequestSchema = z.object({ payload: z.unknown() });
export const CancelRequestSchema = z.object({ reason: z.string().trim().max(500).optional() });

// ── Status ──────────────────────────────────────────────────────────────────

export const StatusResponseSchema = z.object({
  apiVersion: z.number().int(),
  contractVersion: z.number().int(),
  role: z.enum(["owner", "admin"]),
  tools: z.array(z.object({ name: z.string(), kind: z.enum(["read", "draft"]) })),
  claude: z.object({
    allowed: z.boolean(),
    runs: z.number(),
    maxRuns: z.number(),
    costUsd: z.number(),
    maxUsd: z.number(),
  }),
  health: z
    .object({
      checkedAt: z.iso.datetime(),
      checks: z.array(DoctorResultSchema.extend({ name: z.string() })),
    })
    .nullable(),
  pendingDrafts: z.number().int().nullable(),
});
export type StatusResponse = z.infer<typeof StatusResponseSchema>;

// ── Live voice ──────────────────────────────────────────────────────────────

/**
 * POST /v1/voice/live/token (owner only): a LiveKit room on Majed's Mac for the
 * live-talk button. A copy of LiveTokenResponseSchema in majed-assistant
 * packages/voice/src/live-token-route.ts, stricter here: the phone only ever
 * connects over TLS, to a live- room, as majed.
 */
export const LiveRoomSchema = z.object({
  url: z.string().regex(/^wss:\/\/[^/\s]+(\/.*)?$/),
  token: z.string().min(1).max(4_000),
  room: z.string().regex(/^live-[0-9a-f-]{36}$/),
  identity: z.literal("majed"),
  expiresAt: z.iso.datetime(),
});
export type LiveRoom = z.infer<typeof LiveRoomSchema>;

/** The token route's own 503: the phone path isn't set up, or the LiveKit server or the worker isn't running. */
export const LiveUnavailableSchema = z.object({ error: z.object({ code: z.literal("live_unavailable"), message: z.string() }) });

// ── Errors ──────────────────────────────────────────────────────────────────

export const ApiErrorCodeSchema = z.enum([
  "unauthorized",
  "forbidden",
  "invalid_request",
  "not_found",
  "not_pending",
  "expired",
  "stale",
  "invalid_payload",
  "internal",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;
export const ApiErrorSchema = z.object({ error: z.object({ code: ApiErrorCodeSchema, message: z.string() }) });
