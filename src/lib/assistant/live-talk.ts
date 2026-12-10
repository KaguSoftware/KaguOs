/**
 * The live-talk button's logic, without LiveKit: the component adapts a
 * livekit-client Room to `LiveRoom` and forwards its events, so this runs in
 * plain Node tests.
 *
 * Mirrors the Mac's live conversation page (majed-assistant packages/voice-live,
 * src/page-server.ts): ask for a room, join it with the microphone on and echo
 * cancellation, and end it, saying why, when the assistant doesn't join within
 * 12 seconds, leaves, the connection drops, or after 5 minutes of listening
 * without speech, so a forgotten phone doesn't keep the microphone open and
 * read Majed's mail to whoever is around.
 *
 * No "server-only": a client component uses it.
 */
import { LiveRoomSchema } from "./brain-api";

export const AGENT_JOIN_TIMEOUT_MS = 12_000;
/** livekit-client's own timeouts are longer; with Tailscale off the button should say so sooner. */
export const CONNECT_TIMEOUT_MS = 15_000;
export const IDLE_LIMIT_MS = 5 * 60_000;
/** The first Kagu OS app version with the microphone permission (mobile/app.config.ts). */
export const LIVE_TALK_MIN_APP_VERSION: readonly [number, number, number] = [1, 1, 0];

const AGENT_STATES = ["initializing", "listening", "thinking", "speaking"] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export type LiveView = {
  state: "idle" | "connecting" | "connected";
  /** From the agent's `lk.agent.state` attribute. */
  agentState: AgentState | null;
  /** Why it ended or couldn't start. Null when Majed ended it himself. */
  message: string | null;
  /** The browser blocked audio playback; a tap on "Tap to hear" starts it. */
  needsAudioTap: boolean;
};

/**
 * The parts of a livekit-client Room the button uses. `startAudio` and
 * `openMicrophone` are called inside the tap, before anything is awaited:
 * iOS Safari plays audio and opens the microphone only from a user gesture,
 * and the token request and the connection take longer than it waits.
 */
export interface LiveRoom {
  /** Asks for the microphone (getUserMedia) without joining anything yet. */
  openMicrophone(): Promise<void>;
  connect(url: string, token: string): Promise<void>;
  /** Publishes the microphone opened by openMicrophone. */
  publishMicrophone(): Promise<void>;
  startAudio(): Promise<void>;
  disconnect(): Promise<void>;
  remoteCount(): number;
  canPlaybackAudio(): boolean;
}

/**
 * One line of the conversation as it is being said. The agent publishes both
 * sides on LiveKit's `lk.transcription` text streams (majed-assistant's worker
 * leaves that on): what Whisper heard from Majed, and the assistant's answer in
 * step with the voice, so a cut-off answer shows only the part that was spoken.
 */
export type LiveLine = {
  /** The segment id (`lk.segment_id`): one per utterance. */
  id: string;
  from: "user" | "assistant";
  text: string;
  /** False while it is still being heard or spoken. */
  final: boolean;
};

/** One update from a transcription stream: `text` is everything that stream has sent so far. */
export type TranscriptUpdate = { segmentId: string; streamId: string; from: LiveLine["from"]; text: string; final: boolean };

const MAX_LINES = 400;
const MAX_LINE_CHARS = 20_000;

/**
 * A stream's payload is plain text (what majed-assistant's worker sends), or,
 * if the agent is ever set to send timings, one JSON object per line with the
 * words in `text`. Either way: just the words.
 */
export function transcriptText(raw: string): string {
  if (!raw.startsWith("{")) return raw;
  let text = "";
  let timed = false;
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const part = (JSON.parse(line) as { text?: unknown } | null)?.text;
      if (typeof part !== "string") return raw;
      timed = true;
      text += part;
    } catch {
      // The last line of the timed format is still arriving; anything else is a sentence that starts with a brace.
      if (!timed) return raw;
    }
  }
  return text;
}

type LineState = LiveLine & { streams: Map<string, string> };

/**
 * Folds transcription streams into lines. Majed's side arrives as whole-text
 * streams (each one replaces the line); the assistant's as one stream of
 * deltas, plus at most a closing one, so its streams are joined in order.
 */
