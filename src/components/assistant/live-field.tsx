"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";

/** What the live conversation is doing, as the field shows it. */
export type LivePhase = "connecting" | "listening" | "thinking" | "speaking";

export const PHASES: readonly LivePhase[] = ["connecting", "listening", "thinking", "speaking"];

/** The colour says the state at a glance; the label in the composer always says it in words too. */
export const PHASE_COLOR: Record<LivePhase, "danger" | "primary" | "amber" | "info"> = {
  connecting: "danger",
  listening: "primary",
  thinking: "amber",
  speaking: "info",
};

/*
 * ── The simulation ──────────────────────────────────────────────────────────
 *
 * Everything from here to the component is plain math on numbers and typed
 * arrays, with no DOM, so it is unit-tested (__tests__/live-field.test.ts).
 *
 * Coordinates are normalised to the field: x runs 0 → 1 across its width, y
 * runs 0 at the bottom edge → 1 at its top edge, which is the vertical midpoint
 * of the visible area. Speeds are in field heights per second. Only the drawing
 * step turns these into canvas pixels, so a resize never touches the particles.
 */

/** The four colours in sRGB, used only where a browser can't paint `oklch()` into a canvas. */
export const FALLBACK_RGB: Record<LivePhase, readonly [number, number, number]> = {
  connecting: [240, 92, 90],
  listening: [111, 236, 184],
  thinking: [238, 179, 82],
  speaking: [113, 186, 238],
};

/** How long a colour change takes. */
export const CROSSFADE_MS = 350;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Ease-out (cubic) for the colour cross-fade: quick to leave the old state, gentle into the new one. */
export function crossfadeEase(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/** Writes `a + (b - a) * t` into `out` per channel, and returns `out`. Allocates nothing. */
export function mixRgb(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>, t: number): Float32Array {
  const k = clamp01(t);
  out[0] = a[0] + (b[0] - a[0]) * k;
  out[1] = a[1] + (b[1] - a[1]) * k;
  out[2] = a[2] + (b[2] - a[2]) * k;
  return out;
}

/**
 * How visible a particle is at height y: full at the bottom edge, fading to
 * exactly 0 at the top edge (the midpoint of the screen) and above it. Squared,
 * so most of the light stays in the lower part, away from the transcript.
 */
export function fieldAlpha(y: number): number {
  if (y >= 1) return 0;
  const u = y <= 0 ? 1 : 1 - y;
  return u * u;
}

export const MAX_PARTICLES = 320;
export const MIN_PARTICLES = 40;
/** CSS px² of field per particle: about 120 on a 390px phone, the full 320 on a laptop. */
const AREA_PER_PARTICLE = 1400;

/** The pool size for a field of this size in CSS px, so density stays the same on any screen. */
export function particleCount(cssWidth: number, cssHeight: number): number {
  const n = Math.round((Math.max(0, cssWidth) * Math.max(0, cssHeight)) / AREA_PER_PARTICLE);
  return Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, n));
}

/**
 * The motion of each state, as targets the field eases toward (so a state change
 * glides instead of snapping).
 *   rate     particles launched per second, as a share of the pool
 *   rise     rise speed, field heights per second
 *   jitter   spread of speeds between particles (low = they travel together)
 *   sway     side-to-side drift, CSS px
 *   size     dot size multiplier
 *   alpha    peak opacity
 *   streak   vertical stretch of each dot (> 1 reads as speed)
 *   glow     opacity of the soft glow along the bottom edge
 *   breathe  how much everything dims in and out (connecting)
 *   pulse    how strongly launches come in bursts (speaking)
 *   listen   how much the microphone level drives rate, rise, sway and size (listening)
 */
export const MOTION_KEYS = ["rate", "rise", "jitter", "sway", "size", "alpha", "streak", "glow", "breathe", "pulse", "listen"] as const;
export type MotionKey = (typeof MOTION_KEYS)[number];
export type Motion = Record<MotionKey, number>;

