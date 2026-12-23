/**
 * The panel's open line to the assistant: one WebSocket from this browser
 * straight to Majed's Mac, so a message doesn't go through Vercel and back.
 *
 *   1. POST /api/assistant/socket: Kagu OS's server checks the admin and asks
 *      the brain for a ticket (one use, 30 seconds).
 *   2. The browser opens the socket with the ticket. The gate lets nothing
 *      else in without its key.
 *
 * It only makes things faster. When it isn't open, the chat goes through
 * /api/assistant/chat as before, and a message is never sent both ways: it
 * goes the other way only when the brain said it did not start it, or when it
 * was never sent. Approving, editing and cancelling drafts never use it.
 */
import type { ChatTransport } from "ai";
import { SocketServerMessageSchema, SocketTicketSchema, type ChatEvent, type SocketClientMessage, type SocketServerMessage } from "./brain-api";
import { translate, type AssistantChunk, type AssistantUIMessage } from "./translate";

const PROTOCOL = "assistant.v1";
/** The brain ends a socket after 10 minutes, so the admin check is made again: get a new ticket. */
const CLOSE_RENEW = 4001;
/** Heard from the Mac this recently, the line is taken to be alive. */
const FRESH_MS = 5_000;
const PONG_MS = 1_500;
const HEARTBEAT_MS = 20_000;
/** An unused tab lets its socket go. */
const HIDDEN_MS = 60_000;
const RETRY_MS = [2_000, 10_000, 30_000, 120_000];

type Turn = { push: (event: ChatEvent) => void; fail: (error: SocketTurnError) => void };

export class SocketTurnError extends Error {
  /** `notStarted`: the brain did nothing with the message, so it may go another way. */
  constructor(message: string, readonly notStarted: boolean) {
    super(message);
    this.name = "SocketTurnError";
  }
}

export type SocketDeps = {
  fetch?: typeof fetch;
  WebSocket?: typeof WebSocket;
  now?: () => number;
};

export class AssistantSocket {
  private ws: WebSocket | undefined;
  private ready = false;
  private wanted = false;
  private opening = false;
  private tries = 0;
  private heard = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private hide: ReturnType<typeof setTimeout> | undefined;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private readonly turns = new Map<string, Turn>();
  private pongs: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();
  /** Drafts waiting for Majed, or null when the socket hasn't said. */
  pendingDrafts: number | null = null;

  constructor(private readonly deps: SocketDeps = {}) {}

  /** For useSyncExternalStore. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  /** Opens the line and keeps it open. */
  start(): void {
    this.wanted = true;
    this.tries = 0;
    void this.open();
  }

  stop(): void {
    this.wanted = false;
    clearTimeout(this.retry);
    clearTimeout(this.hide);
    this.drop();
  }

  /** The tab came to the front, or went to the back. A phone kills sockets there without telling anyone. */
  setVisible(visible: boolean): void {
    clearTimeout(this.hide);
    if (visible) {
      this.wanted = true;
      this.tries = 0;
      if (this.ready) void this.alive();
      else void this.open();
    } else {
      const letGo = () => {
        // Not in the middle of an answer.
        if (this.turns.size === 0) this.stop();
        else this.hide = setTimeout(letGo, HIDDEN_MS);
      };
      this.hide = setTimeout(letGo, HIDDEN_MS);
    }
  }

  private async open(): Promise<void> {
    clearTimeout(this.retry);
    if (!this.wanted || this.ws || this.opening) return;
    this.opening = true;
    try {
      const response = await (this.deps.fetch ?? fetch)("/api/assistant/socket", { method: "POST", cache: "no-store" });
      const ticket = response.ok ? SocketTicketSchema.safeParse(await response.json()) : undefined;
      if (!ticket?.success) return this.again();
      if (!this.wanted) return;
      this.connect(ticket.data.url, ticket.data.ticket);
    } catch {
      this.again();
    } finally {
      this.opening = false;
    }
  }

  private connect(url: string, ticket: string): void {
    const Socket = this.deps.WebSocket ?? WebSocket;
    const ws = new Socket(url, [PROTOCOL, `ticket.${ticket}`]);
    this.ws = ws;
    ws.onmessage = (event: MessageEvent) => {
      if (this.ws === ws) this.receive(event.data);
    };
    ws.onclose = (event: CloseEvent) => {
      if (this.ws !== ws) return;
      this.drop();
      // 4002 is "a newer tab took this place": coming back by itself would push that one out.
      if (event.code === CLOSE_RENEW) void this.open();
      else if (event.code !== 4002) this.again();
    };
  }

