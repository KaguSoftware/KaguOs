"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { BalancePoint, ForecastPoint, StackPoint, StackSeries } from "./charts";

// recharts is large; these load after the page is interactive. The skeleton
// reserves the exact height (legend row + h-64 plot) so nothing jumps.
const placeholder = () => (
  <div className="px-4 pb-2 pt-3">
    <Skeleton className="h-[calc(18px+16rem)]" />
  </div>
);

const Balance = dynamic(() => import("./charts").then((m) => m.BalanceChart), { ssr: false, loading: placeholder });
const Stack = dynamic(() => import("./charts").then((m) => m.CategoryStackChart), { ssr: false, loading: placeholder });
const Forecast = dynamic(() => import("./charts").then((m) => m.ForecastChart), { ssr: false, loading: placeholder });

export function BalanceChart({ data }: { data: BalancePoint[] }) {
  return <Balance data={data} />;
}
export function CategoryStackChart(props: { data: StackPoint[]; series: StackSeries[] }) {
  return <Stack {...props} />;
}
export function ForecastChart({ data }: { data: ForecastPoint[] }) {
  return <Forecast data={data} />;
}
