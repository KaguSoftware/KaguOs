import type { ChatEvent, Draft } from "../brain-api";

export const TURN = "11111111-1111-4111-8111-111111111111";
export const CONVERSATION = "22222222-2222-4222-8222-222222222222";
export const DRAFT_ID = "33333333-3333-4333-8333-333333333333";
export const HASH = "a".repeat(64);

export const draft: Draft = {
  id: DRAFT_ID,
  tool: "dummy_add_note",
  status: "pending",
  preview: { title: "Add a note: buy milk", body: "buy milk" },
  payload: { text: "buy milk" },
  payloadHash: HASH,
  privacy: "standard",
  taintedBy: [],
  createdBy: { userId: "u", model: "claude", conversationId: CONVERSATION, turnId: TURN },
  createdAt: "2026-12-05T10:00:00.000Z",
  expiresAt: "2026-12-06T10:00:00.000Z",
};

export const turn: ChatEvent[] = [
  { type: "turn.started", turnId: TURN, conversationId: CONVERSATION, model: "claude", reason: "asked" },
  { type: "text.delta", text: "Drafting " },
  { type: "tool.call", tool: "dummy_add_note", ok: true, kind: "draft", errorCode: null, durationMs: 12 },
  { type: "draft.created", draft },
  { type: "text.delta", text: "it now" },
  {
    type: "turn.finished",
    turnId: TURN,
    conversationId: CONVERSATION,
    model: "claude",
    answer: "I drafted the note. Approve it in the inbox.",
    stopReason: "answered",
    toolCalls: 1,
    durationMs: 900,
    costUsd: 0.01,
  },
];

/** What was actually said before Majed talked over the answer; the brain stores only this. */
export const SPOKEN = "Tomorrow you have the design review at ten.";

/** A turn Majed cut off: the brain keeps the spoken text and says `interrupted` (opt-in clients only). */
export const interruptedTurn: ChatEvent[] = [
  { type: "turn.started", turnId: TURN, conversationId: CONVERSATION, model: "qwen", reason: "default" },
  { type: "text.delta", text: SPOKEN },
  { type: "text.delta", text: " Then lunch with" },
  {
    type: "turn.finished",
    turnId: TURN,
    conversationId: CONVERSATION,
    model: "qwen",
    answer: SPOKEN,
    stopReason: "interrupted",
    toolCalls: 0,
    durationMs: 1200,
    costUsd: null,
  },
];

export function sse(events: unknown[]): string {
  return events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

/** A body that arrives in awkward pieces, the way a tunnel delivers it. */
export function chunked(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
}

/** The brain's answer to POST /v1/voice/live/token (majed-assistant packages/voice/src/live-token-route.ts). */
export const liveRoom = {
  url: "wss://mac.tailnet.ts.net:7443",
  token: "header.payload.signature",
  room: "live-44444444-4444-4444-8444-444444444444",
  identity: "majed",
  expiresAt: "2026-12-09T18:00:00.000Z",
};
