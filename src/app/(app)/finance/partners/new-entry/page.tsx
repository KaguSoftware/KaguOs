import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { PartnerEntryForm } from "@/components/finance/planning/partner-entry-form";

export const metadata: Metadata = { title: "New partner entry" };

export default async function NewPartnerEntryPage() {
  const ctx = await requireFinance();
  const partners = (await rowsOrThrow(
    ctx.supabase.from("fin_partners").select("id, name").eq("active", true).order("name"),
    "fin_partners"
  )) as { id: string; name: string }[];
  return (
    <CreatePage
      title="New partner entry"
      hint="Internal partner agreement. Capital in raises what the company owes the partner, a draw lowers it."
    >
      <PartnerEntryForm partners={partners} />
    </CreatePage>
  );
}
