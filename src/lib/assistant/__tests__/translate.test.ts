import { describe, expect, it } from "vitest";
import { BRAIN_STOPPED_EARLY, translate, type AssistantChunk } from "../translate";
import type { ChatEvent } from "../brain-api";
import { CONVERSATION, SPOKEN, TURN, draft, interruptedTurn, turn } from "./fixtures";

async function run(events: ChatEvent[]): Promise<AssistantChunk[]> {
  const out: AssistantChunk[] = [];
  async function* gen() {
    yield* events;
  }
  await translate(gen(), (c) => out.push(c));
  return out;
}

describe("chat translation to the AI SDK stream", () => {
  it("translate: starts the message with the turn id, conversation id and model", async () => {
    const [start] = await run(turn);
    expect(start).toEqual({
      type: "start",
      messageId: TURN,
      messageMetadata: { conversationId: CONVERSATION, turnId: TURN, model: "claude", reason: "asked" },
    });
  });

  it("translate: the final answer replaces the streamed text, keeping the tool and draft parts", async () => {
    const chunks = await run(turn);
    const reset = chunks.findIndex((c) => c.type === "reset-step");
    expect(reset).toBeGreaterThan(0);
    const after = chunks.slice(reset + 1);
    expect(after.map((c) => c.type)).toEqual(["data-tool", "data-draft", "text-start", "text-delta", "text-end", "finish-step", "finish"]);
    expect(after.find((c) => c.type === "text-delta")).toMatchObject({ delta: "I drafted the note. Approve it in the inbox." });
    expect(after.find((c) => c.type === "data-draft")).toMatchObject({ id: draft.id, data: draft });
  });

  it("translate: finish carries the stop reason and maps it to a finish reason", async () => {
    const chunks = await run(turn.map((e) => (e.type === "turn.finished" ? { ...e, stopReason: "claude_limit" } : e)) as ChatEvent[]);
    expect(chunks.at(-1)).toMatchObject({ type: "finish", finishReason: "other", messageMetadata: { stopReason: "claude_limit", toolCalls: 1 } });
  });

  it("translate: an interrupted turn ends as an answer with only the spoken text, not an error", async () => {
    const chunks = await run(interruptedTurn);
    const after = chunks.slice(chunks.findIndex((c) => c.type === "reset-step") + 1);
    expect(after.filter((c) => c.type === "text-delta")).toEqual([{ type: "text-delta", id: `answer-${TURN}`, delta: SPOKEN }]);
    expect(chunks.at(-1)).toMatchObject({ type: "finish", finishReason: "other", messageMetadata: { stopReason: "interrupted" } });
    expect(chunks.some((c) => c.type === "error")).toBe(false);
  });

  it("translate: a stream that ends without turn.finished ends with an error part", async () => {
    const chunks = await run(turn.slice(0, 3));
    expect(chunks.at(-1)).toEqual({ type: "error", errorText: BRAIN_STOPPED_EARLY });
    expect(chunks.some((c) => c.type === "finish")).toBe(false);
  });

  it("translate: ignores events that arrive before turn.started", async () => {
    const chunks = await run([{ type: "text.delta", text: "stray" }, ...turn]);
    expect(chunks[0]?.type).toBe("start");
    expect(chunks.some((c) => c.type === "text-delta" && c.delta === "stray")).toBe(false);
  });
});
