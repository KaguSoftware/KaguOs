import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { ReserveForm } from "@/components/finance/reports/reserve-form";

export const metadata: Metadata = { title: "Tax reserve entry" };

export default async function NewReserveEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  await requireFinance();
  const { kind } = await searchParams;
  return (
    <CreatePage title="Tax reserve entry" hint="Record a tax payment, or correct the reserve by hand. An estimate, not tax advice.">
      <ReserveForm initialKind={kind === "manual" ? "manual" : "release"} />
    </CreatePage>
  );
}
