"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/fin/format";
import {
  BALANCE_LINE,
  FORECAST_BEST,
  FORECAST_EXPECTED,
  FORECAST_WORST,
} from "./chart-colors";

const TICK_SM = "calc(11px * var(--text-scale, 1))";
const TICK_MD = "calc(12px * var(--text-scale, 1))";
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

/** Axis labels from major-unit numbers: 1.2M, 340k. */
function compact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

const tryText = (major: number) => formatMoney(Math.round(major * 100), "TRY");

function Legend({ items, note }: { items: { label: string; color: string; dashed?: boolean }[]; note: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 text-xs text-muted">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span
            className="h-0.5 w-3 rounded-sm"
            style={{
              background: item.dashed ? "transparent" : item.color,
              borderTop: item.dashed ? `2px dashed ${item.color}` : undefined,
              height: item.dashed ? 0 : 10,
              width: 10,
            }}
            aria-hidden
          />
          {item.label}
        </span>
      ))}
      <span className="ms-auto text-faint">{note}</span>
    </div>
  );
}

type TipRow = { name?: string; value?: number | string; color?: string; dataKey?: string | number };

function Tip({ active, payload, label, total }: { active?: boolean; payload?: TipRow[]; label?: string; total?: boolean }) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = payload.filter((p) => Number(p.value) !== 0);
  const sum = rows.reduce((s, p) => s + Number(p.value ?? 0), 0);
  return (
    <div className="rounded-md border border-line bg-raised/95 px-3 py-2 shadow-lg shadow-black/40 backdrop-blur-md">
      <p className="mb-1 text-xs font-medium text-ink">{label}</p>
      {rows.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center justify-between gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: p.color }} aria-hidden />
            {p.name}
          </span>
          <span className="font-mono tabular-nums text-ink">{tryText(Number(p.value))}</span>
        </p>
      ))}
      {total && rows.length > 1 && (
        <p className="mt-1 flex justify-between gap-4 border-t border-line pt-1 text-xs text-muted">
          <span>Total</span>
          <span className="font-mono tabular-nums text-ink">{tryText(sum)}</span>
        </p>
      )}
    </div>
  );
}

export type BalancePoint = { label: string; balance: number };

/** Total cash across accounts, TRY, month-end. */
export function BalanceChart({ data }: { data: BalancePoint[] }) {
  const narrow = useNarrow();
  const points = narrow ? data.slice(-6) : data;
  const tick = narrow ? TICK_MD : TICK_SM;
  return (
    <div>
      <Legend
        items={[{ label: "Cash balance", color: BALANCE_LINE }]}
        note={`TRY, month-end, last ${points.length} months`}
      />
      <div className="h-64 px-2 pb-2 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points}>
            <defs>
              <linearGradient id="fin-balance-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={BALANCE_LINE} stopOpacity={0.28} />
                <stop offset="100%" stopColor={BALANCE_LINE} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={compact} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <Tooltip content={<Tip />} cursor={{ stroke: "var(--line-strong)" }} />
            <Area
              type="monotone"
              dataKey="balance"
              name="Cash balance"
              stroke={BALANCE_LINE}
              strokeWidth={2}
              fill="url(#fin-balance-fill)"
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type StackSeries = { key: string; name: string; color: string };
export type StackPoint = { label: string } & Record<string, number | string>;

/** Expenses per month, stacked by category (top N + "Other"). */
export function CategoryStackChart({ data, series }: { data: StackPoint[]; series: StackSeries[] }) {
  const narrow = useNarrow();
  const points = narrow ? data.slice(-6) : data;
  const tick = narrow ? TICK_MD : TICK_SM;
  return (
    <div>
      <Legend
        items={series.map((s) => ({ label: s.name, color: s.color }))}
        note={`TRY, last ${points.length} months`}
      />
      <div className="h-64 px-2 pb-2 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={compact} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <Tooltip content={<Tip total />} cursor={{ fill: "oklch(1 0 0 / 5%)" }} />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stackId="expenses"
                fill={s.color}
                maxBarSize={28}
                isAnimationActive={false}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type ForecastPoint = { label: string; best: number; expected: number; worst: number };

/** Projected end-of-month cash, three scenarios. */
export function ForecastChart({ data }: { data: ForecastPoint[] }) {
  const tick = useNarrow() ? TICK_MD : TICK_SM;
  return (
    <div>
      <Legend
        items={[
          { label: "Best", color: FORECAST_BEST, dashed: true },
          { label: "Expected", color: FORECAST_EXPECTED },
          { label: "Worst", color: FORECAST_WORST, dashed: true },
        ]}
        note="TRY, end-of-month cash"
      />
      <div className="h-64 px-2 pb-2 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={compact} tick={{ fill: "var(--faint)", fontSize: tick }} />
            <Tooltip content={<Tip />} cursor={{ stroke: "var(--line-strong)" }} />
            <Line type="monotone" dataKey="best" name="Best" stroke={FORECAST_BEST} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="expected" name="Expected" stroke={FORECAST_EXPECTED} strokeWidth={2.25} dot={{ r: 3 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="worst" name="Worst" stroke={FORECAST_WORST} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
