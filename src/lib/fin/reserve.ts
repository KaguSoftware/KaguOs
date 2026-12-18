/** Tax reserve maths. All values are TRY minor units; `bp` is basis points. */
import { applyBp, assertMinor, bigToMinor } from "./money";

/** Reserve share of an incoming TRY amount: amount x bp / 10000, half away from zero. */
export function reserveFor(amountTryMinor: number, bp: number): number {
  return applyBp(amountTryMinor, bp);
}

/**
 * Estimate, not tax advice: available cash = bank balances - tax reserve -
 * KDV collected but not yet declared. May be negative.
 */
export function availableCash(i: {
  bankTryMinor: number;
  reserveTryMinor: number;
  undeclaredKdvTryMinor: number;
}): number {
  return bigToMinor(
    BigInt(assertMinor(i.bankTryMinor)) -
      BigInt(assertMinor(i.reserveTryMinor)) -
      BigInt(assertMinor(i.undeclaredKdvTryMinor))
  );
}