export const PHASE_MOTION: Record<LivePhase, Readonly<Motion>> = {
  // Sparse and slow, dimming in and out: something is on its way.
  connecting: { rate: 0.035, rise: 0.11, jitter: 0.35, sway: 7, size: 1, alpha: 0.9, streak: 1, glow: 0.16, breathe: 1, pulse: 0, listen: 0 },
  // A calm trickle at silence; the voice adds density and speed (LISTEN_GAIN).
  listening: { rate: 0.08, rise: 0.17, jitter: 0.35, sway: 4, size: 1, alpha: 0.9, streak: 1, glow: 0.1, breathe: 0, pulse: 0, listen: 1 },
  // A faster, tighter stream: speeds close together, little drift, dots drawn out by speed.
  thinking: { rate: 0.4, rise: 0.62, jitter: 0.08, sway: 1.2, size: 0.85, alpha: 0.85, streak: 2.2, glow: 0.14, breathe: 0, pulse: 0, listen: 0 },
  // Waves: launches come in bursts that rise together as bands, the bottom glow pulsing with them.
  speaking: { rate: 0.02, rise: 0.4, jitter: 0.05, sway: 3, size: 1.05, alpha: 0.95, streak: 1.25, glow: 0.1, breathe: 0, pulse: 1, listen: 0 },
};

/** What a microphone level of 1 adds while listening (scaled by `listen`). */
export const LISTEN_GAIN = { rate: 0.4, rise: 0.45, sway: 5, size: 0.35, glow: 0.14 } as const;
/** Speaking: one burst every SPEAK_PERIOD seconds, launching up to SPEAK_BURST extra pool shares a second at its peak. */
export const SPEAK_PERIOD = 1.15;
export const SPEAK_BURST = 1.6;
const SPEAK_GLOW = 1.2;
/** Connecting: one dim-and-brighten every BREATHE_PERIOD seconds, down to (1 - BREATHE_DEPTH). */
export const BREATHE_PERIOD = 2.6;
export const BREATHE_DEPTH = 0.65;

const MOTION_INDEX = Object.fromEntries(MOTION_KEYS.map((key, i) => [key, i])) as Record<MotionKey, number>;
export const MOTION_LENGTH = MOTION_KEYS.length;

/** A state's motion row as a vector (index order = MOTION_KEYS). */
export function motionVector(phase: LivePhase, out: Float32Array = new Float32Array(MOTION_LENGTH)): Float32Array {
  const row = PHASE_MOTION[phase];
  for (let i = 0; i < MOTION_LENGTH; i++) out[i] = row[MOTION_KEYS[i]];
  return out;
}

/** Moves `current` toward `target` with time constant `tau` seconds (frame-rate independent). */
export function easeToward(current: Float32Array, target: ArrayLike<number>, dt: number, tau: number): Float32Array {
  const k = tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);
  for (let i = 0; i < current.length; i++) current[i] += (target[i] - current[i]) * k;
  return current;
}

/** The speaking burst at time `clock`: 0 most of the time, a short hump up to 1 once per period. */
export function speakWave(clock: number): number {
  const s = Math.sin((clock / SPEAK_PERIOD) * Math.PI * 2);
  if (s <= 0) return 0;
  const s2 = s * s;
  return s2 * s2;
}

/** Index of each value `frameValues` writes. */
export const FRAME = { rate: 0, rise: 1, sway: 2, size: 3, alpha: 4, glow: 5 } as const;
export const FRAME_LENGTH = 6;

/**
 * This frame's effective values from the eased motion vector `m`, the smoothed
 * microphone level (0–1) and the clock (seconds). Writes into `out`.
 */
