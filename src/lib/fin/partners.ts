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

/** Running balance owed to a partner: sum of POSTED entries only (void ignored). */
export function partnerBalance(entries: { amount_minor: number; status: string }[]): number {
  let total = BigInt(0);
  for (const e of entries) {
    if (e.status === "posted") total += BigInt(assertMinor(e.amount_minor));
  }
  return bigToMinor(total);
}
