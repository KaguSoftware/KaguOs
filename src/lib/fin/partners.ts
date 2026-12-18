/** Partner profit allocation and balances (TRY minor units). */
import { assertMinor, bigToMinor } from "./money";

/**
 * Split `profitMinor` between partners in proportion to `share_bp`, by the
 * largest-remainder method: the parts sum EXACTLY to the profit, also for a
 * loss (negative profit). Shares are normalised by their own total, so they do
 * not have to add to 10000. Ties on the remainder go to the smaller id
 * (string order), so the result is deterministic. Output keeps input order.
 * Throws RangeError for a non-zero profit when the total share is 0.
 */
export function allocateProfit(
  profitMinor: number,
  partners: { id: string; share_bp: number }[]
): { id: string; amountMinor: number }[] {
  assertMinor(profitMinor);
  for (const p of partners) {
    if (!Number.isSafeInteger(p.share_bp) || p.share_bp < 0) {
      throw new RangeError(`share_bp must be a non-negative integer for partner ${p.id}`);
    }
  }
  const total = partners.reduce((s, p) => s + BigInt(p.share_bp), BigInt(0));
  if (profitMinor === 0 || partners.length === 0) {
    return partners.map((p) => ({ id: p.id, amountMinor: 0 }));
  }
  if (total === BigInt(0)) throw new RangeError("Partner shares sum to 0, cannot allocate profit");

  const negative = profitMinor < 0;
  const mag = BigInt(Math.abs(profitMinor));
  const parts = partners.map((p, index) => {
    const exact = mag * BigInt(p.share_bp);
    return { index, id: p.id, floor: exact / total, rem: exact % total };
  });
  let leftover = mag - parts.reduce((s, p) => s + p.floor, BigInt(0));
  const order = [...parts].sort((a, b) =>
    a.rem === b.rem ? (a.id < b.id ? -1 : a.id > b.id ? 1 : a.index - b.index) : a.rem > b.rem ? -1 : 1
  );
  const bonus = new Set<number>();
  for (const p of order) {
    if (leftover <= BigInt(0)) break;
    if (p.rem === BigInt(0)) break; // zero-share partners never receive a unit
    bonus.add(p.index);
    leftover -= BigInt(1);
  }
  return parts.map((p) => {
    const m = p.floor + (bonus.has(p.index) ? BigInt(1) : BigInt(0));
    return { id: p.id, amountMinor: bigToMinor(negative ? -m : m) };
  });
}

/** Whole of the profit, in basis points. Partner shares may total less; the rest stays with the company. */
export const WHOLE_BP = 10000;

/**
 * Split profit between partners by their ABSOLUTE share of the whole (30% means
 * 30% of the profit, not 30% of what the partners hold between them). Whatever
 * the partners' shares leave over is retained by the company. Partner parts plus
 * the retained part sum EXACTLY to the profit (largest remainder, as above).
 * Throws RangeError when the shares total more than 100%.
 */
export function allocateWithRetained(
  profitMinor: number,
  partners: { id: string; share_bp: number }[]
): { partners: { id: string; amountMinor: number }[]; retainedMinor: number; retainedBp: number } {
  const total = partners.reduce((s, p) => s + p.share_bp, 0);
  if (total > WHOLE_BP) {
    throw new RangeError(`Partner shares total ${(total / 100).toFixed(2)}%, more than 100%`);
  }
  const retainedBp = WHOLE_BP - total;
  // The company is one more claimant, so the shares are normalised by exactly 10000.
  const COMPANY = "\u0000company";
  const parts = allocateProfit(profitMinor, [...partners, { id: COMPANY, share_bp: retainedBp }]);
  return {
    partners: parts.filter((p) => p.id !== COMPANY),
    retainedMinor: parts.find((p) => p.id === COMPANY)?.amountMinor ?? 0,
    retainedBp,
  };
}

/**
 * Running balance owed to a partner: sum of POSTED entries only (void ignored).
 * Project payouts are settled against a project share (lib/fin/payouts.ts), not
 * against the company-wide split, so they never count here.
 */
export function partnerBalance(entries: { amount_minor: number; status: string; kind?: string }[]): number {
  let total = BigInt(0);
  for (const e of entries) {
    if (e.kind === "project_payout") continue;
    if (e.status === "posted") total += BigInt(assertMinor(e.amount_minor));
  }
  return bigToMinor(total);
}
