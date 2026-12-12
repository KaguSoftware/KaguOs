/**
 * The live-talk particle field's math: colour cross-fade, the fade toward the
 * midpoint, the per-state motion table and the recycled particle pool. The
 * canvas drawing itself is checked by eye and profiled in a browser harness.
 */
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buttonClasses } from "@/lib/utils";
import {
  FRAME,
  FRAME_LENGTH,
  LiveField,
  MAX_PARTICLES,
  MIN_PARTICLES,
  MOTION_KEYS,
  MOTION_LENGTH,
  PHASES,
  PHASE_COLOR,
  PHASE_MOTION,
  SPEAK_PERIOD,
  aliveCount,
  createFieldSim,
  crossfadeEase,
  easeToward,
  fieldAlpha,
  frameValues,
  mixRgb,
  motionVector,
  particleCount,
  seedStill,
  stepField,
  type LivePhase,
} from "../live-field";

/** Runs a state for `seconds` at 60fps with a fixed mic level, returning the pool. */
function run(phase: LivePhase, seconds: number, level = 0, width = 390, height = 422) {
  const sim = createFieldSim(MAX_PARTICLES, 42);
  sim.count = particleCount(width, height);
  const m = motionVector(phase);
  const frame = new Float32Array(FRAME_LENGTH);
  const dt = 1 / 60;
  let clock = 0;
  let peak = 0;
  for (let t = 0; t < seconds * 60; t++) {
    clock += dt;
    frameValues(m, level, clock, frame);
    stepField(sim, dt, frame[FRAME.rate], frame[FRAME.rise], m[MOTION_KEYS.indexOf("jitter")]);
    peak = Math.max(peak, aliveCount(sim));
  }
  return { sim, peak };
}

describe("live field: colour", () => {
  it("keeps the four state colours from the tokens", () => {
    expect(PHASE_COLOR).toEqual({ connecting: "danger", listening: "primary", thinking: "amber", speaking: "info" });
  });

  it("mixes RGB linearly into the same array, clamping t", () => {
    const out = new Float32Array(3);
    const red = [240, 90, 90];
    const blue = [110, 180, 240];
    expect(mixRgb(out, red, blue, 0)).toBe(out);
    expect(Array.from(out)).toEqual(red);
    expect(Array.from(mixRgb(out, red, blue, 1))).toEqual(blue);
    expect(Array.from(mixRgb(out, red, blue, 0.5))).toEqual([175, 135, 165]);
    expect(Array.from(mixRgb(out, red, blue, 7))).toEqual(blue);
    expect(Array.from(mixRgb(out, red, blue, -1))).toEqual(red);
  });

  it("cross-fades on an ease-out from 0 to 1", () => {
    expect(crossfadeEase(0)).toBe(0);
    expect(crossfadeEase(1)).toBe(1);
    expect(crossfadeEase(2)).toBe(1);
    expect(crossfadeEase(0.5)).toBeGreaterThan(0.5);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      expect(crossfadeEase(t)).toBeGreaterThanOrEqual(prev);
      prev = crossfadeEase(t);
    }
  });
});

describe("live field: shape", () => {
  it("is full at the bottom edge and fully transparent from the midpoint (the field's top) up", () => {
    expect(fieldAlpha(-0.02)).toBe(1);
    expect(fieldAlpha(0)).toBe(1);
    expect(fieldAlpha(1)).toBe(0);
    expect(fieldAlpha(1.3)).toBe(0);
    expect(fieldAlpha(0.999)).toBeLessThan(1e-5);
    let prev = 1;
    for (let y = 0.1; y < 1; y += 0.1) {
      expect(fieldAlpha(y)).toBeLessThan(prev);
      prev = fieldAlpha(y);
    }
  });

  it("scales the pool with the area, within bounds", () => {
    expect(particleCount(390, 422)).toBeGreaterThan(100);
    expect(particleCount(390, 422)).toBeLessThan(130);
    expect(particleCount(1056, 400)).toBeGreaterThan(particleCount(390, 422));
    expect(particleCount(2560, 720)).toBe(MAX_PARTICLES);
    expect(particleCount(0, 0)).toBe(MIN_PARTICLES);
  });
});

