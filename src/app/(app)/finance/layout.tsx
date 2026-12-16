import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { FinanceSubnav } from "@/components/finance/shell";

export const metadata: Metadata = { title: { default: "Finance", template: "%s · Finance" } };

/**
 * Finance is private to `fin_members` — a non-member gets a 404 from
 * requireFinance(), never a redirect (a redirect would confirm the page
 * exists). The guard lives HERE so every /finance route below is covered, and
 * each action re-checks with blockIfNotFinance().
 *
 * The layout persists across finance navigations, so the inbox count it shows
 * is refreshed by `revalidatePath("/finance", "layout")` in every action.
 */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireFinance();
  const { count } = await selectOrThrow(
    ctx.supabase
      .from("fin_transactions")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    "fin_transactions (pending)"
  );
  return (
    <>
      <FinanceSubnav pendingCount={count ?? 0} />
      {children}
    </>
  );
}