  private again(): void {
    if (!this.wanted) return;
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.open(), RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]);
  }

  /** Forgets the socket. Answers under way end as cut off. */
  private drop(): void {
    const ws = this.ws;
    this.ws = undefined;
    this.ready = false;
    clearInterval(this.heartbeat);
    ws?.close();
    for (const turn of [...this.turns.values()]) turn.fail(new SocketTurnError("The connection to the assistant dropped. Look at the chat before you send that again.", false));
    this.turns.clear();
    this.setPending(null);
  }

  private setPending(count: number | null): void {
    if (count === this.pendingDrafts) return;
    this.pendingDrafts = count;
    for (const listener of this.listeners) listener();
  }

  private receive(data: unknown): void {
    this.heard = this.now();
    let message: SocketServerMessage;
    try {
      const parsed = SocketServerMessageSchema.safeParse(JSON.parse(String(data)));
      if (!parsed.success) return;
      message = parsed.data;
    } catch {
      return;
    }
    switch (message.type) {
      case "ready":
        this.ready = true;
        this.tries = 0;
        this.heartbeat = setInterval(() => void this.alive(), HEARTBEAT_MS);
        break;
      case "pong":
        for (const answered of this.pongs.splice(0)) answered();
        break;
      case "drafts":
        this.setPending(message.pending);
        break;
      case "event":
        this.turns.get(message.id)?.push(message.event);
        break;
      case "error":
        if (message.id) this.turns.get(message.id)?.fail(new SocketTurnError(message.message, message.code === "busy" || message.code === "renew"));
        break;
    }
  }

  private send(message: SocketClientMessage): void {
    this.ws?.send(JSON.stringify(message));
  }

  /**
   * Whether the Mac is at the other end right now. A phone that changed networks has a socket that looks open and
   * leads nowhere, so unless something just came through it, this asks and waits for the answer.
   */
  async alive(): Promise<boolean> {
    const ws = this.ws;
    if (!ws || !this.ready || ws.readyState !== 1) return false;
    if (this.now() - this.heard < FRESH_MS) return true;
    const answered = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), PONG_MS);
      this.pongs.push(() => {
        clearTimeout(timer);
        resolve(true);
      });
      this.send({ type: "ping" });
    });
    if (this.ws !== ws) return false;
    if (!answered) {
      this.drop();
      void this.open();
    }
    return answered;
  }

  /** Sends a message and gives its events. Throws a SocketTurnError when it is refused or the line drops. */
  async *chat(request: Extract<SocketClientMessage, { type: "chat" }>["request"], signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const id = crypto.randomUUID();
    const waiting: ChatEvent[] = [];
    let failed: Error | undefined;
    let wake = () => {};
    this.turns.set(id, {
      push: (event) => (waiting.push(event), wake()),
      fail: (error) => ((failed = error), wake()),
    });
    const abort = () => {
      this.send({ type: "stop", id });
      failed = new DOMException("Stopped", "AbortError");
      waiting.length = 0;
      wake();
    };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      this.send({ type: "chat", id, request });
      while (true) {
        const event = waiting.shift();
        if (event) {
          yield event;
          if (event.type === "turn.finished") return;
        } else if (failed) {
          throw failed;
        } else {
          await new Promise<void>((resolve) => (wake = resolve));
        }
      }
    } finally {
      signal?.removeEventListener("abort", abort);
      this.turns.delete(id);
    }
  }
}

function lastText(messages: AssistantUIMessage[]): string {
  return (messages[messages.length - 1]?.parts ?? []).flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
}

/** useChat's transport: the socket when it is open, `fallback` (the server route) when it isn't. */
export function socketTransport(socket: AssistantSocket, fallback: ChatTransport<AssistantUIMessage>): ChatTransport<AssistantUIMessage> {
  return {
    reconnectToStream: (options) => fallback.reconnectToStream(options),
    async sendMessages(options) {
      const { messages, abortSignal, body } = options;
      if (!(await socket.alive())) return fallback.sendMessages(options);
      const conversationId = (body as { conversationId?: unknown } | undefined)?.conversationId;
      const request = { message: lastText(messages), ...(typeof conversationId === "string" ? { conversationId } : {}) };
      const events = socket.chat(request, abortSignal);
      // The first event says the brain took it. Refused before that, it goes the other way.
      let first: IteratorResult<ChatEvent>;
      try {
        first = await events.next();
      } catch (error) {
        if (error instanceof SocketTurnError && error.notStarted) return fallback.sendMessages(options);
        throw error;
      }
      return new ReadableStream<AssistantChunk>({
        async start(controller) {
          try {
            await translate(withFirst(first, events), (chunk) => controller.enqueue(chunk));
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      });
    },
  };
}

async function* withFirst(first: IteratorResult<ChatEvent>, rest: AsyncGenerator<ChatEvent>): AsyncGenerator<ChatEvent> {
  if (first.done) return;
  yield first.value;
  yield* rest;
}

/** One line for the whole assistant section, whichever tab is open. */
export const assistantSocket = new AssistantSocket();
