/**
 * KDV (VAT) splits. Always `gross = net + kdv` exactly; the only rounding is
 * `roundDiv` (half away from zero). `kdvBp` is basis points (2000 = 20%).
 */
import { applyBp, assertMinor, bigToMinor, roundDiv } from "./money";

export type KdvSplit = { net: number; kdv: number; gross: number };

function assertBp(bp: number): number {
  if (!Number.isSafeInteger(bp) || bp < 0) throw new RangeError(`KDV rate must be non-negative basis points, got ${String(bp)}`);
  return bp;
}

/** Net is known: kdv = round(net x bp / 10000), gross = net + kdv. */
export function fromNet(netMinor: number, kdvBp: number): KdvSplit {
  assertMinor(netMinor);
  assertBp(kdvBp);
  const kdv = applyBp(netMinor, kdvBp);
  return { net: netMinor, kdv, gross: assertMinor(netMinor + kdv) };
}

/** Gross is known: net = round(gross x 10000 / (10000 + bp)), kdv = gross - net. */
export function fromGross(grossMinor: number, kdvBp: number): KdvSplit {
  assertMinor(grossMinor);
  assertBp(kdvBp);
  const net = bigToMinor(roundDiv(BigInt(grossMinor) * BigInt(10000), BigInt(10000) + BigInt(kdvBp)));
  return { net, kdv: assertMinor(grossMinor - net), gross: grossMinor };
}
