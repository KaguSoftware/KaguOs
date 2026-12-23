/** The browser's socket: when it is used, when the chat goes through the server instead, and never both. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatTransport } from "ai";
import type { SocketClientMessage, SocketServerMessage } from "../brain-api";
import { AssistantSocket, socketTransport } from "../socket";
import type { AssistantChunk, AssistantUIMessage } from "../translate";
import { CONVERSATION, turn } from "./fixtures";

/** The Mac's end. `mute` is a line that looks open and leads nowhere. */
class FakeSocket {
  static all: FakeSocket[] = [];
  static mute = false;
  readyState = 1;
  sent: SocketClientMessage[] = [];
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(readonly url: string, readonly protocols: string[]) {
    FakeSocket.all.push(this);
    queueMicrotask(() => this.say({ type: "ready", role: "owner" }));
  }
  say(message: SocketServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  send(text: string) {
    const message = JSON.parse(text) as SocketClientMessage;
    this.sent.push(message);
    if (message.type === "ping" && !FakeSocket.mute) this.say({ type: "pong" });
  }
  close() {
    this.readyState = 3;
  }
  end(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  get chats() {
    return this.sent.filter((m) => m.type === "chat");
  }
}

const TICKET = "t".repeat(43);
let tickets: number;
let ticketStatus: number;
let socket: AssistantSocket;
let viaServer: number;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const line = () => FakeSocket.all[FakeSocket.all.length - 1];

const fallback = {
  sendMessages: async () => {
    viaServer++;
    return new ReadableStream<AssistantChunk>({ start: (c) => c.close() });
  },
  reconnectToStream: async () => null,
} as unknown as ChatTransport<AssistantUIMessage>;

function ask(text = "hey", signal?: AbortSignal) {
  return socketTransport(socket, fallback).sendMessages({
    chatId: "c",
    trigger: "submit-message",
    messageId: undefined,
    messages: [{ id: "1", role: "user", parts: [{ type: "text", text }] }],
    abortSignal: signal,
    body: { conversationId: CONVERSATION },
  } as Parameters<ChatTransport<AssistantUIMessage>["sendMessages"]>[0]);
}
async function read(stream: Awaited<ReturnType<typeof ask>>) {
  const chunks: unknown[] = [];
  const reader = stream.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
  return chunks;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  FakeSocket.mute = false;
  tickets = 0;
  viaServer = 0;
  ticketStatus = 200;
  socket = new AssistantSocket({
    WebSocket: FakeSocket as unknown as typeof WebSocket,
    fetch: (async () => {
      tickets++;
      return Response.json({ url: "wss://mac.example/v1/socket", ticket: TICKET, expiresAt: "2026-12-23T10:00:00.000Z" }, { status: ticketStatus });
    }) as unknown as typeof fetch,
  });
});
afterEach(() => {
  socket.stop();
  vi.useRealTimers();
});

describe("assistant socket", () => {
  it("socket: opens with the ticket as a protocol, never in the address", async () => {
    socket.start();
    await tick();
    expect(line().protocols).toEqual(["assistant.v1", `ticket.${TICKET}`]);
    expect(line().url).toBe("wss://mac.example/v1/socket");
  });

  it("chat: goes over the open socket with only the message and conversation, and reads like the server's stream", async () => {
    socket.start();
    await tick();
    const asked = ask("add a note");
    await tick();
    const [chat] = line().chats;
    expect(chat).toEqual({ type: "chat", id: expect.any(String), request: { message: "add a note", conversationId: CONVERSATION } });
    for (const event of turn) line().say({ type: "event", id: (chat as { id: string }).id, event });
    const chunks = await read(await asked);
    expect(chunks.map((c) => (c as AssistantChunk).type)).toEqual(expect.arrayContaining(["start", "data-draft", "finish"]));
    expect(JSON.stringify(chunks)).toContain("I drafted the note. Approve it in the inbox.");
    expect(viaServer).toBe(0);
  });

  it("chat: goes through the server while the socket isn't open", async () => {
    ticketStatus = 503;
    socket.start();
    await tick();
    await ask();
    expect(viaServer).toBe(1);
    expect(FakeSocket.all).toHaveLength(0);
  });

  it("chat: a line that looks open but is dead is found out before sending, so the message goes once, by the server", async () => {
    socket.start();
    await tick();
    const dead = line();
    FakeSocket.mute = true;
    await tick(6_000);
    const asked = ask();
    await tick(1_500);
    await asked;
    expect(viaServer).toBe(1);
    expect(dead.chats).toEqual([]);
    expect(FakeSocket.all.length).toBe(2);
  });

  it.each(["busy", "renew"] as const)("chat: refused as %s, it was not started, so it goes through the server", async (code) => {
    socket.start();
    await tick();
    const asked = ask();
    await tick();
    line().say({ type: "error", id: (line().chats[0] as { id: string }).id, code, message: "x" });
    await asked;
    expect(viaServer).toBe(1);
  });

  it.each(["before", "after"] as const)("chat: the line dropping %s the first word is an error, never a second sending", async (when) => {
    socket.start();
    await tick();
    const asked = ask();
    const settled = asked.then(read).then(() => undefined, (error: Error) => error);
    await tick();
    if (when === "after") line().say({ type: "event", id: (line().chats[0] as { id: string }).id, event: turn[0] });
    await tick();
    line().end(1006);
    expect((await settled)?.message).toContain("dropped");
    expect(viaServer).toBe(0);
  });

  it("chat: Stop tells the Mac to stop, and what comes after is ignored", async () => {
    socket.start();
    await tick();
    const abort = new AbortController();
    const settled = ask("a story", abort.signal).then(read).then(() => undefined, (error: Error) => error);
    await tick();
    const id = (line().chats[0] as { id: string }).id;
    line().say({ type: "event", id, event: turn[0] });
    await tick();
    abort.abort();
    expect((await settled)?.name).toBe("AbortError");
    expect(line().sent[line().sent.length - 1]).toEqual({ type: "stop", id });
    line().say({ type: "event", id, event: turn[1] });
  });

  it("socket: renews with a new ticket at the brain's 10 minutes, but doesn't push a newer tab out", async () => {
    socket.start();
    await tick();
    line().end(4001);
    await tick();
    expect([tickets, FakeSocket.all.length]).toEqual([2, 2]);
    line().end(4002);
    await tick(300_000);
    expect(tickets).toBe(2);
  });

  it("socket: a Mac that is off is asked less and less often", async () => {
    ticketStatus = 503;
    socket.start();
    await tick(600_000);
    expect(tickets).toBeLessThan(10);
    expect(tickets).toBeGreaterThan(3);
  });

  it("socket: a tab in the back lets go after a minute, not during an answer, and comes back when shown", async () => {
    socket.start();
    await tick();
    void ask().then(read).catch(() => {});
    await tick();
    const id = (line().chats[0] as { id: string }).id;
    line().say({ type: "event", id, event: turn[0] });
    socket.setVisible(false);
    await tick(61_000);
    expect(line().readyState).toBe(1);
    for (const event of turn.slice(1)) line().say({ type: "event", id, event });
    await tick(61_000);
    expect(line().readyState).toBe(3);
    socket.setVisible(true);
    await tick();
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("socket: tells the tabs how many drafts wait, and forgets it when it closes", async () => {
    const heard = vi.fn();
    socket.subscribe(heard);
    socket.start();
    await tick();
    line().say({ type: "drafts", pending: 2 });
    expect(socket.pendingDrafts).toBe(2);
    line().end(1006);
    expect(socket.pendingDrafts).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
