const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-03" → "March 2026". */
export function monthName(month: string): string {
  const [y, m] = month.split("-");
  return `${NAMES[Number(m) - 1] ?? m} ${y}`;
}

/** The `count` months ending at (and including) the month of `today`, newest first. */
export function recentMonths(today: string, count = 24): { value: string; label: string }[] {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const value = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ value, label: monthName(value) });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

/** The month before the one `today` falls in: the usual period to allocate. */
export function previousMonth(today: string): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
