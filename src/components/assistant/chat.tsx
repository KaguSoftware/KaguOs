"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUp, Square, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { loadVoiceChat, rateTurn } from "@/lib/actions/assistant";
import type { LiveLine } from "@/lib/assistant/live-talk";
import { assistantSocket, socketTransport } from "@/lib/assistant/socket";
import type { AssistantUIMessage } from "@/lib/assistant/translate";
import { haptic } from "@/lib/native-bridge";
import { isTouchDevice, useIsTouch } from "@/lib/use-touch";
import { cn } from "@/lib/utils";
import { DraftCard } from "./draft-card";
import { LiveTalkButton } from "./live-talk-button";
import { StartExamples } from "./start-examples";
import { useKeyboardInset } from "./use-keyboard-inset";

/** `interrupted` gets a label instead: what was said before the cut-off is a normal answer, not a failure. */
const STOP_NOTES = {
  step_cap: "Stopped after 8 tool calls; this is what it found so far.",
  claude_limit: "Today's Claude limit is reached.",
  error: "Something went wrong on the assistant's side.",
} as const;

/** The conversation id rides along with every assistant message's metadata. */
function lastConversationId(messages: AssistantUIMessage[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const id = messages[i].metadata?.conversationId;
    if (id) return id;
  }
  return undefined;
}

function textOf(message: AssistantUIMessage): string {
  return message.parts
    .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("");
}

/** The brain keeps the history, so each request carries only the newest message and the conversation id. */
const serverRoute = new DefaultChatTransport<AssistantUIMessage>({
  api: "/api/assistant/chat",
  prepareSendMessagesRequest: ({ messages, body }) => {
    const last = messages[messages.length - 1];
    const conversationId = typeof body?.conversationId === "string" ? body.conversationId : undefined;
    return { body: { message: last ? textOf(last) : "", ...(conversationId ? { conversationId } : {}) } };
  },
});

/** Straight to the Mac when the line is open, through Kagu OS's server when it isn't. */
const transport = socketTransport(assistantSocket, serverRoute);

/**
 * The chat last on this screen, in this page's memory only. Coming back from another tab, or a refresh after an
 * approval, shows it at once with its draft cards, which the saved copy doesn't have.
 */
let recent: AssistantUIMessage[] = [];

