import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENT_JOIN_TIMEOUT_MS,
  CONNECT_TIMEOUT_MS,
  IDLE_LIMIT_MS,
  createLiveTalk,
  createTranscript,
  liveTalkSupport,
  transcriptText,
  type LiveLine,
  type LiveRoom,
  type LiveView,
} from "../live-talk";
import { liveRoom } from "./fixtures";

function fakeRoom(overrides: Partial<LiveRoom> = {}) {
  const calls: string[] = [];
  let remotes = 0;
  let canPlay = true;
  const room: LiveRoom & { setRemotes(n: number): void; setCanPlay(v: boolean): void } = {
    connect: vi.fn(async (url: string, token: string) => {
      calls.push(`connect ${url} ${token}`);
    }),
    openMicrophone: vi.fn(async () => {
      calls.push("openMic");
    }),
    publishMicrophone: vi.fn(async () => {
      calls.push("publishMic");
    }),
    startAudio: vi.fn(async () => {
      calls.push("startAudio");
    }),
    disconnect: vi.fn(async () => {
      calls.push("disconnect");
    }),
    remoteCount: () => remotes,
    canPlaybackAudio: () => canPlay,
    setRemotes: (n) => {
      remotes = n;
    },
    setCanPlay: (v) => {
      canPlay = v;
    },
    ...overrides,
  };
  return { room, calls };
}

