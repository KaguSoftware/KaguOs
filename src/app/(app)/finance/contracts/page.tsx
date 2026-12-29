import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { ContractsPanel } from "@/components/management/contracts-panel";
import type { Contract } from "@/lib/types";

export const metadata: Metadata = { title: "Contracts" };

/**
 * Contracts, moved here from the (now hidden) Management section. Same table,
 * same RLS (management members, who are the finance members), same panel.
 */
export default async function ContractsPage() {
  const ctx = await requireFinance();
  const contracts = await rowsOrThrow(
    ctx.supabase.from("contracts").select("*").eq("is_demo", false).order("updated_at", { ascending: false }),
    "contracts"
  );
  return (
    <>
      <PageHeader
        title="Contracts"
        description="Signed agreements and their PDFs."
        actions={<NavAction href="/finance/contracts/new" label="New contract" icon={<Plus />} />}
      />
      <ContractsPanel contracts={contracts as Contract[]} />
    </>
  );
}