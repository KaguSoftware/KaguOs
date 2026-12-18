import { Badge, type BadgeTone } from "@/components/ui/badge";
import { formatDateTR } from "@/lib/fin/format";
import type { FxSource } from "@/lib/fin/types";
import { cn } from "@/lib/utils";

const SOURCE_LABEL: Record<FxSource, string> = {
  identity: "Base currency",
  tcmb: "TCMB",
  tcmb_stale: "TCMB, stale",
  manual: "Manual rate",
  legacy_manual: "Legacy rate",
  missing: "No rate",
};

const SOURCE_TONE: Record<FxSource, BadgeTone> = {
  identity: "faint",
  tcmb: "neutral",
  tcmb_stale: "amber",
  manual: "info",
  legacy_manual: "amber",
  missing: "danger",
};

const SOURCE_TITLE: Partial<Record<FxSource, string>> = {
  tcmb_stale: "No rate was published for that day; an earlier TCMB rate was used.",
  legacy_manual:
    "Carried over from the old finance screen, which stored one hand-typed rate, not the rate of that day.",
  manual: "A rate typed in by hand, with a reason.",
  missing: "No rate could be found, so there is no TRY equivalent yet.",
};

/**
 * The exchange rate behind a TRY figure: rate, the date it is from, its source,
 * and a loud chip when the number is not a clean TCMB rate (stale, manual,
 * legacy, missing). Identity (TRY → TRY) renders nothing unless `showIdentity`.
 */
export function FxBadge({
  rate,
  rateDate,
  source,
  currency,
  showIdentity = false,
  className,
}: {
  rate: string | null | undefined;
  rateDate: string | null | undefined;
  source: FxSource | null | undefined;
  /** The foreign currency, for the "1 USD = …" phrasing. */
  currency?: string;
  showIdentity?: boolean;
  className?: string;
}) {
  if (!source || (source === "identity" && !showIdentity)) return null;
  const rateText = rate ? Number(rate).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[calc(13px*var(--text-scale,1))] text-muted", className)}>
      {rateText && source !== "identity" && (
        <span className="tabular-nums">
          {currency ? `1 ${currency} = ` : "Rate "}
          {rateText} ₺
        </span>
      )}
      {rateDate && source !== "identity" && (
        <span className="tabular-nums text-faint">{formatDateTR(rateDate)}</span>
      )}
      <Badge tone={SOURCE_TONE[source]} title={SOURCE_TITLE[source]}>
        {SOURCE_LABEL[source]}
      </Badge>
    </span>
  );
}
