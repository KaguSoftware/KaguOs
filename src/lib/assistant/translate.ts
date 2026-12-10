/**
 * Turns the brain's chat events into the Vercel AI SDK's UI message stream,
 * which `useChat` reads. The brain speaks its own small format on purpose
 * (see majed-assistant/apps/brain/README.md); this is the one place that
 * knows both.
 *
 *   turn.started   → start (metadata: conversation, turn, model), start-step, text-start
 *   text.delta     → text-delta
 *   tool.call      → data-tool
 *   draft.created  → data-draft
 *   turn.finished  → the streamed text is replaced with the final answer
 *                    (reset-step, then the tool and draft parts again, then
 *                    the answer), finish-step, finish (metadata: stop reason…)
 */
import type { UIMessage, UIMessageChunk } from "ai";
import type { ChatEvent, ConversationResponse, Draft, Model, StopReason } from "./brain-api";

export type AssistantMetadata = {
  conversationId?: string;
  turnId?: string;
  model?: Model;
  reason?: "default" | "asked" | "task";
  stopReason?: StopReason;
  toolCalls?: number;
  durationMs?: number;
  costUsd?: number | null;
};

export type ToolCallData = Omit<Extract<ChatEvent, { type: "tool.call" }>, "type">;

export type AssistantDataParts = {
  tool: ToolCallData;
  draft: Draft;
};

export type AssistantUIMessage = UIMessage<AssistantMetadata, AssistantDataParts>;
export type AssistantChunk = UIMessageChunk<AssistantMetadata, AssistantDataParts>;

const FINISH_REASON: Record<StopReason, "stop" | "other" | "error"> = {
  answered: "stop",
  step_cap: "other",
  claude_limit: "other",
  error: "error",
  interrupted: "other",
};

/** A stored conversation as chat messages: what reopening a chat shows, typed or spoken. */
export function conversationMessages(conversation: ConversationResponse): AssistantUIMessage[] {
  return conversation.turns.flatMap((t): AssistantUIMessage[] => [
    { id: `${t.turnId}-q`, role: "user", parts: [{ type: "text", text: t.request }] },
    {
      id: t.turnId,
      role: "assistant",
      parts: [{ type: "text", text: t.answer }],
      metadata: { conversationId: conversation.conversationId, turnId: t.turnId, model: t.model, stopReason: t.stopReason },
    },
  ]);
}

export const BRAIN_STOPPED_EARLY = "The assistant stopped before it finished. Try again.";

export async function translate(
  events: AsyncIterable<ChatEvent>,
  write: (chunk: AssistantChunk) => void,
): Promise<void> {
  let started = false;
  let textId = "";
  const dataParts: AssistantChunk[] = [];

  for await (const event of events) {
    switch (event.type) {
      case "turn.started": {
        if (started) break;
        started = true;
        textId = `text-${event.turnId}`;
        write({
          type: "start",
          messageId: event.turnId,
          messageMetadata: {
            conversationId: event.conversationId,
            turnId: event.turnId,
            model: event.model,
            reason: event.reason,
          },
        });
        write({ type: "start-step" });
        write({ type: "text-start", id: textId });
        break;
      }
      case "text.delta": {
        if (!started || event.text === "") break;
        write({ type: "text-delta", id: textId, delta: event.text });
        break;
      }
      case "tool.call": {
        if (!started) break;
        const { tool, ok, kind, errorCode, durationMs } = event;
        const chunk: AssistantChunk = { type: "data-tool", data: { tool, ok, kind, errorCode, durationMs } };
        dataParts.push(chunk);
        write(chunk);
        break;
      }
      case "draft.created": {
        if (!started) break;
        const chunk: AssistantChunk = { type: "data-draft", id: event.draft.id, data: event.draft };
        dataParts.push(chunk);
        write(chunk);
        break;
      }
      case "turn.finished": {
        if (!started) break;
        // The final answer replaces whatever streamed.
        write({ type: "text-end", id: textId });
        write({ type: "reset-step" });
        for (const chunk of dataParts) write(chunk);
        const answerId = `answer-${event.turnId}`;
        write({ type: "text-start", id: answerId });
        if (event.answer) write({ type: "text-delta", id: answerId, delta: event.answer });
        write({ type: "text-end", id: answerId });
        write({ type: "finish-step" });
        write({
          type: "finish",
          finishReason: FINISH_REASON[event.stopReason],
          messageMetadata: {
            conversationId: event.conversationId,
            turnId: event.turnId,
            model: event.model,
            stopReason: event.stopReason,
            toolCalls: event.toolCalls,
            durationMs: event.durationMs,
            costUsd: event.costUsd,
          },
        });
        return;
      }
    }
  }

  // The stream ended without turn.finished: the brain crashed or the tunnel dropped.
  if (started) write({ type: "text-end", id: textId });
  write({ type: "error", errorText: BRAIN_STOPPED_EARLY });
}