export function createTranscript() {
  const lines = new Map<string, LineState>();
  return {
    apply(update: TranscriptUpdate): void {
      const text = update.text.slice(0, MAX_LINE_CHARS);
      let line = lines.get(update.segmentId);
      if (!line) {
        if (!text.trim()) return;
        if (lines.size >= MAX_LINES) lines.delete(lines.keys().next().value!);
        line = { id: update.segmentId, from: update.from, text: "", final: false, streams: new Map() };
        lines.set(update.segmentId, line);
      }
      if (line.from === "user") line.streams.clear();
      line.streams.set(update.streamId, text);
      line.text = [...line.streams.values()].join("").slice(0, MAX_LINE_CHARS);
      line.final = update.final;
    },
    lines: (): LiveLine[] => [...lines.values()].map(({ id, from, text, final }) => ({ id, from, text: text.trim(), final })).filter((l) => l.text),
  };
}

/** Room events, bound to the conversation they came from, so a late event from an old room changes nothing. */
export interface LiveEvents {
  transcript(update: TranscriptUpdate): void;
  agentJoined(): void;
  agentLeft(): void;
  agentState(value: string | undefined): void;
  disconnected(): void;
  audioPlayback(canPlay: boolean): void;
}

export interface LiveTalkDeps {
  /** POST /api/assistant/live. */
  fetchToken: () => Promise<Response>;
  createRoom: (events: LiveEvents) => LiveRoom;
  onChange: (view: LiveView) => void;
  /** The conversation so far, every time a word is added. Kept after it ends, so the page can still show it. */
  onTranscript?: (lines: LiveLine[]) => void;
}

const IDLE: LiveView = { state: "idle", agentState: null, message: null, needsAudioTap: false };

const MESSAGES = {
  offline: "Can't reach Kagu OS right now. Check the phone's connection.",
  forbidden: "Live talk is only for Majed.",
  signedOut: "Sign in to Kagu OS again.",
  failed: "Live talk couldn't start. Try again.",
  unexpected: "The assistant gave an unexpected answer.",
  connect: "Can't reach the Mac's live voice. Is Tailscale on on this phone?",
  microphone: "Live talk needs the microphone. Allow it for Kagu OS in Settings, then try again.",
  noAgent: "The assistant didn't join: its live voice isn't running on the Mac.",
  agentLeft: "The assistant left the conversation: its live voice stopped on the Mac.",
  lost: "The connection to the Mac was lost.",
  idle: "Ended after 5 minutes without speech.",
};

type Session = {
  room?: LiveRoom;
  joinTimer?: ReturnType<typeof setTimeout>;
  idleTimer?: ReturnType<typeof setTimeout>;
  agentSeen: boolean;
  transcript: ReturnType<typeof createTranscript>;
};

class ConnectTimeout extends Error {}