export function AssistantChat({
  initialMessages = [],
  openConversation = null,
  history = null,
  isOwner,
  offline,
  ready = false,
}: {
  initialMessages?: AssistantUIMessage[];
  /** The conversation being reopened, whose messages come in as `history`. */
  openConversation?: string | null;
  /** Its saved messages once they are in; `value` is null when it isn't this user's or is gone. */
  history?: { value: AssistantUIMessage[] | null } | null;
  isOwner: boolean;
  offline: string | null;
  /** The Mac has answered, so it is known who this is and that a question will get through. */
  ready?: boolean;
}) {
  const { messages, sendMessage, status, stop, error, setMessages } = useChat<AssistantUIMessage>({
    messages: openConversation && lastConversationId(recent) === openConversation ? recent : initialMessages,
    transport,
  });

  const opening = openConversation !== null && history === null && messages.length === 0;

  // The conversation id comes back on every answer; "New conversation" clears the messages, and with them the id.
  const conversationId = lastConversationId(messages);

  // Put it in the URL so a reload on the phone keeps the thread.
  useEffect(() => {
    if (!conversationId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("c") === conversationId) return;
    url.searchParams.set("c", conversationId);
    window.history.replaceState(null, "", url);
  }, [conversationId]);

  const [input, setInput] = useState("");
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    if (!busy) recent = messages;
  }, [busy, messages]);
  // The saved messages, once: not over a longer chat already on screen, not into an answer, not again after a refresh.
  const opened = useRef(false);
  useEffect(() => {
    if (!history || busy || opened.current) return;
    opened.current = true;
    const saved = history.value ?? [];
    setMessages((shown) => (shown.length >= saved.length ? shown : saved));
  }, [history, busy, setMessages]);
  const endRef = useRef<HTMLDivElement>(null);
  const touch = useIsTouch();

  // On a phone the composer rides on top of the keyboard instead of ending up behind it.
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useKeyboardInset(rootRef, formRef);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, status]);

  // Live talk writes itself into the chat as it is said. When it ends, the saved
  // voice chat replaces those lines, so it reads, rates and continues like any other.
  const [liveLines, setLiveLines] = useState<LiveLine[]>([]);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  useEffect(() => {
    if (liveLines.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [liveLines]);

  async function liveEnded(spoke: boolean) {
    if (!spoke) return;
    // The brain stores the last answer (or the part that was heard) a moment after the room closes.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const saved = await loadVoiceChat().catch(() => null);
    if (saved?.length) {
      setMessages(saved);
      setLiveLines([]);
      setLiveNote(null);
    } else {
      setLiveNote("This is what was said. The saved copy is under History.");
    }
  }

  function send(text: string) {
    haptic();
    void sendMessage({ text }, { body: conversationId ? { conversationId } : {} });
  }

  function submit() {
    const text = input.trim();
    if (!text || busy || opening) return;
    setInput("");
    send(text);
  }

  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Puts the start of a message in the box, with the cursor after it. Something already typed is left alone. */
  function startWith(text: string) {
    if (!input.trim()) flushSync(() => setInput(text));
    // Straight from the tap: an iPhone opens the keyboard only then.
    const box = inputRef.current;
    box?.focus();
    box?.setSelectionRange(box.value.length, box.value.length);
  }

  function newChat() {
    stop();
    setMessages([]);
    const url = new URL(window.location.href);
    url.searchParams.delete("c");
    window.history.replaceState(null, "", url);
  }

  return (
    <div ref={rootRef} className="flex min-h-[calc(100dvh-16rem)] flex-col pb-[var(--kb,0px)]">
      {offline && (
        <p className="mb-4 rounded-md border border-amber/25 bg-amber/10 px-3 py-2 text-[calc(13px*var(--text-scale,1))] text-amber" role="status">
          {offline}
        </p>
      )}

      {/* While live talk is on, its particle field (live-field.tsx) covers the bottom half of
          the screen, brightest at the bottom and fading out by the midpoint. Extra space under
          the list lifts the newest transcript line to about two thirds of the way up the field,
          where the particles are faint: a third of the visible height, less what already sits
          below the list (the phone tab bar, and about 9rem of composer and its top margin).
          Keyed off the field's own marker, so it follows the field without any state here. */}
      <div
        className="flex-1 space-y-5 [body:has([data-live-field])_&]:pb-[max(0px,calc((100dvh-var(--kb,0px))*0.33-var(--tabbar-h,0px)-9rem))]"
        aria-live="polite"
        aria-busy={busy}
      >
        {opening && <p className="py-10 text-center text-[calc(15px*var(--text-scale,1))] text-muted motion-safe:animate-pulse">Opening this chat…</p>}
        {!opening && messages.length === 0 && liveLines.length === 0 && (
          <div className="py-10 text-center text-muted">
            <p className="text-[calc(15px*var(--text-scale,1))]">Ask about your day, your projects or your mail.</p>
            <p className="mt-1 text-[calc(13px*var(--text-scale,1))] text-faint">
              Qwen answers by default. Start with &ldquo;ask Claude&rdquo; for harder jobs.
            </p>
            {ready && !offline && <StartExamples isOwner={isOwner} onSend={send} onStart={startWith} />}
          </div>
        )}
        {messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} text={textOf(m)} /> : <AssistantTurn key={m.id} message={m} isOwner={isOwner} streaming={busy && m.id === messages[messages.length - 1]?.id} />))}
        {status === "submitted" && <p className="text-[calc(13px*var(--text-scale,1))] text-faint motion-safe:animate-pulse">Thinking…</p>}
        {liveLines.map((line) =>
          line.from === "user" ? (
            <UserBubble key={line.id} text={line.text} />
          ) : (
            <div key={line.id} className="max-w-full">
              <div className="mb-1">
                <Badge tone="neutral">Live</Badge>
              </div>
              <p className="text-[calc(15px*var(--text-scale,1))] leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{line.text}</p>
            </div>
          ),
        )}
        {liveNote && <p className="text-[calc(13px*var(--text-scale,1))] text-faint">{liveNote}</p>}
        {error && (
          <p className="text-[calc(13px*var(--text-scale,1))] text-danger" role="alert">
            {friendlyError(error)}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        ref={formRef}
        // --kb / --kb-safe: the keyboard's height, set by useKeyboardInset. The curve is the keyboard's own.
        // --tabbar-h: the phone tab bar (0px on md+ and while the keyboard is up), which the
        // composer rides on top of. The tab bar already covers the home indicator, so the safe-area
        // padding only counts for whatever of it the tab bar doesn't: max() leaves 0.75rem when the
        // bar is there, and the full inset when it isn't.
        // z-16: above live talk's particle field (z-15, live-field.tsx) and below the phone bars
        // (z-20), so the opaque composer keeps the typed text, the status label and End readable
        // and the particles rise from behind it. While the field is up, a short bg-coloured lip
        // above the border lets them fade out before they reach it instead of being cut off.
        className="sticky z-[16] bottom-[calc(var(--kb,0px)+var(--tabbar-h,0px))] mt-6 border-t border-line bg-bg pt-3 [body:has([data-live-field])_&]:before:pointer-events-none [body:has([data-live-field])_&]:before:absolute [body:has([data-live-field])_&]:before:inset-x-0 [body:has([data-live-field])_&]:before:bottom-full [body:has([data-live-field])_&]:before:h-6 [body:has([data-live-field])_&]:before:bg-linear-to-t [body:has([data-live-field])_&]:before:from-bg [body:has([data-live-field])_&]:before:to-transparent pb-[max(0.75rem,calc(var(--kb-safe,env(safe-area-inset-bottom))-var(--tabbar-h,0px)))] motion-safe:transition-[bottom] motion-safe:duration-[250ms] motion-safe:ease-[cubic-bezier(0.38,0.7,0.125,1)]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {isOwner && (
          <LiveTalkButton
            onTranscript={(lines) => {
              setLiveLines(lines);
              if (lines.length === 0) setLiveNote(null);
            }}
            onEnded={(spoke) => void liveEnded(spoke)}
          />
        )}
        <div className="flex items-end gap-2">
          <label htmlFor="assistant-input" className="sr-only">
            Message the assistant
          </label>
          <textarea
            id="assistant-input"
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              // Checked while typing, so sending doesn't have to wait for it.
              void assistantSocket.alive();
            }}
            onKeyDown={(e) => {
              // Enter sends on a keyboard. On a phone Return is a new line, as in
              // Messages, and the send button sends.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !isTouchDevice()) {
                e.preventDefault();
                submit();
              }
            }}
            enterKeyHint={touch ? "enter" : "send"}
            rows={Math.min(6, Math.max(1, input.split("\n").length))}
            maxLength={20_000}
            placeholder="Message the assistant"
            className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-line bg-raised px-3 py-2.5 text-[calc(16px*var(--text-scale,1))] text-ink placeholder:text-faint focus:border-primary-dim focus:outline-none"
          />
          {busy ? (
            <Button type="button" variant="outline" onClick={() => stop()} aria-label="Stop" className="h-11 w-11 shrink-0 p-0">
              <Square className="size-4" aria-hidden />
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              disabled={!input.trim() || opening}
              aria-label="Send"
              // On a phone a tap here would take the focus off the box and drop the
              // keyboard after every message. Keeping it lets the next line follow.
              onMouseDown={(e) => {
                if (isTouchDevice()) e.preventDefault();
              }}
              className="h-11 w-11 shrink-0 p-0"
            >
              <ArrowUp className="size-5" aria-hidden />
            </Button>
          )}
        </div>
        {messages.length > 0 && !busy && (
          <button type="button" onClick={newChat} className="relative mt-2 text-xs text-faint hover:text-muted touch:mt-3 touch:py-1 touch:after:absolute touch:after:-inset-x-2 touch:after:-inset-y-2.5">
            New conversation
          </button>
        )}
      </form>
    </div>
  );
}

