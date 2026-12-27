import { describe, expect, it } from "vitest";
import { byDay, monthDays, parseMonth, shiftMonth, type CalendarEntry } from "@/lib/calendar/logic";

describe("calendar months", () => {
  it("covers the month in whole weeks starting on Monday", () => {
    for (const month of ["2026-02", "2026-12", "2027-02", "2028-02", "2027-08"]) {
      const days = monthDays(month);
      expect(days.length % 7).toBe(0);
      expect(new Date(`${days[0]}T00:00:00Z`).getUTCDay()).toBe(1);
      expect(days).toContain(`${month}-01`);
      expect(new Set(days).size).toBe(days.length);
      expect(days.filter((d) => d.startsWith(month)).length).toBeGreaterThanOrEqual(28);
    }
    expect(monthDays("2027-02")).toHaveLength(28); // starts on a Monday
  });
  it("steps over the year and ignores nonsense", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(parseMonth("2026-13", "2026-12-28")).toBe("2026-12");
    expect(parseMonth(undefined, "2026-12-28")).toBe("2026-12");
    expect(parseMonth("2027-03", "2026-12-28")).toBe("2027-03");
  });
  it("puts what is open and yours first", () => {
    const e = (key: string, over: Partial<CalendarEntry> = {}): CalendarEntry => ({
      key, kind: "task", date: "2026-12-28", title: key, href: "/", ...over,
    });
    const day = byDay([e("done", { done: true, mine: true }), e("theirs"), e("mine", { mine: true })]).get("2026-12-28")!;
    expect(day.map((x) => x.key)).toEqual(["mine", "theirs", "done"]);
  });
});
