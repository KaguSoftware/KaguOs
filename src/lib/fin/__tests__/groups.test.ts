import { describe, expect, it } from "vitest";
import { closesLoop, groupResolver, totalsByGroup } from "../groups";

const cats = [
  { id: "soft", parent_id: null, expense_group: "subscription" as const },
  { id: "claude", parent_id: "soft", expense_group: null },
  { id: "deep", parent_id: "claude" },
  { id: "fees", parent_id: null, expense_group: "company_fee" as const },
  { id: "cards", parent_id: "fees", expense_group: "other" as const },
  { id: "loose", parent_id: null, expense_group: null },
  { id: "cyc1", parent_id: "cyc2" },
  { id: "cyc2", parent_id: "cyc1" },
];

describe("groupResolver", () => {
  const g = groupResolver(cats);
  it("uses a category's own group", () => {
    expect(g("soft")).toBe("subscription");
    expect(g("fees")).toBe("company_fee");
  });
  it("a child takes the nearest ancestor's group", () => {
    expect(g("claude")).toBe("subscription");
    expect(g("deep")).toBe("subscription");
  });
  it("a child's own group wins over its parent's", () => {
    expect(g("cards")).toBe("other");
  });
  it("no group anywhere, unknown, uncategorised or a cycle: other", () => {
    expect(g("loose")).toBe("other");
    expect(g("nope")).toBe("other");
    expect(g("uncategorized")).toBe("other");
    expect(g(null)).toBe("other");
    expect(g("cyc1")).toBe("other");
  });
});

describe("totalsByGroup", () => {
  it("sums signed amounts into all three groups", () => {
    const g = groupResolver(cats);
    expect(
      totalsByGroup(
        [
          { categoryId: "claude", minor: 1000 },
          { categoryId: "soft", minor: 500 },
          { categoryId: "fees", minor: 17000 },
          { categoryId: "claude", minor: -200 },
        ],
        g
      )
    ).toEqual({ company_fee: 17000, subscription: 1300, other: 0 });
  });
});

describe("closesLoop", () => {
  it("refuses itself and anything below it, and survives an existing loop", () => {
    expect(closesLoop(cats, "soft", "soft")).toBe(true);
    expect(closesLoop(cats, "soft", "deep")).toBe(true);
    expect(closesLoop(cats, "deep", "fees")).toBe(false);
    expect(closesLoop(cats, "soft", null)).toBe(false);
    expect(closesLoop(cats, "soft", "cyc1")).toBe(false);
  });
});
