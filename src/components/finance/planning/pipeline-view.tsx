"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { useAction } from "@/lib/use-action";
import { usePendingPush } from "@/components/shell/route-progress";
import { cn } from "@/lib/utils";
import { Money } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import { moveDealStageAction } from "@/lib/fin/actions/deals";
import { DEAL_STAGES, type DealStage, type FinDeal } from "@/lib/fin/types";
import type { ForecastMonth } from "@/lib/fin/forecast";
import { ForecastPanel } from "@/components/finance/planning/forecast-panel";

const STAGE_LABEL: Record<DealStage, string> = {
  lead: "Lead",
  proposal: "Proposal",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
};
const STAGE_HINT: Record<DealStage, string> = {
  lead: "First contact",
  proposal: "Quote sent",
  negotiation: "Terms in discussion",
  won: "Becomes a project",
  lost: "Didn't happen",
};
const OPEN: DealStage[] = ["lead", "proposal", "negotiation"];

/** Probability-weighted TRY value, integer maths only. */
function weighted(tryMinor: number, probability: number): number {
  return Math.round((tryMinor * probability) / 100);
}

type Props = {
  deals: FinDeal[];
  clientNames: Record<string, string>;
  /** TRY value of each deal at today's rate; null = no rate cached for its currency. */
  dealTry: Record<string, number | null>;
  forecast: ForecastMonth[];
  startingCashMinor: number;
};

