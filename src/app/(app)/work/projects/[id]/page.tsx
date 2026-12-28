import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ClipboardList,
  ExternalLink,
  Flag,
  GitBranch,
  Globe,
  Lightbulb,
  MonitorSmartphone,
} from "lucide-react";
import { requireSection, canAccess, canWrite } from "@/lib/data/session";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { getIntakeSummaries } from "@/lib/data/intake";
import { hasPack } from "@/lib/intake";
import { PageHeader } from "@/components/shell/page-header";
import { MarkUrgentButton } from "@/components/assistant/mark-urgent-button";
import { markFor } from "@/lib/assistant/urgent";
import { getProjectGoal } from "@/lib/agreed/data";
import { dueLabel, isLate } from "@/lib/agreed/logic";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { LinkButton } from "@/components/ui/link-button";
import { ProgressMeter } from "@/components/portal/progress-meter";
import { EditProjectForm } from "@/components/work/project-form";
import { ProjectActions } from "@/components/work/project-actions";
import { ProjectPageMenu } from "@/components/work/project-page-menu";
import { ProjectSecrets } from "@/components/work/project-secrets";
import { ProjectTestAccounts } from "@/components/work/project-test-accounts";
import { cn, formatRelative, todayInIstanbul } from "@/lib/utils";
import type {
  Project,
  ProjectSecret,
  ProjectTestAccount,
  ProjectTestAccountCategory,
  ProjectTestAccountImage,
} from "@/lib/types";