function setup(options: { response?: Response | (() => Promise<Response>); room?: ReturnType<typeof fakeRoom> } = {}) {
  const views: LiveView[] = [];
  const fake = options.room ?? fakeRoom();
  const fetchToken = vi.fn(async () => {
    const r = options.response ?? Response.json(liveRoom);
    return typeof r === "function" ? r() : r;
  });
  const live = createLiveTalk({ fetchToken, createRoom: () => fake.room, onChange: (v) => views.push(v) });
  return { live, views, fake, fetchToken, last: () => views[views.length - 1] };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("live talk", () => {
  it("live talk: asks the panel's route, joins the brain's url with its token, turns the microphone on and starts audio", async () => {
    const { live, fake, fetchToken, last } = setup();
    await live.start();
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(fake.calls).toEqual(["startAudio", "openMic", `connect ${liveRoom.url} ${liveRoom.token}`, "publishMic"]);
    expect(last()).toMatchObject({ state: "connected", message: null, needsAudioTap: false });
  });

  it("live talk: starts audio and asks for the microphone inside the tap, before anything is awaited (iOS)", async () => {
    let answer!: (r: Response) => void;
    const { live, fake } = setup({ response: () => new Promise<Response>((resolve) => (answer = resolve)) });
    const started = live.start();
    // Synchronously, in the same call as the tap: nothing has been awaited yet.
    expect(fake.calls).toEqual(["startAudio", "openMic"]);
    answer(Response.json(liveRoom));
    await started;
    expect(fake.calls.slice(2)).toEqual([`connect ${liveRoom.url} ${liveRoom.token}`, "publishMic"]);
  });

  it("live talk: a token refused after the microphone opened lets the microphone go", async () => {
    const { live, fake } = setup({ response: Response.json({ error: { code: "forbidden", message: "x" } }, { status: 403 }) });
    await live.start();
    expect(fake.calls).toContain("disconnect");
    expect(fake.calls.some((c) => c.startsWith("connect"))).toBe(false);
  });

  it("live talk: a second press while starting does not open a second room", async () => {
    const { live, fetchToken } = setup();
    await Promise.all([live.start(), live.start()]);
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it("live talk: refuses a room that isn't the brain's shape and never joins", async () => {
    const { live, fake, last } = setup({ response: Response.json({ ...liveRoom, url: "ws://evil.example.com" }) });
    await live.start();
    expect(fake.calls.some((c) => c.startsWith("connect"))).toBe(false);
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("unexpected") });
  });

  it("live talk: a 503 shows the brain's message, e.g. the worker isn't running", async () => {
    const message = "The live voice worker is not running on the Mac. Run pnpm run doctor there.";
    const { live, fake, last } = setup({ response: Response.json({ error: { code: "live_unavailable", message } }, { status: 503 }) });
    await live.start();
    expect(fake.calls.some((c) => c.startsWith("connect"))).toBe(false);
    expect(last()).toMatchObject({ state: "idle", message });
  });

  it("live talk: a 403 says live talk is only for Majed", async () => {
    const { live, last } = setup({ response: Response.json({ error: { code: "forbidden", message: "x" } }, { status: 403 }) });
    await live.start();
    expect(last()).toMatchObject({ state: "idle", message: "Live talk is only for Majed." });
  });

  it("live talk: a failed request to the panel says it can't reach the assistant", async () => {
    const { live, last } = setup({
      response: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await live.start();
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("Can't reach") });
  });

  it("live talk: gives up after 12 seconds when no agent joins, and leaves the room", async () => {
    const { live, fake, last } = setup();
    await live.start();
    await vi.advanceTimersByTimeAsync(AGENT_JOIN_TIMEOUT_MS);
    expect(fake.calls.at(-1)).toBe("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("live voice isn't running") });
  });

  it("live talk: an agent already in the room, or joining in time, cancels the 12-second timer", async () => {
    const { live, fake, last } = setup();
    await live.start();
    live.agentJoined();
    await vi.advanceTimersByTimeAsync(AGENT_JOIN_TIMEOUT_MS * 2);
    expect(fake.calls).not.toContain("disconnect");
    expect(last().state).toBe("connected");

    const early = setup();
    early.fake.room.setRemotes(1);
    await early.live.start();
    await vi.advanceTimersByTimeAsync(AGENT_JOIN_TIMEOUT_MS * 2);
    expect(early.fake.calls).not.toContain("disconnect");
  });

  it("live talk: shows the agent's state from lk.agent.state, ignoring unknown values", async () => {
    const { live, last } = setup();
    await live.start();
    live.agentState("thinking");
    expect(last().agentState).toBe("thinking");
    live.agentState("dancing");
    expect(last().agentState).toBe("thinking");
  });

  it("live talk: the agent leaving ends the conversation and says the live voice stopped", async () => {
    const { live, fake, last } = setup();
    await live.start();
    live.agentJoined();
    live.agentLeft();
    await vi.runAllTimersAsync();
    expect(fake.calls.at(-1)).toBe("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("left") });
  });

  it("live talk: a lost connection ends the conversation and says so", async () => {
    const { live, last } = setup();
    await live.start();
    live.disconnected();
    await vi.runAllTimersAsync();
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("lost") });
  });

  it("live talk: ends after 5 minutes of listening without speech; thinking and speaking don't count", async () => {
    const { live, fake, last } = setup();
    await live.start();
    live.agentJoined();
    live.agentState("listening");
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS - 1_000);
    live.agentState("thinking");
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS);
    live.agentState("speaking");
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS);
    expect(fake.calls).not.toContain("disconnect");

    live.agentState("listening");
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS);
    expect(fake.calls.at(-1)).toBe("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("5 minutes") });
  });

  it("live talk: a connection that never opens is given up after 15 seconds (Tailscale off), so nothing hangs", async () => {
    const hanging = fakeRoom({ connect: vi.fn(() => new Promise<void>(() => {})) });
    const { live, last } = setup({ room: hanging });
    const started = live.start();
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
    await started;
    expect(hanging.calls).toContain("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("Tailscale") });
  });

  it("live talk: a refused microphone says how to allow it, never joins, and leaves the room", async () => {
    const denied = fakeRoom({
      openMicrophone: vi.fn(async () => {
        throw new DOMException("denied", "NotAllowedError");
      }),
    });
    const { live, last } = setup({ room: denied });
    await live.start();
    expect(denied.calls.some((c) => c.startsWith("connect"))).toBe(false);
    expect(denied.calls).toContain("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: expect.stringContaining("Allow it for Kagu OS") });
  });

  it("live talk: a microphone that fails to publish says so and leaves the room", async () => {
    const broken = fakeRoom({
      publishMicrophone: vi.fn(async () => {
        throw new Error("publish timed out");
      }),
    });
    const { live, last } = setup({ room: broken });
    await live.start();
    expect(broken.calls.at(-1)).toBe("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: "Couldn't turn the microphone on: publish timed out" });
  });

  it("live talk: the second press ends the conversation, leaves the room and shows no error", async () => {
    const { live, fake, last } = setup();
    await live.start();
    live.agentJoined();
    await live.stop();
    expect(fake.calls.at(-1)).toBe("disconnect");
    expect(last()).toMatchObject({ state: "idle", message: null });
    // Events from the old room after it ended change nothing.
    live.agentLeft();
    live.disconnected();
    expect(last()).toMatchObject({ state: "idle", message: null });
  });

  it("live talk: when the browser blocks audio, asks for a tap and plays on it", async () => {
    const blocked = fakeRoom();
    blocked.room.setCanPlay(false);
    const { live, last } = setup({ room: blocked });
    await live.start();
    expect(last().needsAudioTap).toBe(true);
    blocked.room.setCanPlay(true);
    await live.resumeAudio();
    expect(blocked.calls.filter((c) => c === "startAudio")).toHaveLength(2);
    expect(last().needsAudioTap).toBe(false);
  });
});

describe("live talk support", () => {
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

  it("live talk support: a browser with a microphone API can use it", () => {
    expect(liveTalkSupport(safari, true)).toEqual({ ok: true });
  });

  it("live talk support: a browser without a microphone API can't", () => {
    expect(liveTalkSupport(safari, false)).toMatchObject({ ok: false });
  });

  it("live talk support: the Kagu OS app before 1.1.0 has no microphone permission, so it says to update or use Safari", () => {
    expect(liveTalkSupport(`${safari} KaguOsApp/1.0.0 (ios)`, true)).toMatchObject({ ok: false, message: expect.stringContaining("Safari") });
    expect(liveTalkSupport(`${safari} KaguOsApp/0.9.12 (android)`, true)).toMatchObject({ ok: false });
  });

  it("live talk support: the Kagu OS app from 1.1.0 can use it", () => {
    expect(liveTalkSupport(`${safari} KaguOsApp/1.1.0 (ios)`, true)).toEqual({ ok: true });
    expect(liveTalkSupport(`${safari} KaguOsApp/1.10.0 (android)`, true)).toEqual({ ok: true });
    expect(liveTalkSupport(`${safari} KaguOsApp/2.0.0 (ios)`, true)).toEqual({ ok: true });
  });
});

describe("live transcript", () => {
  const user = (text: string, final: boolean, streamId: string) => ({ segmentId: "u1", streamId, from: "user" as const, text, final });

  it("my words replace the line as Whisper refines them; the answer grows as it is spoken", () => {
    const t = createTranscript();
    t.apply(user("what's on", false, "s1"));
    t.apply(user("What's on my calendar?", true, "s2"));
    t.apply({ segmentId: "a1", streamId: "s3", from: "assistant", text: "You have ", final: false });
    t.apply({ segmentId: "a1", streamId: "s3", from: "assistant", text: "You have two meetings", final: false });
    // A closing stream for the same sentence is added to it, not swapped in.
    t.apply({ segmentId: "a1", streamId: "s4", from: "assistant", text: " today.", final: true });
    expect(t.lines()).toEqual([
      { id: "u1", from: "user", text: "What's on my calendar?", final: true },
      { id: "a1", from: "assistant", text: "You have two meetings today.", final: true },
    ]);
  });

  it("an utterance with no words (a cough) adds no line", () => {
    const t = createTranscript();
    t.apply(user("  ", true, "s1"));
    expect(t.lines()).toEqual([]);
  });

  it("reads plain text as it is and the timed JSON format as its words", () => {
    expect(transcriptText("Hello there")).toBe("Hello there");
    expect(transcriptText('{"text":"Hello "}\n{"text":"there"}\n{"te')).toBe("Hello there");
    expect(transcriptText("{not json} really")).toBe("{not json} really");
    expect(transcriptText('{"answer":42}')).toBe('{"answer":42}');
  });

  it("the page gets the conversation so far, and nothing from a room that already ended", async () => {
    const seen: LiveLine[][] = [];
    const fake = fakeRoom();
    const live = createLiveTalk({ fetchToken: async () => Response.json(liveRoom), createRoom: () => fake.room, onChange: () => {}, onTranscript: (l) => seen.push(l) });
    await live.start();
    live.transcript(user("Hello", true, "s1"));
    expect(seen.at(-1)).toEqual([{ id: "u1", from: "user", text: "Hello", final: true }]);
    await live.stop();
    live.transcript(user("late", true, "s2"));
    expect(seen).toHaveLength(1);
  });
});