export function frameValues(m: ArrayLike<number>, level: number, clock: number, out: Float32Array): Float32Array {
  const listen = m[MOTION_INDEX.listen] * clamp01(level);
  const wave = m[MOTION_INDEX.pulse] * speakWave(clock);
  const breath = 0.5 - 0.5 * Math.cos((clock / BREATHE_PERIOD) * Math.PI * 2);
  const dim = 1 - m[MOTION_INDEX.breathe] * BREATHE_DEPTH * breath;
  out[FRAME.rate] = m[MOTION_INDEX.rate] + listen * LISTEN_GAIN.rate + wave * SPEAK_BURST;
  out[FRAME.rise] = m[MOTION_INDEX.rise] + listen * LISTEN_GAIN.rise;
  out[FRAME.sway] = m[MOTION_INDEX.sway] + listen * LISTEN_GAIN.sway;
  out[FRAME.size] = m[MOTION_INDEX.size] + listen * LISTEN_GAIN.size;
  out[FRAME.alpha] = m[MOTION_INDEX.alpha] * dim;
  out[FRAME.glow] = (m[MOTION_INDEX.glow] + listen * LISTEN_GAIN.glow) * dim * (1 + wave * SPEAK_GLOW);
  return out;
}

/** The particle pool: fixed typed arrays, allocated once and recycled. */
export type FieldSim = {
  /** Slots that may launch (particleCount for the current size); never more than the arrays hold. */
  count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** Speed multiplier, picked at launch from the jitter. */
  readonly v: Float32Array;
  /** Size and opacity multipliers. */
  readonly s: Float32Array;
  readonly a: Float32Array;
  /** Sway phase (radians) and angular frequency (radians per second). */
  readonly ph: Float32Array;
  readonly f: Float32Array;
  readonly alive: Uint8Array;
  /** Launches owed but not yet made (fractional). */
  spawnDebt: number;
  /** Where the search for a free slot resumes. */
  cursor: number;
  /** Random state (deterministic, so tests and the still frame are repeatable). */
  seed: number;
};

export function createFieldSim(max = MAX_PARTICLES, seed = 1): FieldSim {
  return {
    count: Math.min(max, MIN_PARTICLES),
    x: new Float32Array(max),
    y: new Float32Array(max),
    v: new Float32Array(max),
    s: new Float32Array(max),
    a: new Float32Array(max),
    ph: new Float32Array(max),
    f: new Float32Array(max),
    alive: new Uint8Array(max),
    spawnDebt: 0,
    cursor: 0,
    seed: seed >>> 0 || 1,
  };
}

/** A random number in [0, 1) from the pool's own generator (xorshift32). */
export function nextRandom(sim: FieldSim): number {
  let s = sim.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  sim.seed = s >>> 0;
  return sim.seed / 4294967296;
}

function launch(sim: FieldSim, i: number, jitter: number, y: number) {
  sim.alive[i] = 1;
  sim.x[i] = nextRandom(sim);
  sim.y[i] = y;
  sim.v[i] = 1 + jitter * (nextRandom(sim) * 2 - 1);
  const r = nextRandom(sim);
  sim.s[i] = 0.55 + 0.9 * r * r; // mostly small, a few larger
  sim.a[i] = 0.6 + 0.4 * nextRandom(sim);
  sim.ph[i] = nextRandom(sim) * Math.PI * 2;
  sim.f[i] = (0.35 + 0.8 * nextRandom(sim)) * Math.PI * 2;
}

/** Index of a free slot below `count`, or -1 when the pool is full. */
function freeSlot(sim: FieldSim): number {
  for (let n = 0; n < sim.count; n++) {
    const i = (sim.cursor + n) % sim.count;
    if (!sim.alive[i]) {
      sim.cursor = (i + 1) % sim.count;
      return i;
    }
  }
  return -1;
}

/**
 * Advances the pool by `dt` seconds: every particle rises at `rise` (times its
 * own speed) and is recycled once it reaches the top edge; new ones launch from
 * just under the bottom edge at `rate` pool shares per second.
 */
