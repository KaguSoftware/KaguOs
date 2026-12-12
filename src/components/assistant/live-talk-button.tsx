"use client";

import { Mic, PhoneOff, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createLiveTalk, liveTalkSupport, transcriptText, type LiveLine, type LiveTalk, type LiveView } from "@/lib/assistant/live-talk";
import { haptic } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";
import { LiveField, PHASE_COLOR, type LivePhase } from "./live-field";

type LiveKit = typeof import("livekit-client");

const IDLE: LiveView = { state: "idle", agentState: null, message: null, needsAudioTap: false };

/** Tailwind needs the whole class name in the source. */
const PHASE_TEXT: Record<(typeof PHASE_COLOR)[LivePhase], string> = {
  danger: "text-danger",
  primary: "text-primary",
  amber: "text-amber",
  info: "text-info",
};

/** LiveKit's topic and attributes for the agent's transcripts (@livekit/agents, room output). */
const TRANSCRIPTION_TOPIC = "lk.transcription";
const SEGMENT_ID = "lk.segment_id";
const FINAL = "lk.transcription_final";

/**
 * The microphone's loudness, 0 to 1, for the particle field. Silent (0) wherever
 * the browser won't run an AudioContext. `level()` is read every frame, so it
 * allocates nothing (an indexed loop, not for…of, which makes an iterator).
 */
function micMeter(track: MediaStreamTrack): { level: () => number; close: () => void } {
  try {
    const context = new AudioContext();
    void context.resume().catch(() => {});
    const source = context.createMediaStreamSource(new MediaStream([track]));
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    return {
      level: () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) {
          const d = samples[i] - 128;
          sum += d * d;
        }
        // Speech sits around 0.02 to 0.2 RMS; stretch that over 0 to 1.
        return Math.min(1, Math.sqrt(sum / samples.length) / 128 / 0.18);
      },
      close: () => {
        source.disconnect();
        void context.close().catch(() => {});
      },
    };
  } catch {
    return { level: () => 0, close: () => {} };
  }
}

const STATE_TEXT: Record<NonNullable<LiveView["agentState"]>, string> = {
  initializing: "Starting…",
  listening: "Listening",
  thinking: "Thinking…",
  speaking: "Speaking",
};

/**
 * Hands-free talk with the assistant, through LiveKit on Majed's Mac (over
 * Tailscale). Shown to Majed only; the brain refuses everyone else anyway.
 * The logic lives in lib/assistant/live-talk.ts; this adapts livekit-client.
 */