function friendlyError(error: Error): string {
  // The route answers errors as { error: { message } }; useChat hands us the body text.
  try {
    const parsed = JSON.parse(error.message) as { error?: { message?: string } };
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    /* not JSON */
  }
  return error.message || "Something went wrong. Try again.";
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-lg bg-raised px-3 py-2 text-[calc(15px*var(--text-scale,1))] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        {text}
      </p>
    </div>
  );
}

function AssistantTurn({ message, isOwner, streaming }: { message: AssistantUIMessage; isOwner: boolean; streaming: boolean }) {
  const meta = message.metadata ?? {};
  const text = textOf(message);
  const tools = message.parts.filter((p) => p.type === "data-tool");
  const drafts = message.parts.filter((p) => p.type === "data-draft");
  const interrupted = meta.stopReason === "interrupted";
  const stopNote = meta.stopReason && meta.stopReason !== "answered" && meta.stopReason !== "interrupted" ? STOP_NOTES[meta.stopReason] : null;

  return (
    <div className="max-w-full">
      <div className="mb-1 flex items-center gap-2">
        {meta.model && <Badge tone={meta.model === "claude" ? "info" : "neutral"}>{meta.model === "claude" ? "Claude" : "Qwen"}</Badge>}
        {interrupted && (
          <span className="text-xs text-faint" title="Cut off mid-answer; this is the part that was said.">
            interrupted
            <span className="hidden touch:inline">: cut off mid-answer</span>
          </span>
        )}
        {tools.length > 0 && (
          <span className="text-xs text-faint">
            {tools.length} tool {tools.length === 1 ? "call" : "calls"}
          </span>
        )}
      </div>

      {tools.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Tools used">
          {tools.map((t, i) => (
            <li key={i}>
              <span
                className={cn(
                  "inline-flex rounded-full border px-2 py-px font-mono text-[calc(12px*var(--text-scale,1))]",
                  t.data.ok ? "border-line text-muted" : "border-danger/30 text-danger",
                )}
                title={t.data.ok ? `${t.data.durationMs} ms` : (t.data.errorCode ?? "failed")}
              >
                {t.data.tool}
                {/* The reason lives in the tooltip on a desktop; a phone has no hover, so it shows. */}
                {!t.data.ok && <span className="hidden touch:inline"> · {t.data.errorCode ?? "failed"}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {text && <p className="text-[calc(15px*var(--text-scale,1))] leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{text}</p>}
      {streaming && !text && tools.length === 0 && <p className="text-[calc(13px*var(--text-scale,1))] text-faint motion-safe:animate-pulse">Working…</p>}

      {drafts.length > 0 && (
        <div className="mt-3 space-y-2">
          {drafts.map((d) => (
            <DraftCard key={d.data.id} draft={d.data} canDecide={isOwner} compact />
          ))}
        </div>
      )}

      {stopNote && <p className="mt-2 text-xs text-amber">{stopNote}</p>}
      {!streaming && meta.turnId && <Rating turnId={meta.turnId} />}
    </div>
  );
}

function Rating({ turnId }: { turnId: string }) {
  const [rated, setRated] = useState<"up" | "down" | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function rate(rating: "up" | "down") {
    setRated(rating);
    startTransition(async () => {
      const result = await rateTurn(turnId, rating).catch(() => ({ ok: false as const, message: "Couldn't save the rating." }));
      if (!result.ok) {
        setRated(null);
        toast.error(result.message);
      }
    });
  }

  return (
    // Touch: a 26px button (14px icon + 12px padding) grown by 9px each side = a 44px hit area;
    // the 20px gap keeps the two areas from overlapping.
    <div className="mt-1.5 flex gap-1 touch:gap-5">
      {(["up", "down"] as const).map((r) => {
        const Icon = r === "up" ? ThumbsUp : ThumbsDown;
        return (
          <button
            key={r}
            type="button"
            disabled={pending || rated !== null}
            onClick={() => rate(r)}
            aria-label={r === "up" ? "Good answer" : "Bad answer"}
            aria-pressed={rated === r}
            className={cn(
              "relative rounded-md p-1.5 text-faint touch:after:absolute touch:after:-inset-[9px] hover:bg-raised hover:text-muted disabled:hover:bg-transparent",
              rated === r && "text-primary-dim",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
