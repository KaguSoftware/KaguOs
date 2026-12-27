import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSection } from "@/lib/data/session";
import { selectOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  ContractFilePanel,
  DeleteContractButton,
  EditContractForm,
} from "@/components/management/contract-bits";
import type { Contract } from "@/lib/types";

export const metadata: Metadata = { title: "Contract" };

const BACK = "/finance/contracts";

export default async function ContractPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("management");

  const { data: contract } = await selectOrThrow(
    ctx.supabase.from("contracts").select("*").eq("id", id).eq("is_demo", ctx.showcase).maybeSingle(),
    "contracts"
  );
  if (!contract) notFound();

  // No render-time signing: the file link mints its own short-lived URL when
  // clicked, so it can't go stale on a page held in the router cache.

  return (
    <>
      {/* Desktop's way back. On a phone the nav bar's back chevron (PageHeader
          `back`) replaces it. */}
      <Link
        href={BACK}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All contracts
        <LinkPending />
      </Link>
      <PageHeader text title={contract.title} description={contract.client} back={BACK} />

      <div className="grid max-w-3xl gap-6">
        <Panel>
          <PanelHeader title="File" />
          <ContractFilePanel contract={contract as Contract} />
        </Panel>
        <Panel>
          <PanelHeader title="Details" />
          <EditContractForm contract={contract as Contract} />
        </Panel>
        <DeleteContractButton contractId={contract.id} title={contract.title} />
      </div>
    </>
  );
}