describe("live field: states", () => {
  it("gives every state its own motion row", () => {
    const rows = PHASES.map((p) => JSON.stringify(PHASE_MOTION[p]));
    expect(new Set(rows).size).toBe(4);
    for (const p of PHASES) expect(Object.keys(PHASE_MOTION[p]).sort()).toEqual([...MOTION_KEYS].sort());
  });

  it("connecting is sparse and slow; thinking is the fastest, tightest stream", () => {
    const { connecting, listening, thinking, speaking } = PHASE_MOTION;
    expect(connecting.rate).toBeLessThan(listening.rate);
    expect(connecting.rise).toBeLessThan(listening.rise);
    expect(thinking.rise).toBeGreaterThan(Math.max(connecting.rise, listening.rise, speaking.rise));
    expect(thinking.jitter).toBeLessThan(listening.jitter);
    expect(thinking.sway).toBeLessThan(listening.sway);
  });

  it("listening follows the mic level; the others ignore it", () => {
    const quiet = frameValues(motionVector("listening"), 0, 1, new Float32Array(FRAME_LENGTH));
    const loud = frameValues(motionVector("listening"), 1, 1, new Float32Array(FRAME_LENGTH));
    expect(loud[FRAME.rate]).toBeGreaterThan(quiet[FRAME.rate] * 3);
    expect(loud[FRAME.rise]).toBeGreaterThan(quiet[FRAME.rise] * 2);
    const t0 = frameValues(motionVector("thinking"), 0, 1, new Float32Array(FRAME_LENGTH));
    const t1 = frameValues(motionVector("thinking"), 1, 1, new Float32Array(FRAME_LENGTH));
    expect(Array.from(t1)).toEqual(Array.from(t0));
  });

  it("speaking launches in pulses; connecting dims in and out", () => {
    const frame = new Float32Array(FRAME_LENGTH);
    const speaking = motionVector("speaking");
    const connecting = motionVector("connecting");
    const rates: number[] = [];
    const alphas: number[] = [];
    for (let t = 0; t < SPEAK_PERIOD * 3; t += 0.02) {
      rates.push(frameValues(speaking, 0, t, frame)[FRAME.rate]);
      alphas.push(frameValues(connecting, 0, t, frame)[FRAME.alpha]);
    }
    expect(Math.max(...rates)).toBeGreaterThan(Math.min(...rates) * 20);
    expect(Math.max(...alphas)).toBeGreaterThan(Math.min(...alphas) * 2);
  });

  it("eases between states instead of snapping", () => {
    const m = motionVector("connecting");
    const target = motionVector("thinking");
    easeToward(m, target, 1 / 60, 0.4);
    const rise = MOTION_KEYS.indexOf("rise");
    expect(m[rise]).toBeGreaterThan(PHASE_MOTION.connecting.rise);
    // One frame covers only a few percent of the way.
    const { connecting, thinking } = PHASE_MOTION;
    expect((m[rise] - connecting.rise) / (thinking.rise - connecting.rise)).toBeLessThan(0.1);
    for (let i = 0; i < 120; i++) easeToward(m, target, 1 / 60, 0.4);
    expect(m[rise]).toBeCloseTo(PHASE_MOTION.thinking.rise, 2);
    expect(m.length).toBe(MOTION_LENGTH);
  });
});

describe("live field: particle pool", () => {
  it("never launches past the pool, and nothing lives at or above the top edge", () => {
    for (const phase of PHASES) {
      const { sim, peak } = run(phase, 6, 1);
      expect(peak).toBeLessThanOrEqual(sim.count);
      for (let i = 0; i < sim.alive.length; i++) if (sim.alive[i]) expect(sim.y[i]).toBeLessThan(1);
    }
  });

  it("is denser while thinking than while connecting, and listening fills up with a loud voice", () => {
    expect(run("thinking", 4).peak).toBeGreaterThan(run("connecting", 4).peak * 2);
    expect(run("listening", 4, 1).peak).toBeGreaterThan(run("listening", 4, 0).peak * 2);
  });

  it("recycles: particles reach the top and new ones launch from the bottom", () => {
    const { sim } = run("thinking", 10);
    let low = 0;
    for (let i = 0; i < sim.alive.length; i++) if (sim.alive[i] && sim.y[i] < 0.2) low++;
    expect(low).toBeGreaterThan(0);
    expect(aliveCount(sim)).toBeGreaterThan(0);
  });

  it("does not release a wall of particles after a long pause", () => {
    const sim = createFieldSim(MAX_PARTICLES, 3);
    sim.count = 120;
    stepField(sim, 5, 0.3, 0.6, 0.1);
    expect(aliveCount(sim)).toBeLessThanOrEqual(30);
  });

  it("is deterministic, and the still frame is the same every time", () => {
    expect(Array.from(run("speaking", 3).sim.y)).toEqual(Array.from(run("speaking", 3).sim.y));
    const a = createFieldSim(MAX_PARTICLES, 1);
    const b = createFieldSim(MAX_PARTICLES, 99);
    a.count = b.count = 120;
    seedStill(a);
    seedStill(b);
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
    expect(aliveCount(a)).toBe(42);
  });
});

describe("live field: component", () => {
  it("renders nothing on the server (it portals to <body> once in the browser)", () => {
    const meter = createRef<{ level: () => number }>();
    expect(renderToStaticMarkup(createElement(LiveField, { active: true, phase: "listening", meter }))).toBe("");
  });

  it("End's touch height wins over the small button's 36px", () => {
    const classes = buttonClasses("danger", "sm", "touch:h-11 touch:px-4").split(" ");
    expect(classes).toContain("touch:h-11");
    expect(classes).not.toContain("touch:h-9");
  });
});
