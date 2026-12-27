import { describe, expect, it } from "vitest";
import { mergeSnapshot, type GoneRows } from "@/lib/merge-snapshot";

type Row = { id: string; v: string; text?: string };
const t = (minute: number) => `2026-01-01T10:${String(minute).padStart(2, "0")}:00+00:00`;
const row = (id: string, minute: number, text = ""): Row => ({ id, v: t(minute), text });
const merge = (local: Row[], previous: Row[], snapshot: Row[], gone?: GoneRows) =>
  mergeSnapshot({ local, previous, snapshot, version: (r) => r.v, gone });

describe("mergeSnapshot", () => {
  const a = row("a", 1);
  const b = row("b", 2);

  it("takes newer server rows and new ones", () => {
    const a2 = row("a", 5, "edited");
    const c = row("c", 6);
    expect(merge([a, b], [a, b], [a2, b, c])).toEqual([a2, b, c]);
  });

  it("keeps a realtime change the snapshot was read before", () => {
    const claimed = row("a", 5, "claimed");
    expect(merge([claimed, b], [a, b], [a, b])).toEqual([claimed, b]);
  });

  it("keeps an optimistic edit, which has the server's version", () => {
    const edited = { ...a, text: "optimistic" };
    expect(merge([edited], [a], [{ ...a }])).toEqual([edited]);
  });

  it("keeps a row that arrived after the snapshot was read", () => {
    const fresh = row("c", 9);
    expect(merge([a, b, fresh], [a, b], [a, b])).toEqual([a, b, fresh]);
  });

  it("drops rows the server no longer has", () => {
    expect(merge([a, b], [a, b], [a])).toEqual([a]);
    // Never in a snapshot, but this one was read after it existed.
    expect(merge([a, row("c", 3)], [a], [a, row("d", 4)]).map((r) => r.id)).toEqual(["a", "d"]);
  });

  it("does not bring back a deleted row", () => {
    expect(merge([b], [a, b], [a, b], new Map([["a", null]]))).toEqual([b]);
  });

  it("lets a row that left scope return once it changes again", () => {
    const gone = new Map([["a", t(4)]]);
    expect(merge([b], [a, b], [a, b], gone)).toEqual([b]);
    const back = row("a", 7);
    expect(merge([b], [b], [back, b], gone)).toEqual([back, b]);
  });
});
