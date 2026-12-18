import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { rowsOrThrow } from "@/lib/data/query";
import { todayInIstanbul } from "@/lib/utils";
import type { FinPartner, FinPartnerLedgerEntry } from "@/lib/fin/types";
import { PartnersView } from "@/components/finance/planning/partners-view";

export const metadata: Metadata = { title: "Partners" };

export default async function PartnersPage() {
  const ctx = await requireFinance();
  const [partners, ledger] = await Promise.all([
    rowsOrThrow(
      ctx.supabase.from("fin_partners").select("*").order("name"),
      "fin_partners"
    ) as Promise<FinPartner[]>,
    rowsOrThrow(
      ctx.supabase
        .from("fin_partner_ledger")
        .select("*")
        // Project payouts belong to /finance/payouts, not the company-wide split.
        .neq("kind", "project_payout")
        .order("entry_date", { ascending: true })
        .order("created_at", { ascending: true }),
      "fin_partner_ledger"
    ) as Promise<FinPartnerLedgerEntry[]>,
  ]);

  return (
    <>
      <PageHeader
        title="Partners"
        description="Capital, draws and profit shares between the partners."
        actions={<NavAction href="/finance/partners/new-entry" label="Add entry" icon={<Plus />} />}
      />
      <PartnersView partners={partners} ledger={ledger} today={todayInIstanbul()} />
    </>
  );
}