export function stepField(sim: FieldSim, dt: number, rate: number, rise: number, jitter: number): void {
  const n = sim.alive.length;
  for (let i = 0; i < n; i++) {
    if (!sim.alive[i]) continue;
    const y = sim.y[i] + rise * sim.v[i] * dt;
    if (y >= 1) sim.alive[i] = 0;
    else sim.y[i] = y;
  }
  // Owed launches are capped, so a long frame (or a pause) can't release a wall of particles.
  sim.spawnDebt = Math.min(sim.spawnDebt + Math.max(0, rate) * sim.count * dt, sim.count * 0.25);
  while (sim.spawnDebt >= 1) {
    const i = freeSlot(sim);
    if (i < 0) {
      sim.spawnDebt = 0;
      break;
    }
    // Staggered just under the edge, so a burst rises in as a soft band, not a ruled line.
    launch(sim, i, jitter, -nextRandom(sim) * 0.04);
    sim.spawnDebt -= 1;
  }
}

/** Fills the pool with a fixed scatter, denser toward the bottom: the reduced-motion still frame. */
export function seedStill(sim: FieldSim, share = 0.35): void {
  sim.alive.fill(0);
  sim.seed = 7;
  const n = Math.round(sim.count * share);
  for (let i = 0; i < n; i++) {
    const r = nextRandom(sim);
    launch(sim, i, 0, r * r * 0.9);
  }
}

/** Number of live particles (tests and the harness). */
export function aliveCount(sim: FieldSim): number {
  let n = 0;
  for (let i = 0; i < sim.alive.length; i++) n += sim.alive[i];
  return n;
}

/*
 * ── Drawing ─────────────────────────────────────────────────────────────────
 */

const DPR_CAP = 2;
/** Glow sprite resolution in px. Drawn scaled to each dot. */
const SPRITE = 48;
/** Bottom glow strip resolution (1 px wide, stretched across the field). */
const BAND = 64;
/** A dot's radius in CSS px, halo included; the bright core is about a sixth of it. */
const DOT_RADIUS = 10;
/** The bottom glow covers this share of the field's height. */
const BAND_SHARE = 0.45;
/** Seconds for state motion to settle (about 3 × tau), for the field to fade in or out, for the mic level to rise or fall. */
const MOTION_TAU = 0.4;
const SHOW_TAU = 0.12;
const LEVEL_ATTACK = 0.04;
const LEVEL_RELEASE = 0.22;
/** A resize at most this often while the size keeps changing (keyboard slide, rail collapse); the canvas stretches in between. */
const RESIZE_THROTTLE_MS = 120;

/** The glow sprite's alpha, 0–1, by distance from its centre (0 centre, 1 edge): a bright core in a soft halo. */
function glowProfile(d: number): number {
  if (d >= 1) return 0;
  const core = Math.exp(-((d / 0.14) ** 2));
  const halo = 0.5 * Math.exp(-((d / 0.42) ** 2));
  return Math.min(1, core + halo) * (1 - d * d);
}

/** The bottom glow's alpha by height (0 bottom → 1 top of the strip). */
function bandProfile(t: number): number {
  return (1 - clamp01(t)) ** 2.2;
}

/** A canvas that holds one colour-tinted image, repainted when the colour changes, with its pixels pre-allocated. */
type Tinted = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; image: ImageData; mask: Float32Array };

function tinted(width: number, height: number, profile: (px: number, py: number) => number): Tinted | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const mask = new Float32Array(width * height);
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) mask[py * width + px] = profile(px, py);
  return { canvas, ctx, image: ctx.createImageData(width, height), mask };
}

function paint(target: Tinted, rgb: Float32Array) {
  const data = target.image.data;
  const r = Math.round(rgb[0]);
  const g = Math.round(rgb[1]);
  const b = Math.round(rgb[2]);
  for (let i = 0, p = 0; i < target.mask.length; i++, p += 4) {
    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = Math.round(target.mask[i] * 255);
  }
  target.ctx.putImageData(target.image, 0, 0);
}