import { ProjectTasks } from "@/components/work/project-tasks";
export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("work");

  // Credentials are visible to Work members (builders own their projects).
  const canSeeSecrets = canAccess(ctx, "work");

  // All three ride ONE wave. The secrets query looks like it belongs after the
  // project lookup, but it filters on `id` from the URL and its gate is a plain
  // synchronous check on ctx — so it never needed the project row, and awaiting
  // it separately cost a full round-trip on every project page. Firing it up
  // front is free even when the project turns out not to exist: an extra query
  // inside a wave that's already in flight costs ~3ms, while a second wave
  // costs ~305ms.
  const [
    { data: project },
    { data: sourceIdea },
    secretRows,
    testAccountRows,
    testCategoryRows,
    testImageRows,
    ideaCountRes,
    clientCountRes,
    openTasksRes,
    urgentMark,
    agreed,
  ] = await Promise.all([
      // Gate the project itself on the demo/real split: in showcase mode a real
      // project id resolves to nothing (→ notFound below), so no real project —
      // and none of its real secrets — can ever render in a client demo.
      selectOrThrow(
        ctx.supabase
          .from("projects")
          .select("*")
          .eq("id", id)
          .eq("is_demo", ctx.showcase)
          .maybeSingle(),
        "project"
      ),
      selectOrThrow(
        ctx.supabase
          .from("ideas")
          .select("id, title")
          .eq("promoted_project_id", id)
          .eq("is_demo", ctx.showcase)
          .maybeSingle(),
        "source idea"
      ),
      canSeeSecrets
        ? rowsOrThrow(
            ctx.supabase
              .from("project_secrets")
              .select("*")
              .eq("project_id", id)
              .eq("is_demo", ctx.showcase)
              .order("created_at", { ascending: true }),
            "project_secrets"
          )
        : null,
      // Test accounts + their screenshots: same gate, same wave, same reason.
      canSeeSecrets
        ? rowsOrThrow(
            ctx.supabase
              .from("project_test_accounts")
              .select("*")
              .eq("project_id", id)
              .eq("is_demo", ctx.showcase)
              .order("created_at", { ascending: true }),
            "project_test_accounts"
          )
        : null,
      canSeeSecrets
        ? rowsOrThrow(
            ctx.supabase
              .from("project_test_account_categories")
              .select("*")
              .eq("project_id", id)
              .eq("is_demo", ctx.showcase),
            "project_test_account_categories"
          )
        : null,
      canSeeSecrets
        ? rowsOrThrow(
            ctx.supabase
              .from("project_test_account_images")
              .select("*")
              .eq("project_id", id)
              .eq("is_demo", ctx.showcase)
              .order("created_at", { ascending: true }),
            "project_test_account_images"
          )
        : null,
      // Head-only count for the Ideas button — the rows themselves live on
      // /ideas, so this page only needs the number.
      selectOrThrow(
        ctx.supabase
          .from("ideas")
          .select("id", { count: "exact", head: true })
          .eq("project_id", id)
          .eq("is_demo", ctx.showcase),
        "project idea count"
      ),
      // The client's input pack, as a number. Rides the same wave as everything
      // else for the reason spelled out above: an extra query inside a wave
      // already in flight costs ~3ms, a second wave costs a round-trip. Skipped
      // entirely in showcase — a demo project has no client and no pack.
      selectOrThrow(
        ctx.supabase
          .from("client_projects")
          .select("user_id", { count: "exact", head: true })
          .eq("project_id", id),
        "client_projects count"
      ),
      // What's still open on this project's debug board, most urgent first.
      canAccess(ctx, "debug")
        ? selectOrThrow(
            ctx.supabase
              .from("debug_tasks")
              .select("id, title, state, due_on", { count: "exact" })
              .eq("project_id", id)
              .eq("is_demo", ctx.showcase)
              .is("archived_at", null)
              .neq("state", "done")
              .order("due_on", { ascending: true, nullsFirst: false })
              .order("created_at", { ascending: true })
              .limit(4),
            "project open tasks"
          )
        : null,
      // Majed only: "Mark urgent" pushes to his phone when someone else changes the project.
      ctx.isAdmin && !ctx.showcase ? markFor("project", id) : undefined,
      // Whose project it is and what comes next: only for the five in Agreed.
      getProjectGoal(ctx, id),
    ]);
  if (!project) notFound();

  const today = todayInIstanbul();
  const secrets = (secretRows ?? []) as ProjectSecret[];
  const testAccounts = (testAccountRows ?? []) as ProjectTestAccount[];
  const testCategories = (testCategoryRows ?? []) as ProjectTestAccountCategory[];
  const testImages = (testImageRows ?? []) as ProjectTestAccountImage[];
  const ideaCount = ideaCountRes.count ?? 0;
  const clientCount = clientCountRes.count ?? 0;

  // A SECOND wave, against this file's own one-wave rule, and deliberately.
  // Which questions this project asks is `intake_pack` on the row above, and
  // the meter's denominator is a property of the pack — computed against the
  // wrong one, the panel would quietly disagree with the intake page it links
  // to. A number that is right one round-trip later beats a number that is
  // wrong immediately. Skipped in showcase and when nobody can fill it in, so
  // most project pages never pay for it at all.
  const intake =
    ctx.showcase || clientCount === 0
      ? null
      : (
          await getIntakeSummaries(ctx, [
            { id, packKey: (project as Project).intake_pack },
          ])
        ).get(id) ?? null;

  // The same two arms as the projects_delete policy.
  const writable = canWrite(ctx, "work");
  const canDelete = ctx.isAdmin || (writable && project.created_by === ctx.userId);

  const { repo_url: repoUrl, prod_url: prodUrl } = project as Project;
  // Phone rows for the links the edit form only offers as inputs: tappable,
  // opening in a new tab, the host shown as the value.
  const externalLinks = [
    { key: "prod", label: "Production", url: prodUrl, icon: <Globe className="size-4" aria-hidden /> },
    { key: "repo", label: "Repository", url: repoUrl, icon: <GitBranch className="size-4" aria-hidden /> },
  ].filter((link): link is typeof link & { url: string } => Boolean(link.url));

  return (
    <>
      {/* Desktop only: on a phone `back` puts the chevron in the nav bar. */}
      <Link
        href="/work"
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All projects
        <LinkPending />
      </Link>
      <PageHeader
        title={project.name}
        text
        back="/work"
        description={project.client ? `Client: ${project.client}` : "Internal project"}
        // Phone: one ⋯ in the nav bar (ProjectPageMenu, hidden at md) and
        // Ideas as a row below. Desktop: the same buttons as before, in the
        // same slot (they're hidden below md, so the nav bar never shows them).
        actions={
          <>
            <ProjectPageMenu
              projectId={id}
              projectName={project.name}
              prodUrl={prodUrl}
              repoUrl={repoUrl}
              urgentMark={urgentMark}
              canDelete={canDelete}
            />
            <div className="flex flex-wrap items-center gap-2 max-md:hidden">
              {urgentMark !== undefined && <MarkUrgentButton entity="project" entityId={id} markId={urgentMark} />}
              <LinkButton href={`/work/projects/${id}/ideas`} variant="outline">
                <Lightbulb className="size-3.5" aria-hidden />
                Ideas
                {/* The count only appears once there's something to see — a "0"
                    next to every project's button is noise, not information. */}
                {ideaCount > 0 && (
                  <span className="font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs tabular-nums text-faint">
                    {ideaCount}
                  </span>
                )}
              </LinkButton>
            </div>
          </>
        }
      />

      <ListGroup className="mb-6 md:hidden">
        <ListCell
          href={`/work/projects/${id}/ideas`}
          leading={<Lightbulb className="size-4" aria-hidden />}
          title="Ideas"
          trailing={
            ideaCount > 0 ? (
              <span className="font-mono tabular-nums">{ideaCount}</span>
            ) : null
          }
        />
        {externalLinks.map((link) => (
          <a
            key={link.key}
            href={link.url}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            <ListCell
              leading={link.icon}
              title={link.label}
              subtitle={<span className="break-all">{hostOf(link.url)}</span>}
              trailing={<ExternalLink className="size-4 text-faint" aria-hidden />}
              chevron={false}
              className="pressable cursor-pointer transition-colors duration-150 hover:bg-raised active:bg-raised"
            />
          </a>
        ))}
      </ListGroup>

      {sourceIdea && (
        <p className="mb-4 flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-faint">
          <Lightbulb className="size-3.5 shrink-0 text-amber" aria-hidden />
          Born from the idea{" "}
          <Link
            href={`/work/ideas/${sourceIdea.id}`}
            className="pressable min-w-0 break-words text-muted underline-offset-2 hover:text-ink hover:underline touch:underline"
          >
            {sourceIdea.title}
            <LinkPending />
          </Link>
        </p>
      )}

      <div className="grid max-w-3xl gap-6">
        {openTasksRes && (
          <ProjectTasks
            projectId={id}
            tasks={openTasksRes.data ?? []}
            total={openTasksRes.count ?? 0}
            today={today}
            canAdd={canWrite(ctx, "debug")}
          />
        )}
        <Panel>
          <PanelHeader title="Details" />
          <fieldset disabled={!writable} className="min-w-0">
            <EditProjectForm project={project as Project} />
          </fieldset>
        </Panel>
        {agreed && (
          <Panel>
            <PanelHeader
              title="Owner and next goal"
              action={
                <LinkButton href="/agreed/projects" variant="outline">
                  <Flag className="size-3.5" aria-hidden />
                  Open
                </LinkButton>
              }
            />
            <div className="px-4 py-3.5 text-[calc(13px*var(--text-scale,1))] text-muted">
              <p>{agreed.owner ? `Owned by ${agreed.owner}` : "Nobody owns this project yet."}</p>
              <p className="mt-1 break-words">
                {agreed.goal ? (
                  <>
                    <span className="text-ink">{agreed.goal.title}</span>
                    {" · "}
                    <span className={cn(isLate(agreed.goal, today) && "text-danger")}>
                      {dueLabel(agreed.goal.due_on, today)}
                    </span>
                  </>
                ) : (
                  "No next goal."
                )}
              </p>
            </div>
          </Panel>
        )}
        {/* ---- The client's own answers about their business (0072). Sits with
            Details rather than behind a tab: "what did they tell us" is a
            question asked constantly during a build, and a panel that shows how
            much of it is still missing answers it without a click. */}
        {/* Hidden when the project has no pack at all (`intake_pack = 'none'`):
            there is nothing to fill in, so no meter and no "Open". The pack is
            chosen in Details above, which is where to bring it back. */}
        {!ctx.showcase && hasPack((project as Project).intake_pack) && (
          <Panel>
            <PanelHeader
              title="Client input pack"
              action={
                <LinkButton href={`/work/projects/${id}/intake`} variant="outline">
                  <ClipboardList className="size-3.5" aria-hidden />
                  Open
                </LinkButton>
              }
            />
            <div className="px-4 py-3.5">
              {clientCount === 0 ? (
                <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
                  No client account can see this project yet. Create one in Admin
                  and share the project with it. They fill the pack in
                  themselves, and it lands here as they type.
                </p>
              ) : (
                <>
                  <ProgressMeter
                    pct={intake?.progress.pct ?? 0}
                    done={intake?.progress.done ?? 0}
                    total={intake?.progress.total ?? 0}
                    label="Client input pack completion"
                  />
                  <p className="mt-2.5 text-[calc(13px*var(--text-scale,1))] text-muted">
                    {intake?.submittedAt ? (
                      <>
                        <span className="text-primary-dim">
                          Sent {formatRelative(intake.submittedAt)}
                        </span>{" "}
                        · shared with {clientCount}{" "}
                        {clientCount === 1 ? "client account" : "client accounts"}
                      </>
                    ) : (
                      <>
                        Still being filled in · shared with {clientCount}{" "}
                        {clientCount === 1 ? "client account" : "client accounts"}
                      </>
                    )}
                  </p>
                </>
              )}
            </div>
          </Panel>
        )}
        {/* ---- The mirror of the pack: what WE tell THEM. Next to the input
            panel because the two together are the whole client relationship —
            what they owe us, and what we owe them — and keeping them apart is
            how a project ends up with a filled-in pack and a portal that has
            said nothing since the kickoff call. */}
        {!ctx.showcase && (
          <Panel>
            <PanelHeader
              title="Client view"
              action={
                <LinkButton href={`/work/projects/${id}/client`} variant="outline">
                  <MonitorSmartphone className="size-3.5" aria-hidden />
                  Open
                </LinkButton>
              }
            />
            <div className="px-4 py-3.5">
              <p className="text-[calc(13px*var(--text-scale,1))] text-muted">
                The plan and the invoices this project&apos;s client sees in
                their portal. Milestones stay hidden until you publish them and
                invoices stay hidden while they are drafts, so nothing reaches
                them by accident.
              </p>
            </div>
          </Panel>
        )}
        {canSeeSecrets && (
          <ProjectSecrets projectId={project.id} secrets={secrets} />
        )}
        {canSeeSecrets && (
          <ProjectTestAccounts
            projectId={project.id}
            accounts={testAccounts}
            categorySettings={testCategories}
            images={testImages}
          />
        )}
        {canDelete && (
          <ProjectActions projectId={project.id} projectName={project.name} />
        )}
      </div>
    </>
  );
}

/** "github.com/kagu/app" from "https://github.com/kagu/app/", for a row's value. */
function hostOf(url: string) {
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/\/$/, "");
  } catch {
    return url;
  }
}