export function PipelineView({ deals, clientNames, dealTry, forecast, startingCashMinor }: Props) {
  // Optimistic stage moves, keyed by deal id. Dropped whenever fresh server
  // data arrives (set during render, not in an effect, so there is no frame of
  // the stale overlay).
  const [overrides, setOverrides] = useState<Record<string, DealStage>>({});
  const [seen, setSeen] = useState(deals);
  if (seen !== deals) {
    setSeen(deals);
    setOverrides({});
  }
  const [confirming, setConfirming] = useState<{ deal: FinDeal; stage: DealStage } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<DealStage | null>(null);
  const { run, pending } = useAction();

  const stageOf = (d: FinDeal): DealStage => overrides[d.id] ?? d.stage;

  function commitMove(deal: FinDeal, stage: DealStage) {
    const previous = overrides[deal.id];
    run(() => moveDealStageAction(deal.id, stage), {
      optimistic: () => setOverrides((o) => ({ ...o, [deal.id]: stage })),
      rollback: () =>
        setOverrides((o) => {
          const next = { ...o };
          if (previous) next[deal.id] = previous;
          else delete next[deal.id];
          return next;
        }),
    });
  }

  function requestMove(deal: FinDeal, stage: DealStage) {
    if (stageOf(deal) === stage) return;
    // Won creates a project and milestones; lost closes the deal. Both are
    // worth a deliberate second step. Other moves are reversible and instant.
    if (stage === "won" || stage === "lost") setConfirming({ deal, stage });
    else commitMove(deal, stage);
  }

  const byStage = new Map<DealStage, FinDeal[]>(DEAL_STAGES.map((s) => [s, []]));
  for (const d of deals) byStage.get(stageOf(d))!.push(d);
  for (const list of byStage.values()) {
    list.sort(
      (a, b) =>
        (a.expected_close_date ?? "9999").localeCompare(b.expected_close_date ?? "9999") ||
        a.title.localeCompare(b.title)
    );
  }

  const sum = (list: FinDeal[], pick: (d: FinDeal, t: number) => number) =>
    list.reduce((acc, d) => acc + pick(d, dealTry[d.id] ?? 0), 0);
  const openDeals = OPEN.flatMap((s) => byStage.get(s) ?? []);
  const openTotal = sum(openDeals, (_, t) => t);
  const openWeighted = sum(openDeals, (d, t) => weighted(t, d.probability));
  const wonTotal = sum(byStage.get("won") ?? [], (_, t) => t);
  const unpriced = deals.filter((d) => d.amount_minor != null && dealTry[d.id] === null).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Open pipeline" hint={`${openDeals.length} deals`} minor={openTotal} />
        <Stat label="Weighted by probability" hint="What it is worth, on average" minor={openWeighted} />
        <Stat label="Won" hint={`${byStage.get("won")?.length ?? 0} deals`} minor={wonTotal} />
      </div>
      {unpriced > 0 && (
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
          {unpriced} deal{unpriced === 1 ? "" : "s"} in a foreign currency have no cached exchange
          rate yet, so they count as zero in the totals above.
        </p>
      )}

      {deals.length === 0 ? (
        <Panel>
          <EmptyState
            icon={CalendarDays}
            title="No deals yet"
            hint="Add a deal to see it on the board and in the cash forecast."
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {DEAL_STAGES.map((stage) => {
            const list = byStage.get(stage) ?? [];
            const total = sum(list, (_, t) => t);
            const isOpen = OPEN.includes(stage);
            return (
              <section
                key={stage}
                aria-label={STAGE_LABEL[stage]}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  setOverStage(stage);
                }}
                onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  const deal = deals.find((d) => d.id === dragId);
                  setDragId(null);
                  setOverStage(null);
                  if (deal) requestMove(deal, stage);
                }}
                className={cn(
                  "flex min-h-40 min-w-0 flex-col rounded-lg border bg-surface transition-colors duration-150",
                  overStage === stage ? "border-line-strong bg-raised/40" : "border-line"
                )}
              >
                <header className="border-b border-line px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{STAGE_LABEL[stage]}</h3>
                    <span className="tabular-nums text-xs text-faint">{list.length}</span>
                  </div>
                  <p className="text-xs text-faint">{STAGE_HINT[stage]}</p>
                  <p className="mt-1.5 text-xs text-muted">
                    <Money minor={total} currency="TRY" className="text-ink" />
                    {isOpen && list.length > 0 && (
                      <span className="text-faint">
                        {" · "}
                        <Money
                          minor={sum(list, (d, t) => weighted(t, d.probability))}
                          currency="TRY"
                        />{" "}
                        weighted
                      </span>
                    )}
                  </p>
                </header>
                <ul className="flex flex-1 flex-col gap-2 p-2">
                  {list.map((deal) => (
                    <DealCard
                      key={deal.id}
                      deal={deal}
                      stage={stage}
                      client={deal.counterparty_id ? clientNames[deal.counterparty_id] : undefined}
                      tryMinor={dealTry[deal.id] ?? null}
                      dragging={dragId === deal.id}
                      onDragStart={() => setDragId(deal.id)}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverStage(null);
                      }}
                      onMove={(s) => requestMove(deal, s)}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <ForecastPanel forecast={forecast} startingCashMinor={startingCashMinor} />

      <ConfirmSheet
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={
          confirming?.stage === "won"
            ? `Mark “${confirming.deal.title}” as won?`
            : `Mark “${confirming?.deal.title ?? ""}” as lost?`
        }
        message={
          confirming?.stage === "won"
            ? "This creates a project, with a milestone for each payment in its schedule."
            : "It leaves the pipeline and the forecast. You can move it back later."
        }
        confirmLabel={confirming?.stage === "won" ? "Mark won" : "Mark lost"}
        destructive={confirming?.stage === "lost"}
        onConfirm={() => {
          if (confirming) commitMove(confirming.deal, confirming.stage);
        }}
      />
      {/* aria-live so a screen reader hears a move land or roll back */}
      <p className="sr-only" aria-live="polite">
        {pending ? "Moving deal" : ""}
      </p>
    </div>
  );
}

function Stat({ label, hint, minor }: { label: string; hint: string; minor: number }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">
        <Money minor={minor} currency="TRY" />
      </p>
      <p className="mt-0.5 text-xs text-faint">{hint}</p>
    </div>
  );
}

function DealCard({
  deal,
  stage,
  client,
  tryMinor,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  deal: FinDeal;
  stage: DealStage;
  client: string | undefined;
  tryMinor: number | null;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stage: DealStage) => void;
}) {
  const push = usePendingPush();
  const foreign = deal.currency && deal.currency !== "TRY";
  const actions: SheetAction[] = [
    ...DEAL_STAGES.filter((s) => s !== stage).map((s) => ({
      label: `Move to ${STAGE_LABEL[s]}`,
      destructive: s === "lost",
      onSelect: () => onMove(s),
    })),
    { label: "Edit deal", onSelect: () => push(`/finance/pipeline/${deal.id}`) },
  ];
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "rounded-md border border-line bg-raised/50 px-3 py-2.5 transition-opacity duration-150",
        dragging && "opacity-40"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/finance/pipeline/${deal.id}`}
          className="chrome min-w-0 flex-1 text-sm font-medium text-ink hover:underline"
        >
          <span className="line-clamp-2 break-words">{deal.title}</span>
        </Link>
        <MoreButton label={`Actions for ${deal.title}`} title={deal.title} actions={actions} />
      </div>
      {client && <p className="mt-0.5 truncate text-xs text-muted">{client}</p>}
      <div className="mt-2 text-sm text-ink">
        {deal.amount_minor == null ? (
          <span className="text-faint">No amount</span>
        ) : (
          <Money minor={deal.amount_minor} currency={deal.currency ?? "TRY"} />
        )}
        {foreign && deal.amount_minor != null && (
          <p className="text-xs text-faint">
            {tryMinor === null ? "No rate yet" : <>≈ <Money minor={tryMinor} currency="TRY" /></>}
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {OPEN.includes(stage) && <Badge tone="faint">{deal.probability}%</Badge>}
        {deal.expected_close_date && (
          <span className="tabular-nums text-xs text-faint">
            {formatDateTR(deal.expected_close_date)}
          </span>
        )}
        {stage === "won" && deal.fin_project_id && (
          <Link
            href={`/finance/projects/${deal.fin_project_id}`}
            className="chrome inline-flex items-center gap-0.5 text-xs text-info hover:underline"
          >
            Project <ArrowUpRight className="size-3" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}

