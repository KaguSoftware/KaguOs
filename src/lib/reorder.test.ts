import { describe, expect, it } from "vitest";
import { moveInOrder } from "@/lib/reorder";

const rows = (...sorts: number[]) => sorts.map((sort, i) => ({ id: "abcde"[i], sort }));

describe("moveInOrder", () => {
  it("swaps two rows and leaves the rest alone", () => {
    expect(moveInOrder(rows(10, 20, 30), "b", "up")).toEqual([
      { id: "b", sort: 10 },
      { id: "a", sort: 20 },
    ]);
  });

  it("keeps tied rows in place relative to the rest of the list", () => {
    const list = rows(10, 20, 20, 30);
    const changed = new Map(moveInOrder(list, "c", "up").map((row) => [row.id, row.sort]));
    const after = list
      .map((row) => ({ ...row, sort: changed.get(row.id) ?? row.sort }))
      .sort((a, b) => a.sort - b.sort);
    expect(after.map((row) => row.id)).toEqual(["a", "c", "b", "d"]);
    expect(new Set(after.map((row) => row.sort)).size).toBe(4);
  });

  it("does nothing at either end, or for a row that is gone", () => {
    expect(moveInOrder(rows(0, 1), "a", "up")).toEqual([]);
    expect(moveInOrder(rows(0, 1), "b", "down")).toEqual([]);
    expect(moveInOrder(rows(0, 1), "z", "down")).toEqual([]);
  });
});
