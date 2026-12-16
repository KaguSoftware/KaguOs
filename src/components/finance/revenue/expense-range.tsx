"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DatePicker } from "@/components/ui/date-picker";
import { Segmented } from "@/components/ui/segmented";
import { rangeForPreset, type RangePreset } from "@/components/ui/date-range-control";

const PRESETS = [
  { key: "mtd", label: "This month", short: "Month" },
  { key: "30d", label: "Last 30 days", short: "30 days" },
  { key: "qtd", label: "This quarter", short: "Quarter" },
  { key: "ytd", label: "Year to date", short: "YTD" },
  { key: "custom", label: "Custom", short: "Custom" },
] as const;

/** The range lives in the URL (the page is server-rendered); the active preset is derived from it. */
export function ExpenseRange({ today, from, to }: { today: string; from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  // Picking "Custom" reveals the date boxes even before the range changes.
  const [customOpen, setCustomOpen] = useState(false);

  const active: RangePreset =
    (["mtd", "30d", "qtd", "ytd"] as const).find((p) => {
      const r = rangeForPreset(p, today);
      return r?.from === from && r?.to === to;
    }) ?? "custom";

  function go(nextFrom: string, nextTo: string) {
    const next = new URLSearchParams(params.toString());
    const [a, b] = nextFrom > nextTo ? [nextTo, nextFrom] : [nextFrom, nextTo];
    next.set("from", a);
    next.set("to", b);
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-busy={pending}>
      <Segmented
        label="Date range preset"
        size="sm"
        options={PRESETS}
        className="max-sm:w-full"
        value={active}
        onChange={(key) => {
          setCustomOpen(key === "custom");
          const r = rangeForPreset(key, today);
          if (r) go(r.from, r.to);
        }}
      />
      {/* Exact dates only when asked for: a preset already says the range. */}
      {(active === "custom" || customOpen) && (
      <div className="flex w-full items-center gap-2 text-[calc(12px*var(--text-scale,1))] text-faint sm:w-auto">
        <DatePicker name="range-from" ariaLabel="Range start" value={from} onChange={(v) => v && go(v, to)} className="min-w-0 flex-1 sm:w-44 sm:flex-none" />
        <span aria-hidden>to</span>
        <DatePicker name="range-to" ariaLabel="Range end" value={to} onChange={(v) => v && go(from, v)} className="min-w-0 flex-1 sm:w-44 sm:flex-none" />
      </div>
      )}
    </div>
  );
}
