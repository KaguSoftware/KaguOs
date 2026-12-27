import { describe, expect, it } from "vitest";
import { answerKey, packFor } from "./intake";
import { answersCsv, buildBundle } from "./intake-export";

const pack = packFor("touch-padel");
const mode = answerKey(pack.key, "tax", "mode");
const rates = answerKey(pack.key, "tax", "rates");

function bundleAnswers(answers: Record<string, string>) {
  return buildBundle({
    project: { id: "p", name: "Club" },
    pack,
    answers,
    rows: [],
    progress: { done: 0, total: 0, pct: 0 },
    submittedAt: null,
    outstanding: [],
    now: "2026-01-01T00:00:00Z",
  }).answers;
}

describe("exported answers", () => {
  it("keeps an answer whose question is on screen", () => {
    const answers = { [mode]: "rates", [rates]: "Drinks 5%" };
    expect(answersCsv(pack, answers)).toContain("Drinks 5%");
    expect(bundleAnswers(answers)).toEqual(answers);
  });

  it("leaves out answers hidden by a later choice, blanks, and other packs", () => {
    const answers = {
      [mode]: "zero",
      [rates]: "Drinks 5%",
      [answerKey(pack.key, "languages", "note")]: " ",
      "old-pack.card.field": "stale",
    };
    const csv = answersCsv(pack, answers);
    expect(csv).toContain(mode);
    expect(csv).not.toContain("Drinks 5%");
    expect(csv).not.toContain("stale");
    expect(bundleAnswers(answers)).toEqual({ [mode]: "zero" });
  });
});
