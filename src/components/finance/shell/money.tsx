import { formatMoney } from "@/lib/fin/format";
import { roundDiv } from "@/lib/fin/money";
import { cn } from "@/lib/utils";

type Tone = "auto" | "income" | "expense" | "plain";

/**
 * A money amount: tabular figures so columns line up, Turkish formatting for
 * TRY and standard for USD/EUR (formatMoney owns that). Pure, no client JS, so
 * server and client screens both use it.
 *
 * `signed` adds an explicit + / − for ledger-style rows; `tone="auto"` tints
 * positive green and negative red (the validated chart hues' text cousins).
 */
export function Money({
  minor,
  currency,
  signed = false,
  tone = "plain",
  whole = false,
  className,
}: {
  minor: number | null | undefined;
  currency: string;
  signed?: boolean;
  tone?: Tone;
  /** Round to whole units and hide the decimals — headline figures only. */
  whole?: boolean;
  className?: string;
}) {
  if (minor === null || minor === undefined) {
    return <span className={cn("tabular-nums text-faint", className)}>—</span>;
  }
  // Headlines only: round to whole units (same half-away-from-zero rule as the
  // ledger) and drop the ",00", so the eye reads "10.524 ₺" in one fixation.
  const shown = whole
    ? Number(roundDiv(BigInt(minor), BigInt(100)) * BigInt(100))
    : minor;
  let text = formatMoney(signed ? Math.abs(shown) : shown, currency);
  if (whole) text = text.replace(/[.,]00(?=\D*$)/, "");
  const sign = signed ? (minor < 0 ? "−" : minor > 0 ? "+" : "") : "";
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        tone === "auto" && minor > 0 && "text-primary-dim",
        tone === "auto" && minor < 0 && "text-danger",
        tone === "income" && "text-primary-dim",
        tone === "expense" && "text-danger",
        className
      )}
    >
      {sign}
      {text}
    </span>
  );
}
