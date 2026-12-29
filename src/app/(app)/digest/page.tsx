import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Newspaper } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { isTeamMember } from "@/lib/agreed/access";
import { canAccess, getSessionContext, homeFor } from "@/lib/data/session";
import { getDigestRows } from "@/lib/digest/data";
import { digestFor, lastWeek, shortDay } from "@/lib/digest/logic";
import { isFinanceMember } from "@/lib/fin/access";
import { todayInIstanbul } from "@/lib/utils";

export const metadata: Metadata = { title: "Weekly digest" };

export default async function DigestPage() {
  const ctx = await getSessionContext();
  // It is all real company data, so there is nothing to show in a client demo.
  if (ctx.showcase || ctx.kind === "client") redirect(homeFor(ctx));
  const [team, finance] = await Promise.all([isTeamMember(ctx), isFinanceMember(ctx)]);
  const access = { debug: canAccess(ctx, "debug"), work: canAccess(ctx, "work"), team, finance };
  const today = todayInIstanbul();
  const week = lastWeek(today);
  const digest = digestFor(await getDigestRows(ctx.supabase, access, week, today), { id: ctx.userId, access }, today);

  return (
    <>
      <PageHeader
        title="Last week"
        description={`${shortDay(week.from)} to ${shortDay(week.to)}. Only you see this version: it covers what you can open.`}
      />
      {digest.sections.length === 0 ? (
        <Panel>
          <EmptyState icon={Newspaper} title="A quiet week" hint="Nothing was finished, and nothing you can see is late." />
        </Panel>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {digest.sections.map((s) => (
            <Panel key={s.key}>
              <PanelHeader
                title={s.title}
                action={
                  <Link
                    href={s.href}
                    className="inline-flex items-center text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink touch:min-h-11"
                  >
                    Open
                  </Link>
                }
              />
              <ul>
                {s.lines.map((l, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-4 border-b border-line px-4 py-2.5 last:border-b-0">
                    <span className="min-w-0 break-words text-sm text-ink">{l.text}</span>
                    {l.note && (
                      <span className="shrink-0 text-right text-[calc(13px*var(--text-scale,1))] text-muted tabular-nums">{l.note}</span>
                    )}
                  </li>
                ))}
                {s.more > 0 && <li className="px-4 py-2.5 text-[calc(13px*var(--text-scale,1))] text-muted">and {s.more} more</li>}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
