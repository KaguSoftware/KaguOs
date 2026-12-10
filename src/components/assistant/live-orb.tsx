"use client";

import { useEffect, useRef, type RefObject } from "react";

/** What the live conversation is doing, as the orb shows it. */
export type LivePhase = "connecting" | "listening" | "thinking" | "speaking";

/** The colour says the state at a glance; the label next to the orb always says it in words too. */
export const PHASE_COLOR: Record<LivePhase, "danger" | "primary" | "amber" | "info"> = {
  connecting: "danger",
  listening: "primary",
  thinking: "amber",
  speaking: "info",
};

const SIZE = 48;
const COUNT = 42;

type Particle = { angle: number; radius: number; speed: number; size: number; phase: number };

function seed(): Particle[] {
  // Fixed positions (no Math.random): the same orb every time, and a still frame for reduced motion.
  return Array.from({ length: COUNT }, (_, i) => {
    const t = (i * 0.618033988749895) % 1;
    return { angle: t * Math.PI * 2, radius: 0.35 + ((i * 7) % 11) / 11 * 0.55, speed: 0.4 + ((i * 5) % 9) / 9 * 0.8, size: 0.8 + ((i * 3) % 5) / 5 * 1.1, phase: t * 6.283 };
  });
}

/**
 * A small particle orb for the live conversation.
 *   connecting  red, a slow drift that dims in and out
 *   listening   green, particles spread and jump with the microphone level
 *   thinking    orange, a tight fast swirl
 *   speaking    blue, rings pulsing outward
 * With reduced motion it is one still frame in the state's colour.
 */
export function LiveOrb({ phase, meter }: { phase: LivePhase; meter: RefObject<{ level: () => number } | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.scale(dpr, dpr);

    const particles = seed();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const styles = getComputedStyle(canvas);
    const colors = Object.fromEntries(
      (["danger", "primary", "amber", "info"] as const).map((name) => [name, styles.getPropertyValue(`--${name}`).trim() || "#9be8c4"]),
    ) as Record<"danger" | "primary" | "amber" | "info", string>;

    let frame = 0;
    let last = performance.now();
    let clock = 0;
    /** The microphone level, smoothed so the orb breathes instead of flickering. */
    let loud = 0;
    /** How spread out and how fast the particles are; eased between states. */
    let spread = 0.6;
    let spin = 0.5;

    function draw(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += dt;
      const state = phaseRef.current;
      const target = Math.max(0, Math.min(1, (meter.current?.level() ?? 0)));
      loud += (target - loud) * (target > loud ? 0.5 : 0.12);

      const wantSpread = state === "thinking" ? 0.5 : state === "listening" ? 0.62 + loud * 0.38 : state === "speaking" ? 0.7 : 0.55;
      const wantSpin = state === "thinking" ? 2.6 : state === "listening" ? 0.5 + loud * 1.5 : state === "speaking" ? 0.8 : 0.25;
      spread += (wantSpread - spread) * 0.12;
      spin += (wantSpin - spin) * 0.08;

      const c = SIZE / 2;
      const reach = SIZE / 2 - 3;
      ctx!.clearRect(0, 0, SIZE, SIZE);
      ctx!.fillStyle = colors[PHASE_COLOR[state]];
      ctx!.strokeStyle = colors[PHASE_COLOR[state]];

      // Connecting dims in and out; everything else is steady.
      const dim = state === "connecting" ? 0.45 + 0.4 * Math.sin(clock * 2.4) : 1;

      if (state === "speaking") {
        for (let ring = 0; ring < 2; ring++) {
          const t = (clock * 0.9 + ring * 0.5) % 1;
          ctx!.globalAlpha = (1 - t) * 0.5;
          ctx!.lineWidth = 1.25;
          ctx!.beginPath();
          ctx!.arc(c, c, 6 + t * (reach - 6), 0, Math.PI * 2);
          ctx!.stroke();
        }
      }

      for (const p of particles) {
        if (!still) p.angle += p.speed * spin * dt;
        const wobble = still ? 0 : Math.sin(clock * 2 + p.phase) * (0.06 + loud * 0.18);
        const r = Math.min(1, p.radius * spread + wobble) * reach;
        ctx!.globalAlpha = dim * (0.45 + 0.55 * (1 - p.radius * 0.6));
        ctx!.beginPath();
        ctx!.arc(c + Math.cos(p.angle) * r, c + Math.sin(p.angle) * r, p.size * (1 + loud * 0.6), 0, Math.PI * 2);
        ctx!.fill();
      }

      // The core.
      ctx!.globalAlpha = dim;
      ctx!.beginPath();
      ctx!.arc(c, c, 3.5 + loud * 3, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.globalAlpha = 1;

      if (!still) frame = requestAnimationFrame(draw);
    }

    if (still) {
      // One frame per state: redraw when the state changes, without a loop.
      draw(performance.now());
      const timer = window.setInterval(() => draw(performance.now()), 400);
      return () => window.clearInterval(timer);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [meter]);

  return <canvas ref={canvasRef} aria-hidden className="size-12 shrink-0" style={{ width: SIZE, height: SIZE }} />;
}
