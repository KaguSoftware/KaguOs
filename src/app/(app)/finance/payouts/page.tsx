import type { Metadata } from "next";
import Link from "next/link";
import { HandCoins } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/finance/shell";
import { formatBp } from "@/lib/fin/format";
import { payoutsByPerson } from "@/lib/fin/payouts";
import { loadCategories, loadProjects, loadTaggedTransactions } from "@/components/finance/revenue/data";
import { loadPartners, loadProjectPayouts, loadShares } from "@/components/finance/revenue/shares-data";
import { AddPayeeButton } from "@/components/finance/planning/add-payee";
import { Stat } from "@/components/finance/revenue/ui";

export const metadata: Metadata = { title: "Payouts" };

export default async function PayoutsPage() {
  const ctx = await requireFinance();
  const [projects, transactions, categories, shares, partners, ledger] = await Promise.all([
    loadProjects(ctx.supabase),
    loadTaggedTransactions(ctx.supabase),
    loadCategories(ctx.supabase),
    loadShares(ctx.supabase),
    loadPartners(ctx.supabase),
    loadProjectPayouts(ctx.supabase),
  ]);

  const people = payoutsByPerson({ projects, transactions, categories, shares, partners, ledger });
  const earned = people.reduce((s, p) => s + p.earnedMinor, 0);
  const paid = people.reduce((s, p) => s + p.paidMinor, 0);
  const owed = people.reduce((s, p) => s + Math.max(0, p.owedMinor), 0);

  return (
    <>
      <PageHeader
        title="Payouts"
        description="Each person's percentage of each project: what it has earned, what was paid and what is still owed."
        actions={<AddPayeeButton />}
      />
      <div className="space-y-6">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Earned" hint="TRY, from income so far"><Money minor={earned} currency="TRY" /></Stat>
          <Stat label="Paid"><Money minor={paid} currency="TRY" /></Stat>
          <Stat label="Still owed"><Money minor={owed} currency="TRY" /></Stat>
        </div>
        {people.length === 0 ? (
          <Panel>
            <EmptyState
              icon={HandCoins}
              title="No project shares yet"
              hint="Open a project and add each person's percentage under Team shares."
            />
          </Panel>
        ) : (
          people.map((p) => (
            <Panel key={p.partnerId}>
              <PanelHeader
                title={p.name}
                summary={p.owedMinor > 0 ? "Still owed" : p.owedMinor < 0 ? "Paid ahead" : "Settled"}
                action={
                  <span className="text-sm font-semibold">
                    <Money minor={p.owedMinor} currency="TRY" tone={p.owedMinor < 0 ? "expense" : "plain"} />
                  </span>
                }
              />
              <div className="hidden grid-cols-[1.6fr_0.6fr_1fr_1fr_1fr] gap-x-4 border-b border-line px-4 py-2 text-[calc(11px*var(--text-scale,1))] font-medium tracking-wide text-faint uppercase md:grid">
                <span>Project</span>
                <span className="text-right">Share</span>
                <span className="text-right">Earned</span>
                <span className="text-right">Paid</span>
                <span className="text-right">Owed</span>
              </div>
              <ul>
                {p.projects.map((r) => (
                  <li key={r.projectId} className="border-b border-line last:border-b-0">
                    <Link
                      href={`/finance/projects/${r.projectId}`}
                      className="chrome pressable-row grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-2.5 text-sm hover:bg-raised md:grid-cols-[1.6fr_0.6fr_1fr_1fr_1fr] md:items-center"
                    >
                      <span className="min-w-0 truncate text-ink">
                        {r.projectName}
                        {!r.active && <span className="text-faint"> · share off</span>}
                      </span>
                      <span className="text-right tabular-nums text-muted">{formatBp(r.shareBp)}</span>
                      <span className="md:text-right"><span className="text-faint md:hidden">Earned </span><Money minor={r.earnedMinor} currency="TRY" /></span>
                      <span className="text-right"><span className="text-faint md:hidden">Paid </span><Money minor={r.paidMinor} currency="TRY" /></span>
                      <span className="md:text-right"><span className="text-faint md:hidden">Owed </span><Money minor={r.owedMinor} currency="TRY" /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ))
        )}
        <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
          Earned is a share of each project&apos;s posted income (or profit, if the project is set that way), KDV excluded.
          Company-wide profit shares stay on <Link href="/finance/partners" className="underline-offset-2 hover:underline">Partners</Link>.
        </p>
      </div>
    </>
  );
}
