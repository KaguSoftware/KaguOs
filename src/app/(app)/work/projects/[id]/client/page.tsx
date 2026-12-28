import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft, UserRound } from "lucide-react";
import { canWrite, requireSection } from "@/lib/data/session";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import {
  clientVisibleMilestones,
  getPaymentInstallments,
  getPaymentPlans,
  getProjectInvoices,
  getProjectLinks,
  getProjectMilestones,
  invoiceTotals,
  milestoneProgress,
  planSummaries,
} from "@/lib/data/portal";
import { PageHeader } from "@/components/shell/page-header";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { Money, Stat } from "@/components/portal/bits";
import {
  InvoicesPanel,
  LinksPanel,
  MilestonesPanel,
} from "@/components/work/client-portal-editor";
import { PaymentPlansPanel } from "@/components/work/payment-plan-editor";
import { SendClientEmail } from "@/components/work/send-client-email";
import { todayInIstanbul } from "@/lib/utils";

export const metadata: Metadata = { title: "Client view" };

/**
 * The other side of the client portal: what this project's client is being
 * told — and, since 0082, what they can go and see for themselves. The one
 * place to change either.
 *
 * ── Why it is a page and not a panel on the project ────────────────────────
 *
 * Because everything on it is addressed to somebody outside the company, and
 * that deserves its own frame. A milestone written next to the repo url gets
 * written in the register you use with colleagues; a page whose heading says
 * "this is what the client reads" gets written in the register you use with a
 * customer. The distance is the point.
 *
 * ── Access ─────────────────────────────────────────────────────────────────
 *
 * Reading needs Work membership (this route lives inside it). WRITING needs
 * edit rights on Work OR on Management, which is the same pair of arms the RLS
 * policy carries (0074 §3) — the finance person who chases payments is not
 * necessarily on the Work team. A member with neither sees the page read-only,
 * so nothing is hidden from them but the controls that couldn't work.
 */
