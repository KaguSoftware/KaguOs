import { describe, expect, it } from "vitest";
import { readChatEvents } from "../sse";
import { chunked, interruptedTurn, sse, turn } from "./fixtures";

async function collect(body: ReadableStream<Uint8Array>) {
  const out = [];
  for await (const event of readChatEvents(body)) out.push(event);
  return out;
}

describe("brain SSE reader", () => {
  it("brain SSE reader: reads every event when chunks split lines and multibyte characters", async () => {
    const events = [...turn];
    events[1] = { type: "text.delta", text: "Merhaba, مرحبا " };
    expect(await collect(chunked(sse(events), 5))).toEqual(events);
  });

  it("brain SSE reader: drops blocks that aren't valid brain events", async () => {
    const body = `data: {"type":"text.delta","text":"ok"}\n\ndata: not json\n\ndata: {"type":"run.tool","cmd":"rm -rf"}\n\n: comment\n\n`;
    expect(await collect(chunked(body))).toEqual([{ type: "text.delta", text: "ok" }]);
  });

  it("brain SSE reader: keeps a turn.finished with the interrupted stop reason (it used to be dropped)", async () => {
    expect(await collect(chunked(sse(interruptedTurn)))).toEqual(interruptedTurn);
  });

  it("brain SSE reader: still drops a stop reason the brain doesn't send", async () => {
    const finished = { ...interruptedTurn[3], stopReason: "cancelled" };
    expect(await collect(chunked(sse([finished])))).toEqual([]);
  });

  it("brain SSE reader: reads a final event with no trailing blank line", async () => {
    expect(await collect(chunked(`data: {"type":"text.delta","text":"end"}`))).toEqual([{ type: "text.delta", text: "end" }]);
  });
});
