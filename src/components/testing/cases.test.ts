import { describe, expect, it } from "vitest";
import { applyChanges, toSummary, type CaseSummary } from "@/components/testing/cases";

const check = (id: string, minute: number, status = "untested") =>
  toSummary({
    id,
    status,
    title: id,
    updated_at: `2026-01-01T10:0${minute}:00+00:00`,
  }) as CaseSummary;

describe("applyChanges", () => {
  const a = check("a", 1);
  const b = check("b", 1);

  it("updates in place, adds at the end and removes", () => {
    const a2 = check("a", 2, "pass");
    const c = check("c", 2);
    expect(applyChanges([a, b], [{ id: "a", row: a2 }, { id: "c", row: c }])).toEqual([a2, b, c]);
    expect(applyChanges([a, b], [{ id: "a", row: null }])).toEqual([b]);
  });

  it("keeps a newer copy it already holds", () => {
    const newer = check("a", 5, "fail");
    expect(applyChanges([newer], [{ id: "a", row: a }])).toEqual([newer]);
  });
});

describe("toSummary", () => {
  it("drops the long text", () => {
    const row = toSummary({ id: "a", steps: "1. Open", expected: "It opens" });
    expect(row).not.toHaveProperty("steps");
    expect(row).not.toHaveProperty("expected");
  });
});