export default async function ProjectClientViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("work");

  const [
    { data: project },
    holders,
    milestones,
    invoices,
    links,
    plans,
    payments,
  ] = await Promise.all([
    selectOrThrow(
      ctx.supabase
        .from("projects")
        .select("id, name, client")
        .eq("id", id)
        .eq("is_demo", ctx.showcase)
        .maybeSingle(),
      "project"
    ),
    // ⚠️ The relationship is NAMED, not inferred. `client_projects` has two
    // foreign keys into `profiles` — `user_id` and `created_by` — so a bare
    // embed is ambiguous and PostgREST refuses the whole request with PGRST201
    // at runtime only. Same shape as the intake page's query, for the same
    // reason.
    rowsOrThrow(
      ctx.supabase
        .from("client_projects")
        .select(
          "user_id, profiles!client_projects_user_id_fkey!inner(full_name, email, kind)"
        )
        .eq("project_id", id)
        .eq("profiles.kind", "client"),
      "client_projects"
    ),
    getProjectMilestones(ctx, [id]),
    getProjectInvoices(ctx, [id]),
    getProjectLinks(ctx, [id]),
    getPaymentPlans(ctx, [id]),
    getPaymentInstallments(ctx, [id]),
  ]);
  if (!project) notFound();

  const today = todayInIstanbul();
  const build = milestoneProgress(clientVisibleMilestones(milestones));
  const totals = invoiceTotals(invoices, today);

  // Scored here rather than in the panel: `planSummary` is the same function
  // the client's own finance page runs, and a second copy of the arithmetic in
  // a client component is how the two screens end up quoting different numbers
  // at the same person.
  const paymentsByPlan = new Map<string, typeof payments>();
  for (const plan of plans) paymentsByPlan.set(plan.id, []);
  for (const payment of payments) paymentsByPlan.get(payment.plan_id)?.push(payment);
  const summaries = planSummaries(plans, paymentsByPlan, today);
  const canEdit = canWrite(ctx, "work") || canWrite(ctx, "management");

  const people = holders.map((row) => {
    const profile = row.profiles as unknown as {
      full_name: string | null;
      email: string;
    };
    return profile.full_name || profile.email;
  });

  return (
    <>
      <LiveRefresh
        tables={[
          "project_milestones",
          "project_invoices",
          "project_links",
          "project_payment_plans",
          "project_payment_installments",
        ]}
      />

      {/* Desktop only: on a phone `back` puts the chevron in the nav bar. */}
      <Link
        href={`/work/projects/${id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        {project.name}
        <LinkPending />
      </Link>

      <PageHeader
        title="Client view"
        back={`/work/projects/${id}`}
        description="What this project's client sees in their portal: the plan, the things they can go and open, and the statement. Everything here is written for them, not for us."
      />

      <p className="mb-6 flex items-start gap-1.5 text-[calc(13px*var(--text-scale,1))] text-faint">
        <UserRound className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {/* One flex child, so the sentence and its link wrap as text. */}
        <span className="min-w-0">
        {people.length === 0 ? (
          <>
            Nobody has a login for this yet. Create a client account in{" "}
            <Link
              href="/admin"
              className="text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Admin
              <LinkPending />
            </Link>{" "}
            and share this project with it. Until then everything below is
            written for an audience of nobody.
          </>
        ) : (
          <span className="min-w-0 break-words">Seen by {people.join(", ")}</span>
        )}
        </span>
      </p>

      {/* The two numbers the client is looking at, so a producer can see what
          the portal is currently telling them without opening it. */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Build progress"
          note={
            build.total === 0
              ? "No published phases"
              : build.weighted && build.allocated < 100
                ? `${100 - build.allocated}% of the plan is unweighted`
                : build.next
                  ? `Next: ${build.next.title}`
                  : "Everything published is done"
          }
          tone={
            build.weighted && build.allocated < 100 && build.total > 0
              ? "amber"
              : undefined
          }
        >
          <span className="font-mono text-[calc(22px*var(--text-scale,1))] font-medium tabular-nums text-ink">
            {build.pct}%
          </span>
        </Stat>
        <Stat
          label="Outstanding"
          note={totals.overdueCount > 0 ? `${totals.overdueCount} past due` : undefined}
          tone={totals.overdueCount > 0 ? "danger" : undefined}
        >
          <Money bucket={totals.outstanding} size="lg" />
        </Stat>
        <Stat label="Paid to date">
          <Money bucket={totals.paid} size="lg" tone="muted" />
        </Stat>
      </div>

      {!canEdit && (
        <p className="mb-6 rounded-md border border-line bg-surface px-4 py-3 text-[calc(13px*var(--text-scale,1))] text-muted">
          You have view-only access here. Publishing to a client needs edit
          rights on Work or Management.
        </p>
      )}

      <div className="grid gap-6">
        <MilestonesPanel projectId={id} milestones={milestones} canEdit={canEdit} />
        {/* Under the plan, because a link is almost always a link TO one of the
            phases above it and the dropdown that files it there reads the same
            list. Above the money for the same reason the plan is: this half of
            the page is what we are building, the other half is what it costs. */}
        <LinksPanel
          projectId={id}
          links={links}
          milestones={milestones}
          canEdit={canEdit}
        />
        <PaymentPlansPanel
          projectId={id}
          summaries={summaries}
          today={today}
          canEdit={canEdit}
        />
        <InvoicesPanel projectId={id} invoices={invoices} canEdit={canEdit} />

        {/* Last, because the order on this page is the order of the job:
            publish the change, then tell them about it. A send box above the
            editors would invite announcing a plan you were still rearranging —
            and the email quotes the same `milestoneProgress` the Stat above
            does, so whatever it sends is whatever is published at that moment. */}
        {canEdit && (
          <SendClientEmail projectId={id} defaultKind="progress" people={people} />
        )}
      </div>
    </>
  );
}
