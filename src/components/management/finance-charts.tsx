"use client";

import { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatTRY, type MonthPoint } from "@/lib/finance";
import { EXPENSE, INCOME } from "@/components/management/chart-colors";

// The two label sizes the charts use, as multiples of the text-size preference
// rather than as bare numbers — a chart axis is text, and someone who turned
// the setting up because 11px was unreadable should not be handed an 11px
// axis. Strings, not numbers: recharts passes a number straight through as a
// unitless SVG font-size, and calc() needs to survive that.
const TICK_SM = "calc(11px * var(--text-scale, 1))";
const TICK_MD = "calc(12px * var(--text-scale, 1))";

// Below md, the phone layout. These charts load with ssr:false (see
// finance-charts-lazy), so the first render already runs in the browser and
// gets the real answer from getSnapshot: no wide-then-narrow flash and no
// hydration to mismatch. The server snapshot only exists to satisfy the API.
const NARROW = "(max-width: 767.98px)";

function subscribeNarrow(onChange: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false
  );
}

/** A category label cut to `max` characters, so it can't run under the bars. */
function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function compact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey: string; value: number }[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const income = payload.find((p) => p.dataKey === "income")?.value ?? 0;
  const expense = payload.find((p) => p.dataKey === "expense")?.value ?? 0;
  return (
    <div className="rounded-md border border-line bg-raised/95 px-3 py-2 shadow-lg shadow-black/40 backdrop-blur-md">
      <p className="mb-1 text-xs font-medium text-ink">{label}</p>
      <p className="flex justify-between gap-4 text-xs text-muted">
        <span>In</span>
        <span className="font-mono text-ink">{formatTRY(income)}</span>
      </p>
      <p className="flex justify-between gap-4 text-xs text-muted">
        <span>Out</span>
        <span className="font-mono text-ink">{formatTRY(expense)}</span>
      </p>
      <p className="mt-1 flex justify-between gap-4 border-t border-line pt-1 text-xs text-muted">
        <span>Net</span>
        <span className="font-mono text-ink">{formatTRY(income - expense)}</span>
      </p>
    </div>
  );
}

export function CashflowChart({ data }: { data: MonthPoint[] }) {
  // Twelve month labels in ~300px collide or get dropped by recharts, and
  // shrinking them below 11px is no answer: a phone shows the last six months,
  // at the larger tick size, so every label is a readable word.
  const narrow = useNarrow();
  const months = narrow ? data.slice(-6) : data;
  const tick = narrow ? TICK_MD : TICK_SM;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: INCOME }} aria-hidden />
          Income
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: EXPENSE }} aria-hidden />
          Expense
        </span>
        <span className="ms-auto text-faint">
          TL equivalent, last {months.length} months
        </span>
      </div>
      <div className="h-64 px-2 pb-2 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={months} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--line)" />
            {/* Axis labels ride the text-size preference like every other
                word in the app (lib/text-size.ts). Recharts writes fontSize as
                an SVG presentation attribute, which is parsed as a CSS value —
                so calc()/var() work here, and a plain `11` would not scale.
                The gutters below are sized for the largest step. */}
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--faint)", fontSize: tick }}
            />
            <YAxis
              width={52}
              tickLine={false}
              axisLine={false}
              tickFormatter={compact}
              tick={{ fill: "var(--faint)", fontSize: tick }}
            />
            <Tooltip
              content={<ChartTooltip />}
              cursor={{ fill: "oklch(1 0 0 / 5%)" }}
            />
            <Bar dataKey="income" name="Income" fill={INCOME} radius={[4, 4, 0, 0]} maxBarSize={20} />
            <Bar dataKey="expense" name="Expense" fill={EXPENSE} radius={[4, 4, 0, 0]} maxBarSize={20} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type BreakdownItem = { name: string; value: number; type: "income" | "expense" };

export function RecurringBreakdown({
  items,
  hiddenCount = 0,
}: {
  items: BreakdownItem[];
  /** Active items the chart dropped past its cap — money the total below omits. */
  hiddenCount?: number;
}) {
  const narrow = useNarrow();
  const height = Math.max(120, items.length * 34 + 24);
  // Summed off the charted rows, so the footer always adds up to the bars the
  // reader can see. In and out stay apart: netting a retainer against a
  // subscription would report a monthly bill nobody pays.
  let income = 0;
  let expense = 0;
  for (const item of items) {
    if (item.type === "income") income += item.value;
    else expense += item.value;
  }
  return (
    <>
      <div className="px-2 pb-2" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {/* The right margin is the value labels' room: they sit past the
              end of each bar, and the longest bar runs to the plot's edge, so
              without it its label is cut off by the SVG. On a phone the name
              column drops from 150px (~45% of the screen) to 96px, with names
              clipped to fit; the full names are in the list below. */}
          <BarChart
            data={items}
            layout="vertical"
            barCategoryGap="30%"
            margin={{ top: 5, right: 64, bottom: 5, left: 5 }}
          >
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={narrow ? 96 : 150}
              tickLine={false}
              axisLine={false}
              tickFormatter={(name: string) => (narrow ? clip(name, 13) : name)}
              tick={{ fill: "var(--muted)", fontSize: TICK_MD }}
            />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false}>
              {items.map((item) => (
                <Cell key={item.name} fill={item.type === "income" ? INCOME : EXPENSE} />
              ))}
              <LabelList
                dataKey="value"
                position="right"
                formatter={(value) => formatTRY(Number(value))}
                style={{ fill: "var(--muted)", fontSize: TICK_SM, fontFamily: "var(--font-mono)" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-[calc(13px*var(--text-scale,1))]">
        <span className="text-muted">
          Total per month
          {hiddenCount > 0 && (
            <span className="text-faint">
              {" "}
              · top {items.length}, {hiddenCount} more not charted
            </span>
          )}
        </span>
        <span className="flex items-center gap-3 font-mono">
          {income > 0 && <span className="text-primary-dim">{formatTRY(income)} in</span>}
          {expense > 0 && <span className="text-danger">{formatTRY(expense)} out</span>}
          {income === 0 && expense === 0 && <span className="text-faint">{formatTRY(0)}</span>}
        </span>
      </div>
    </>
  );
}
