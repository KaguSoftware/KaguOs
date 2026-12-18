/** Profitability and runway ratios. Pure. */
import { roundDiv } from "./money";

/** marginBp = margin / revenue in basis points (null when revenue <= 0). */
export function margin(
  revenueMinor: number,
  costMinor: number,
): { marginMinor: number; marginBp: number | null } {
  const marginMinor = revenueMinor - costMinor;
  if (revenueMinor <= 0) return { marginMinor, marginBp: null };
  return { marginMinor, marginBp: Number(roundDiv(BigInt(marginMinor) * BigInt(10000), BigInt(revenueMinor))) };
}

/** Average of the monthly burns, rounded to a whole minor unit (0 for none). */
export function averageBurn(monthlyBurns: number[]): number {
  if (monthlyBurns.length === 0) return 0;
  const sum = monthlyBurns.reduce((a, b) => a + b, 0);
  return Number(roundDiv(BigInt(sum), BigInt(monthlyBurns.length)));
}

/** Months of cash left = available / average burn, 1 decimal. null when burn <= 0; 0 when cash <= 0. */
export function runwayMonths(availableMinor: number, monthlyBurns: number[]): number | null {
  const burn = averageBurn(monthlyBurns);
  if (burn <= 0) return null;
  if (availableMinor <= 0) return 0;
  return Math.round((availableMinor / burn) * 10) / 10;
}

/** Revenue per hour in minor units (rounded). null without positive hours. */
export function effectiveHourly(revenueMinor: number, hours: number | null): number | null {
  if (hours == null || !(hours > 0)) return null;
  return Math.round(revenueMinor / hours);
}