export function LiveTalkButton({
  onTranscript,
  onEnded,
}: {
  /** The conversation so far, as it is said. An empty list when a new one starts. */
  onTranscript?: (lines: LiveLine[]) => void;
  /** It ended; `spoke` says whether anything was said. */
  onEnded?: (spoke: boolean) => void;
}) {
  const [view, setView] = useState<LiveView>(IDLE);
  const meterRef = useRef<{ level: () => number; close: () => void } | null>(null);
  const spokeRef = useRef(false);
  const callbacks = useRef({ onTranscript, onEnded });
  useEffect(() => {
    callbacks.current = { onTranscript, onEnded };
  }, [onTranscript, onEnded]);
  const liveRef = useRef<LiveTalk | null>(null);
  const lkRef = useRef<LiveKit | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);

  const toggleRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    toggleRef.current = toggle;
  });

  useEffect(() => {
    // /assistant?talk=1 starts a conversation by itself: what a Siri shortcut
    // ("Hey Siri, Kagu") opens. The flag is dropped from the URL at once, so a
    // reload or the back button doesn't start another one.
    const url = new URL(window.location.href);
    const autoStart = url.searchParams.get("talk") === "1";
    if (autoStart) {
      url.searchParams.delete("talk");
      window.history.replaceState(null, "", url);
    }
    let unmounted = false;
    // Load livekit-client ahead of the tap, so the tap awaits nothing before
    // it starts audio and asks for the microphone (iOS allows both only there).
    import("livekit-client").then(
      (lk) => {
        lkRef.current = lk;
        // No tap here, so the browser may hold the sound back: "Tap to hear the assistant" covers that.
        if (autoStart && !unmounted) void toggleRef.current();
      },
      () => {},
    );
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void liveRef.current?.background();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unmounted = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void liveRef.current?.stop();
    };
  }, []);

  async function toggle() {
    if (liveRef.current && liveRef.current.view().state !== "idle") {
      await liveRef.current.stop();
      return;
    }
    const support = liveTalkSupport(navigator.userAgent, Boolean(navigator.mediaDevices?.getUserMedia));
    if (!support.ok) {
      setView({ ...IDLE, message: support.message });
      return;
    }
    let lk = lkRef.current;
    if (!lk) {
      // Not preloaded yet (a very quick tap): the gesture may be spent by the
      // time it loads, so audio can need the "Tap to hear" button.
      setView({ ...IDLE, state: "connecting" });
      try {
        lk = lkRef.current = await import("livekit-client");
      } catch {
        setView({ ...IDLE, message: "Live talk couldn't load. Check the phone's connection." });
        return;
      }
    }
    const { Room, RoomEvent, Track, createLocalAudioTrack } = lk;
    spokeRef.current = false;
    callbacks.current.onTranscript?.([]);
    let wasActive = false;
    const live = createLiveTalk({
      fetchToken: () => fetch("/api/assistant/live", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store" }),
      onChange: (next) => {
        setView(next);
        if (next.state !== "idle") wasActive = true;
        else if (wasActive) {
          wasActive = false;
          callbacks.current.onEnded?.(spokeRef.current);
        }
      },
      onTranscript: (lines) => {
        spokeRef.current = lines.length > 0;
        callbacks.current.onTranscript?.(lines);
      },
      createRoom: (events) => {
        const capture = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
        const room = new Room({ audioCaptureDefaults: capture });
        let microphone: Awaited<ReturnType<typeof createLocalAudioTrack>> | null = null;
        let closed = false;
        room
          .on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === Track.Kind.Audio) audioRef.current?.appendChild(track.attach());
          })
          .on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()))
          // The agent is the only other participant in the room.
          .on(RoomEvent.ParticipantConnected, (participant) => {
            events.agentJoined();
            events.agentState(participant.attributes["lk.agent.state"]);
          })
          .on(RoomEvent.ParticipantDisconnected, () => events.agentLeft())
          .on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => events.agentState(participant.attributes["lk.agent.state"]))
          .on(RoomEvent.Disconnected, () => events.disconnected())
          .on(RoomEvent.AudioPlaybackStatusChanged, () => events.audioPlayback(room.canPlaybackAudio));
        // Both sides of the conversation as text: Majed's words once Whisper has them, the answer as it is spoken.
        room.registerTextStreamHandler(TRANSCRIPTION_TOPIC, (reader, sender) => {
          const attributes = reader.info.attributes ?? {};
          const update = {
            streamId: reader.info.id,
            segmentId: attributes[SEGMENT_ID] || reader.info.id,
            from: sender.identity === room.localParticipant.identity ? ("user" as const) : ("assistant" as const),
          };
          void (async () => {
            let raw = "";
            try {
              for await (const chunk of reader) {
                raw += chunk;
                events.transcript({ ...update, text: transcriptText(raw), final: false });
              }
            } catch {
              // The stream broke off (the room closed): keep what arrived.
            }
            // Majed's lines say whether they are final; the assistant's stream ends when the sentence does.
            events.transcript({ ...update, text: transcriptText(raw), final: update.from === "assistant" || attributes[FINAL] === "true" });
          })();
        });
        return {
          openMicrophone: async () => {
            const track = await createLocalAudioTrack(capture);
            // Ended before the microphone opened: let it go at once.
            if (closed) track.stop();
            else {
              microphone = track;
              meterRef.current = micMeter(track.mediaStreamTrack);
            }
          },
          connect: (url, token) => room.connect(url, token),
          publishMicrophone: async () => {
            if (!microphone) throw new Error("the microphone isn't open");
            await room.localParticipant.publishTrack(microphone);
          },
          startAudio: () => room.startAudio(),
          disconnect: async () => {
            closed = true;
            await room.disconnect();
            // A microphone opened but never published isn't stopped by the room.
            microphone?.stop();
            microphone = null;
            meterRef.current?.close();
            meterRef.current = null;
            audioRef.current?.replaceChildren();
          },
          remoteCount: () => room.remoteParticipants.size,
          canPlaybackAudio: () => room.canPlaybackAudio,
        };
      },
    });
    liveRef.current = live;
    await live.start();
  }

  const active = view.state !== "idle";
  const status = view.state === "connecting" ? "Connecting to the Mac…" : view.agentState ? STATE_TEXT[view.agentState] : active ? "Waiting for the assistant…" : null;
  // Red until the assistant is actually there, then green, orange or blue for what it is doing.
  const phase: LivePhase = view.state === "connected" && view.agentState && view.agentState !== "initializing" ? view.agentState : "connecting";

  // The row keeps one height on touch (44px, End's height) so the composer
  // doesn't jump when a conversation starts or ends. The button stays at the
  // start of the row in both states, so "Talk live" becomes "End" under the
  // same thumb, away from Send at the other end of the composer.
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 touch:min-h-11">
      {/* The state, drawn across the bottom of the screen (portalled to <body>). */}
      <LiveField active={active} phase={phase} meter={meterRef} />
      <Button
        type="button"
        size="sm"
        variant={active ? "danger" : "outline"}
        onClick={() => {
          haptic();
          void toggle();
        }}
        aria-label={active ? "End live talk" : "Start live talk"}
        aria-pressed={active}
        // End is the way out of a live conversation: a full 44px on touch, not just a 44px hit area.
        className={cn(active && "touch:h-11 touch:px-4")}
      >
        {active ? <PhoneOff className="size-3.5" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
        {active ? "End" : "Talk live"}
      </Button>
      {status && (
        // Same colour as the field, changing with it.
        <span
          className={cn("text-[calc(13px*var(--text-scale,1))] font-medium transition-colors duration-300 ease-mac", PHASE_TEXT[PHASE_COLOR[phase]])}
          role="status"
        >
          {status}
        </span>
      )}
      {view.needsAudioTap && (
        <Button type="button" size="sm" variant="ghost" onClick={() => void liveRef.current?.resumeAudio()}>
          <Volume2 className="size-3.5" aria-hidden />
          Tap to hear the assistant
        </Button>
      )}
      {view.message && (
        <span className="text-[calc(13px*var(--text-scale,1))] text-amber" role="alert">
          {view.message}
        </span>
      )}
      <div ref={audioRef} hidden />
    </div>
  );
}