export function createLiveTalk(deps: LiveTalkDeps) {
  let view: LiveView = IDLE;
  let session: Session | null = null;

  const set = (next: Partial<LiveView>) => {
    view = { ...view, ...next };
    deps.onChange(view);
  };

  async function end(s: Session, message: string | null) {
    if (session !== s) return;
    session = null;
    clearTimeout(s.joinTimer);
    clearTimeout(s.idleTimer);
    set({ ...IDLE, message });
    await s.room?.disconnect().catch(() => {});
  }

  function eventsFor(s: Session): LiveEvents {
    const live = () => session === s;
    return {
      transcript(update) {
        if (!live()) return;
        s.transcript.apply(update);
        deps.onTranscript?.(s.transcript.lines());
      },
      agentJoined() {
        if (!live()) return;
        s.agentSeen = true;
        clearTimeout(s.joinTimer);
      },
      agentLeft() {
        if (live()) void end(s, MESSAGES.agentLeft);
      },
      agentState(value) {
        if (!live() || !AGENT_STATES.includes(value as AgentState)) return;
        s.agentSeen = true;
        clearTimeout(s.joinTimer);
        // Only time spent listening counts toward the idle limit.
        clearTimeout(s.idleTimer);
        if (value === "listening") s.idleTimer = setTimeout(() => void end(s, MESSAGES.idle), IDLE_LIMIT_MS);
        set({ agentState: value as AgentState });
      },
      disconnected() {
        if (live()) void end(s, MESSAGES.lost);
      },
      audioPlayback(canPlay) {
        if (live()) set({ needsAudioTap: !canPlay });
      },
    };
  }

  async function errorMessage(response: Response): Promise<string> {
    if (response.status === 403) return MESSAGES.forbidden;
    if (response.status === 401) return MESSAGES.signedOut;
    const body = (await response.json().catch(() => undefined)) as { error?: { message?: unknown } } | undefined;
    const message = body?.error?.message;
    return typeof message === "string" && message.trim() ? message.slice(0, 300) : MESSAGES.failed;
  }

  async function start(): Promise<void> {
    if (session) return;
    const s: Session = { agentSeen: false, transcript: createTranscript() };
    session = s;

    // Still inside the tap: nothing has been awaited yet. Unlock audio and ask
    // for the microphone now, or iOS refuses both once the token comes back.
    const room = deps.createRoom(eventsFor(s));
    s.room = room;
    const audio = room.startAudio().catch(() => {});
    const microphone = room.openMicrophone().then(
      () => null,
      (error: unknown) => error ?? new Error("microphone"),
    );
    set({ ...IDLE, state: "connecting" });

    let response: Response;
    try {
      response = await deps.fetchToken();
    } catch {
      return end(s, MESSAGES.offline);
    }
    if (!response.ok) return end(s, await errorMessage(response));
    const parsed = LiveRoomSchema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) return end(s, MESSAGES.unexpected);
    const micError = await microphone;
    if (micError) return end(s, microphoneMessage(micError));
    if (session !== s) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        room.connect(parsed.data.url, parsed.data.token),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new ConnectTimeout()), CONNECT_TIMEOUT_MS);
        }),
      ]);
    } catch {
      return end(s, MESSAGES.connect);
    } finally {
      clearTimeout(timer);
    }
    if (session !== s) return void room.disconnect().catch(() => {});

    try {
      await room.publishMicrophone();
    } catch (error) {
      return end(s, microphoneMessage(error));
    }
    // Started inside the tap; if the browser still blocked playback, the button asks for a tap.
    await audio;
    if (session !== s) return void room.disconnect().catch(() => {});

    set({ state: "connected", needsAudioTap: !room.canPlaybackAudio() });
    if (room.remoteCount() > 0) s.agentSeen = true;
    else {
      s.joinTimer = setTimeout(() => {
        if (session === s && !s.agentSeen && room.remoteCount() === 0) void end(s, MESSAGES.noAgent);
      }, AGENT_JOIN_TIMEOUT_MS);
    }
  }

  return {
    start,
    /** Majed ended it: no message. */
    stop: () => (session ? end(session, null) : Promise.resolve()),
    async resumeAudio() {
      const s = session;
      if (!s?.room) return;
      await s.room.startAudio().catch(() => {});
      if (session === s) set({ needsAudioTap: !s.room.canPlaybackAudio() });
    },
    /** The app went to the background: the browser stops the microphone anyway, so end it and say why. */
    background: () => (session ? end(session, "Ended because Kagu OS went to the background.") : Promise.resolve()),
    agentJoined: () => session && eventsFor(session).agentJoined(),
    agentLeft: () => session && eventsFor(session).agentLeft(),
    agentState: (value: string | undefined) => session && eventsFor(session).agentState(value),
    disconnected: () => session && eventsFor(session).disconnected(),
    transcript: (update: TranscriptUpdate) => session && eventsFor(session).transcript(update),
    view: () => view,
  };
}

export type LiveTalk = ReturnType<typeof createLiveTalk>;

function microphoneMessage(error: unknown): string {
  if ((error as { name?: unknown } | null)?.name === "NotAllowedError") return MESSAGES.microphone;
  return `Couldn't turn the microphone on: ${String((error as Error)?.message ?? error).slice(0, 200)}`;
}

/** Whether this browser can do live talk. The Kagu OS app before 1.1.0 has no microphone permission. */
export function liveTalkSupport(userAgent: string, hasMicrophoneApi: boolean): { ok: true } | { ok: false; message: string } {
  if (!hasMicrophoneApi) return { ok: false, message: "This browser can't use the microphone. Open Kagu OS in Safari or Chrome." };
  const app = /KaguOsApp\/(\d+)\.(\d+)\.(\d+)/.exec(userAgent);
  if (app) {
    const version = [Number(app[1]), Number(app[2]), Number(app[3])];
    const [major, minor, patch] = LIVE_TALK_MIN_APP_VERSION;
    const older = version[0] !== major ? version[0] < major : version[1] !== minor ? version[1] < minor : version[2] < patch;
    if (older) return { ok: false, message: "Update the Kagu OS app for live talk, or open Kagu OS in Safari or Chrome." };
  }
  return { ok: true };
}