/**
 * Reads the four state colours from the CSS variables as sRGB. A canvas parses
 * whatever the tokens are written in (oklch today), so a 1 px probe is painted
 * and read back. Runs on mount and when <html>'s class or theme changes, never
 * per frame.
 */
function resolveColors(out: Record<LivePhase, Float32Array>) {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  const styles = getComputedStyle(document.documentElement);
  for (const phase of PHASES) {
    out[phase].set(FALLBACK_RGB[phase]);
    const value = styles.getPropertyValue(`--${PHASE_COLOR[phase]}`).trim();
    if (!ctx || !value) continue;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = value;
    // An unparseable value leaves the fill as it was.
    if (ctx.fillStyle === "#000000") continue;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    out[phase][0] = r;
    out[phase][1] = g;
    out[phase][2] = b;
  }
}

const noSubscription = () => () => {};
const inBrowserSnapshot = () => true;
const onServerSnapshot = () => false;

/** True once mounted in a browser (false on the server and in the hydration render). */
function useInBrowser(): boolean {
  return useSyncExternalStore(noSubscription, inBrowserSnapshot, onServerSnapshot);
}

type Meter = RefObject<{ level: () => number } | null>;

/**
 * The live conversation's particle field: soft glowing dots rising across the
 * whole width of the screen from its bottom edge (or the top of the keyboard),
 * fading to nothing by the vertical midpoint. Its colour and motion say the
 * state; the label in the composer says it in words.
 *   connecting  red, sparse and slow, dimming in and out
 *   listening   green, density and rise speed follow the microphone level
 *   thinking    amber, a faster, tighter upward stream
 *   speaking    blue, bands of particles rising from the bottom in pulses
 * With reduced motion it is a still frame (a soft glow and a fixed scatter)
 * that only cross-fades its colour.
 *
 * It stays mounted while `active` turns false so it can fade out, then removes
 * itself. Never takes taps: pointer-events none, hidden from assistive tech.
 */
export function LiveField({ active, phase, meter }: { active: boolean; phase: LivePhase; meter: Meter }) {
  const inBrowser = useInBrowser();
  const [shown, setShown] = useState(active);
  // Showing follows `active` at once; hiding waits for the fade-out (onGone).
  if (active && !shown) setShown(true);
  if (!inBrowser || !shown) return null;
  // Portalled to <body>: fixed against the screen, whatever transforms the page applies.
  return createPortal(<FieldCanvas active={active} phase={phase} meter={meter} onGone={() => setShown(false)} />, document.body);
}

/** The keyboard's own curve, as the composer uses it (chat.tsx), so the field rides up with it. */
const KEYBOARD_CURVE = "250ms cubic-bezier(0.38, 0.7, 0.125, 1)";

/*
 * Geometry, inline because it is all CSS variables:
 * - inline-start at --rail-w: the content area right of the desktop sidebar
 *   rail (0px on a phone), following collapse/expand with the rail's own 300ms.
 * - bottom at --kb (the keyboard, absent = 0px), height half of what is visible
 *   above it, so the top edge is always the visible midpoint.
 * - z 15: above the page, below the assistant's sticky composer (z-16, opaque,
 *   so typed text, the status label and End stay readable and the particles
 *   rise from behind it) and below the phone tab bar and nav bar (z-20), so on
 *   a phone the particles rise from the true screen bottom through the
 *   translucent, blurred tab bar. Sheets and toasts sit above.
 */
const FIELD_STYLE: CSSProperties = {
  position: "fixed",
  insetInlineStart: "var(--rail-w, 0px)",
  insetInlineEnd: 0,
  bottom: "var(--kb, 0px)",
  height: "calc((100dvh - var(--kb, 0px)) / 2)",
  zIndex: 15,
  pointerEvents: "none",
  contain: "strict",
  transition: `inset-inline-start 300ms var(--ease-mac, cubic-bezier(0.32, 0.72, 0, 1)), bottom ${KEYBOARD_CURVE}, height ${KEYBOARD_CURVE}`,
};

