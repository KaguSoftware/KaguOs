// Finance v2 chart marks. Income/expense reuse the validated management pair
// (components/management/chart-colors.ts). The extra hues below were chosen
// inside the same L band (0.48–0.67 on the dark surface) and kept off the
// income green (hue 160) and out of the status-red zone so a category never
// reads as "good" or "bad" by colour alone; every stacked series also carries
// a legend entry and a tooltip row (secondary encoding).
// ⚠ Picked by hand to the HANDOFF rule — re-run the dataviz validator when it
// is next to hand.
export { INCOME, EXPENSE } from "@/components/management/chart-colors";

export const BALANCE_LINE = "oklch(0.64 0.12 250)";
export const FORECAST_BEST = "oklch(0.64 0.12 160)";
export const FORECAST_EXPECTED = "oklch(0.64 0.12 250)";
export const FORECAST_WORST = "oklch(0.58 0.15 25)";

/** Fixed positions: the same category keeps its colour as the window moves. */
export const CATEGORY_COLORS = [
  "oklch(0.58 0.15 25)",
  "oklch(0.64 0.12 75)",
  "oklch(0.62 0.10 200)",
  "oklch(0.60 0.12 250)",
  "oklch(0.58 0.13 300)",
  "oklch(0.60 0.14 340)",
] as const;
export const OTHER_COLOR = "oklch(0.52 0.02 250)";
