/** `month` is 0-based, like Date's. */
export function toISO(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * The day a key press moves to from `iso` in a Monday-first calendar grid, or
 * null for a key the grid doesn't use. Page Up / Page Down keep the day of the
 * month where they can (Jan 31 → Feb 28).
 */
export function dayAfterKey(iso: string, key: string, rtl = false): string | null {
  const [year, month, day] = iso.split("-").map(Number);
  const weekday = (new Date(year, month - 1, day).getDay() + 6) % 7;
  const by = (days: number) => {
    const next = new Date(year, month - 1, day + days);
    return toISO(next.getFullYear(), next.getMonth(), next.getDate());
  };
  const byMonth = (months: number) => {
    const last = new Date(year, month + months, 0);
    return toISO(last.getFullYear(), last.getMonth(), Math.min(day, last.getDate()));
  };
  switch (key) {
    case "ArrowLeft":
      return by(rtl ? 1 : -1);
    case "ArrowRight":
      return by(rtl ? -1 : 1);
    case "ArrowUp":
      return by(-7);
    case "ArrowDown":
      return by(7);
    case "Home":
      return by(-weekday);
    case "End":
      return by(6 - weekday);
    case "PageUp":
      return byMonth(-1);
    case "PageDown":
      return byMonth(1);
    default:
      return null;
  }
}