function FieldCanvas({ active, phase, meter, onGone }: { active: boolean; phase: LivePhase; meter: Meter; onGone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ phase, active, onGone });
  const wakeRef = useRef<() => void>(() => {});
  useEffect(() => {
    live.current = { phase, active, onGone };
    wakeRef.current();
  }, [phase, active, onGone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const sprite = tinted(SPRITE, SPRITE, (px, py) => {
      const c = (SPRITE - 1) / 2;
      return glowProfile(Math.hypot(px - c, py - c) / (SPRITE / 2));
    });
    const band = tinted(1, BAND, (_px, py) => bandProfile(1 - py / (BAND - 1)));
    if (!sprite || !band) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = reduced.matches;

    // ── State, all allocated here and reused every frame ──
    const colors = Object.fromEntries(PHASES.map((p) => [p, new Float32Array(3)])) as Record<LivePhase, Float32Array>;
    resolveColors(colors);
    const rgb = new Float32Array(colors[live.current.phase]);
    const fadeFrom = new Float32Array(rgb);
    let colorPhase = live.current.phase;
    /** Seconds into the current cross-fade; at or past CROSSFADE_MS it is done. */
    let fadeAge = Infinity;
    let paintedDirty = true;

    const sim = createFieldSim();
    const motion = motionVector(live.current.phase);
    const target = new Float32Array(MOTION_LENGTH);
    const frame = new Float32Array(FRAME_LENGTH);
    let level = 0;
    let shownAlpha = 0;
    let clock = 0;

    let cssW = 0;
    let cssH = 0;
    let pendingW = 0;
    let pendingH = 0;
    let resizePending = false;
    let lastResize = -Infinity;

    let raf = 0;
    let running = false;
    let last = 0;

    function applySize(now: number) {
      resizePending = false;
      lastResize = now;
      cssW = pendingW;
      cssH = pendingH;
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
      canvas!.width = Math.max(1, Math.round(cssW * dpr));
      canvas!.height = Math.max(1, Math.round(cssH * dpr));
      sim.count = particleCount(cssW, cssH);
      if (still) seedStill(sim);
    }

    function draw() {
      const W = canvas!.width;
      const H = canvas!.height;
      const scale = cssW > 0 ? W / cssW : 1;
      ctx!.clearRect(0, 0, W, H);
      if (paintedDirty) {
        paint(sprite!, rgb);
        paint(band!, rgb);
        paintedDirty = false;
      }
      const t = still ? 0 : clock;
      frameValues(motion, level, t, frame);

      // The glow along the bottom edge (in the still frame, taller: it is most of the picture).
      const bandH = H * (still ? 0.7 : BAND_SHARE);
      ctx!.globalCompositeOperation = "source-over";
      ctx!.globalAlpha = Math.min(1, frame[FRAME.glow] * (still ? 1.4 : 1) * shownAlpha);
      ctx!.drawImage(band!.canvas, 0, H - bandH, W, bandH);

      // The dots, added on top of each other so a dense stream glows where it crowds.
      ctx!.globalCompositeOperation = "lighter";
      const peak = frame[FRAME.alpha] * shownAlpha;
      const radius = DOT_RADIUS * scale * frame[FRAME.size];
      const sway = frame[FRAME.sway] * scale;
      const streak = motion[MOTION_INDEX.streak];
      for (let i = 0; i < sim.alive.length; i++) {
        if (!sim.alive[i]) continue;
        const alpha = peak * sim.a[i] * fieldAlpha(sim.y[i]);
        if (alpha < 0.01) continue;
        const r = radius * sim.s[i];
        const h = r * streak;
        const x = sim.x[i] * W + Math.sin(t * sim.f[i] + sim.ph[i]) * sway;
        const y = H - sim.y[i] * H;
        ctx!.globalAlpha = alpha > 1 ? 1 : alpha;
        ctx!.drawImage(sprite!.canvas, x - r, y - h, r * 2, h * 2);
      }
      ctx!.globalAlpha = 1;
      ctx!.globalCompositeOperation = "source-over";
    }

    function tick(now: number) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      clock += dt;
      const { phase: current, active: on } = live.current;

      if (resizePending && now - lastResize >= RESIZE_THROTTLE_MS) applySize(now);

      // Colour: a timed cross-fade from wherever it is now, so a change mid-fade doesn't jump.
      if (current !== colorPhase) {
        fadeFrom.set(rgb);
        colorPhase = current;
        fadeAge = 0;
      }
      const fading = fadeAge * 1000 < CROSSFADE_MS;
      if (fading) {
        fadeAge += dt;
        mixRgb(rgb, fadeFrom, colors[colorPhase], crossfadeEase((fadeAge * 1000) / CROSSFADE_MS));
        paintedDirty = true;
      }

      // Motion eases toward the state's row; the still frame takes it at once.
      motionVector(current, target);
      if (still) motion.set(target);
      else easeToward(motion, target, dt, MOTION_TAU);

      // The microphone level, fast up and slow down, so the field breathes with the voice instead of flickering.
      if (!still && motion[MOTION_INDEX.listen] > 0.01) {
        const raw = meter.current?.level() ?? 0;
        const want = raw > 1 ? 1 : raw > 0 ? raw : 0;
        level += (want - level) * (1 - Math.exp(-dt / (want > level ? LEVEL_ATTACK : LEVEL_RELEASE)));
      } else level = 0;

      const show = on ? 1 : 0;
      shownAlpha += (show - shownAlpha) * (1 - Math.exp(-dt / SHOW_TAU));
      if (Math.abs(show - shownAlpha) < 0.004) shownAlpha = show;

      if (!still) {
        frameValues(motion, level, clock, frame);
        stepField(sim, dt, frame[FRAME.rate], frame[FRAME.rise], motion[MOTION_INDEX.jitter]);
      }
      if (cssW > 0) draw();

      if (!on && shownAlpha === 0) {
        running = false;
        live.current.onGone();
        return;
      }
      // Animated: every frame. Still: only until the colour, the fade-in and any resize have settled.
      if (!still || fading || shownAlpha !== show || resizePending) raf = requestAnimationFrame(tick);
      else running = false;
    }

    function wake() {
      if (running || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    wakeRef.current = wake;

    function sleep() {
      cancelAnimationFrame(raf);
      running = false;
    }

    const resize = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1].contentRect;
      pendingW = box.width;
      pendingH = box.height;
      resizePending = true;
      // The first size is taken at once; later ones go through the throttle in tick().
      if (cssW === 0) applySize(performance.now());
      wake();
    });
    resize.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden) return wake();
      sleep();
      // Ended while hidden: there is no fade to watch.
      if (!live.current.active) live.current.onGone();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onMotionPref = () => {
      still = reduced.matches;
      if (still) seedStill(sim);
      wake();
    };
    reduced.addEventListener("change", onMotionPref);

    // The tokens could change with a theme class on <html>; --kb writes to its style attribute are ignored.
    const themes = new MutationObserver(() => {
      resolveColors(colors);
      fadeFrom.set(rgb);
      fadeAge = 0;
      wake();
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });

    wake();
    return () => {
      sleep();
      wakeRef.current = () => {};
      resize.disconnect();
      themes.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", onMotionPref);
      // Hand the bitmaps back now rather than at GC: iOS caps total canvas memory.
      canvas.width = canvas.height = 0;
      sprite.canvas.width = sprite.canvas.height = 0;
      band.canvas.width = band.canvas.height = 0;
    };
  }, [meter]);

  return (
    <div aria-hidden data-live-field={active ? "" : undefined} style={FIELD_STYLE}>
      <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  );
}
