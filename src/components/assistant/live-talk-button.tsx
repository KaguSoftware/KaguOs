"use client";

import { Mic, PhoneOff, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createLiveTalk, liveTalkSupport, type LiveTalk, type LiveView } from "@/lib/assistant/live-talk";

const IDLE: LiveView = { state: "idle", agentState: null, message: null, needsAudioTap: false };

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
export function LiveTalkButton() {
  const [view, setView] = useState<LiveView>(IDLE);
  const liveRef = useRef<LiveTalk | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Load livekit-client ahead of the tap, so the tap doesn't wait for the download.
    void import("livekit-client");
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void liveRef.current?.background();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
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
    setView({ ...IDLE, state: "connecting" });
    let lk: typeof import("livekit-client");
    try {
      lk = await import("livekit-client");
    } catch {
      setView({ ...IDLE, message: "Live talk couldn't load. Check the phone's connection." });
      return;
    }
    const { Room, RoomEvent, Track } = lk;
    const live = createLiveTalk({
      fetchToken: () => fetch("/api/assistant/live", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store" }),
      onChange: setView,
      createRoom: (events) => {
        const room = new Room({ audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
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
        return {
          connect: (url, token) => room.connect(url, token),
          enableMicrophone: async () => {
            await room.localParticipant.setMicrophoneEnabled(true);
          },
          startAudio: () => room.startAudio(),
          disconnect: async () => {
            await room.disconnect();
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

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        type="button"
        size="sm"
        variant={active ? "danger" : "outline"}
        onClick={() => void toggle()}
        aria-label={active ? "End live talk" : "Start live talk"}
        aria-pressed={active}
      >
        {active ? <PhoneOff className="size-3.5" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
        {active ? "End" : "Talk live"}
      </Button>
      {status && (
        <span className={view.agentState === "listening" ? "text-[13px] text-primary" : "text-[13px] text-muted"} role="status">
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
        <span className="text-[13px] text-amber" role="alert">
          {view.message}
        </span>
      )}
      <div ref={audioRef} hidden />
    </div>
  );
}
