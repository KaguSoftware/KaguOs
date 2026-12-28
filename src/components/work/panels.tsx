"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { ShareButton } from "@/components/ui/share-button";
import {
  ExternalLink,
  FolderKanban,
  GitBranch,
  Lightbulb,
  MessageSquare,
  MonitorSmartphone,
  Plus,
  Share2,
  CircleDot,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCell } from "@/components/ui/list-cell";
import { MoreButton, type SheetAction } from "@/components/ui/sheet";
import { LinkButton } from "@/components/ui/link-button";
import { PromoteProgress, VoteControl } from "@/components/work/idea-bits";
import {
  ProjectStatusPicker,
  ProjectStatusSheet,
  useProjectStatus,
} from "@/components/work/project-status-picker";
import { FilterBar, useWorkFilters } from "@/components/work/work-filters";
import { canShare, haptic, shareLink } from "@/lib/native-bridge";
import { cn, formatDate, todayInIstanbul } from "@/lib/utils";
import { optionLabel, PROJECT_TYPE_OPTIONS, SECTOR_OPTIONS } from "@/lib/options";
import type { IdeaStatus, MembersMap, Project, ProjectStatus } from "@/lib/types";

const PROJECT_TONE: Record<ProjectStatus, BadgeTone> = {
  planning: "info",
  active: "green",
  paused: "amber",
  done: "faint",
};

const IDEA_TONE: Record<IdeaStatus, BadgeTone> = {
  open: "neutral",
  promoted: "green",
  archived: "faint",
  rejected: "danger",
};

const PROJECT_STATUSES: ProjectStatus[] = ["planning", "active", "paused", "done"];
const IDEA_STATUSES: IdeaStatus[] = ["open", "promoted", "archived", "rejected"];

export type IdeaRow = {
  id: string;
  title: string;
  status: IdeaStatus;
  sector: string | null;
  type: string | null;
  required_count: number | null;
  created_by: string | null;
  created_at: string;
  idea_votes: { user_id: string; value: number }[];
  idea_comments: { count: number }[];
};

/** Count how many rows carry each status, for the chip badges. */
function statusCounts<T extends { status: string }>(rows: T[]) {
  const map: Record<string, number> = {};
  for (const r of rows) map[r.status] = (map[r.status] ?? 0) + 1;
  return map;
}

/**
 * A project's deadline cell. Overdue (past + not done) reads danger; an active
 * project's live deadline is emphasized over a merely-planned one — a slipping
 * in-progress project is what the team most needs to see.
 */
function ProjectDeadline({
  dueOn,
  status,
}: {
  dueOn: string | null;
  status: ProjectStatus;
}) {
  if (!dueOn) return <span className="text-faint">—</span>;
  const today = todayInIstanbul();
  const done = status === "done";
  const overdue = !done && dueOn < today;
  const emphasize = status === "active" && !overdue;
  return (
    <span
      className={cn(
        "font-mono text-xs",
        overdue
          ? "text-danger"
          : emphasize
            ? "text-ink"
            : "text-faint"
      )}
      title={overdue ? "Overdue" : undefined}
    >
      {formatDate(dueOn)}
    </span>
  );
}

/** Default order of the project list. */
const ACTIVE_FIRST: readonly ProjectStatus[] = ["active", "planning", "paused", "done"];

/**
 * The phone row's second line: client, deadline, last update. Missing parts
 * are left out rather than dashed. "Overdue" is written out here because the
 * desktop cell only says it in a hover tooltip.
 */
function ProjectMeta({ project, openTasks }: { project: Project; openTasks: number }) {
  const today = todayInIstanbul();
  const overdue =
    !!project.due_on && project.status !== "done" && project.due_on < today;
  const parts: React.ReactNode[] = [];
  if (openTasks > 0) {
    parts.push(
      <span key="t" className="text-amber">
        {openTasks} open task{openTasks === 1 ? "" : "s"}
      </span>
    );
  }
  if (project.client) parts.push(<span key="c">{project.client}</span>);
  if (project.due_on) {
    parts.push(
      <span key="d" className={cn("font-mono text-xs", overdue && "text-danger")}>
        {overdue ? "Overdue " : "Due "}
        {formatDate(project.due_on)}
      </span>
    );
  }
  parts.push(
    <span key="u" className="font-mono text-xs text-faint">
      Updated {formatDate(project.updated_at)}
    </span>
  );
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {parts.map((part, i) => (
        <span key={i} className="inline-flex min-w-0 items-center gap-2">
          {i > 0 && <span aria-hidden className="text-faint">·</span>}
          {part}
        </span>
      ))}
    </span>
  );
}

/**
 * A project below md: a two-line cell (name + status, then client / deadline /
 * updated) that opens the project, and a ⋯ beside it with what the desktop
 * row offers in place: open production, open the repository, share, and the
 * status picker. The project page shows the URLs as links but edits status
 * only through its form, so the one-tap status change lives here.
 */
function ProjectCell({
  project,
  openTasks,
  shareable,
}: {
  project: Project;
  openTasks: number;
  /** The device has a share sheet (decided after mount; see ShareButton). */
  shareable: boolean;
}) {
  const { shown, pending, select } = useProjectStatus(project.id, project.status);
  const [statusOpen, setStatusOpen] = useState(false);
  const { prod_url: prodUrl, repo_url: repoUrl } = project;

  const actions: SheetAction[] = [];
  if (prodUrl) {
    actions.push({
      label: "Open production",
      icon: <ExternalLink />,
      onSelect: () => window.open(prodUrl, "_blank", "noopener,noreferrer"),
    });
  }
  if (repoUrl) {
    actions.push({
      label: "Open repository",
      icon: <GitBranch />,
      onSelect: () => window.open(repoUrl, "_blank", "noopener,noreferrer"),
    });
  }
  // The desktop row's ShareButton shares the production URL; same here.
  if (prodUrl && shareable) {
    actions.push({
      label: "Share",
      icon: <Share2 />,
      onSelect: async () => {
        if (await shareLink({ url: prodUrl, title: project.name })) haptic("light");
      },
    });
  }
  actions.push({
    label: "Status…",
    icon: <CircleDot />,
    disabled: pending,
    onSelect: () => setStatusOpen(true),
  });

  return (
    <li className="flex items-center pe-2">
      <ListCell
        href={`/work/projects/${project.id}`}
        className="min-w-0 flex-1 py-3"
        title={
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 font-medium">{project.name}</span>
            <Badge tone={PROJECT_TONE[shown]} className="mt-px shrink-0">
              {shown}
            </Badge>
          </span>
        }
        subtitle={<ProjectMeta project={project} openTasks={openTasks} />}
      />
      <MoreButton label={`Actions for ${project.name}`} title={project.name} actions={actions} />
      <ProjectStatusSheet
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        statuses={PROJECT_STATUSES}
        shown={shown}
        onSelect={select}
      />
    </li>
  );
}

// ========================================================================
// Projects
// ========================================================================

export function ProjectsPanel({
  projects,
  openTasks = {},
  currentUserId,
  showClientView = false,
}: {
  projects: Project[];
  /** Open debug tasks by project id. */
  openTasks?: Record<string, number>;
  currentUserId: string;
  /**
   * Whether the row links out to the client portal view. Off in showcase mode,
   * where a demo project has no client account behind it — the same gate the
   * project page puts on its "Client view" panel.
   */
  showClientView?: boolean;
}) {
  const filters = useWorkFilters("p", "active");
  const { state } = filters;
  const counts = useMemo(() => statusCounts(projects), [projects]);
  // Share support is a client fact; decided once for every phone cell.
  const [shareable, setShareable] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only capability check
  useEffect(() => setShareable(canShare()), []);

  const filtered = useMemo(() => {
    const q = state.q.trim().toLowerCase();
    const rows = projects.filter((p) => {
      if (state.status && p.status !== state.status) return false;
      if (state.sector && p.sector !== state.sector) return false;
      if (state.type && p.type !== state.type) return false;
      if (state.owner === "me" && p.created_by !== currentUserId) return false;
      if (q) {
        const hay = `${p.name} ${p.client ?? ""} ${p.notes ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...rows];
    switch (state.sort) {
      case "created":
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
        break;
      case "name":
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "status":
        sorted.sort(
          (a, b) =>
            PROJECT_STATUSES.indexOf(a.status) - PROJECT_STATUSES.indexOf(b.status)
        );
        break;
      case "updated":
        sorted.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        break;
      default: // "active": what's being worked on leads, finished sinks
        sorted.sort(
          (a, b) =>
            ACTIVE_FIRST.indexOf(a.status) - ACTIVE_FIRST.indexOf(b.status) ||
            b.updated_at.localeCompare(a.updated_at)
        );
    }
    return sorted;
  }, [projects, state, currentUserId]);

  return (
    <div className="space-y-1">
      {projects.length > 0 && (
        <FilterBar
          filters={filters}
          statusOptions={[
            { value: "", label: "All", count: projects.length },
            ...PROJECT_STATUSES.map((s) => ({
              value: s,
              label: s,
              count: counts[s] ?? 0,
            })),
          ]}
          sectorOptions={SECTOR_OPTIONS}
          typeOptions={PROJECT_TYPE_OPTIONS}
          sortOptions={[
            { value: "active", label: "Active first" },
            { value: "updated", label: "Recently updated" },
            { value: "created", label: "Newest" },
            { value: "name", label: "Name A–Z" },
            { value: "status", label: "Status" },
          ]}
          showOwner
          searchPlaceholder="Search projects…"
          resultCount={filtered.length}
          totalCount={projects.length}
        />
      )}

      <div className="rounded-lg border border-line bg-surface">
        {projects.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No projects yet"
            hint="Create the first one, or promote an idea from the Ideas tab."
            action={
              <LinkButton href="/work/projects/new">
                <Plus className="size-3.5" aria-hidden />
                New project
              </LinkButton>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No projects match"
            hint="Try a different status, sector, or search term."
          />
        ) : (
          <>
          {/* Phone: two-line cells that tap through to the project, each
              with a ⋯ for the desktop row's links, share and status (see
              ProjectCell). */}
          <ul className="divide-y divide-line md:hidden">
            {filtered.map((project) => (
              <ProjectCell
                key={project.id}
                project={project}
                openTasks={openTasks[project.id] ?? 0}
                shareable={shareable}
              />
            ))}
          </ul>
          <div className="overflow-x-auto max-md:hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="px-4 py-2.5 text-xs font-medium text-faint">Project</th>
                  <th className="px-4 py-2.5 text-xs font-medium text-faint">Client</th>
                  <th className="px-4 py-2.5 text-xs font-medium text-faint">Status</th>
                  <th className="px-4 py-2.5 text-xs font-medium text-faint">Deadline</th>
                  <th className="px-4 py-2.5 text-xs font-medium text-faint">Links</th>
                  <th className="px-4 py-2.5 text-right text-xs font-medium text-faint">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((project) => (
                  <tr
                    key={project.id}
                    className="transition-colors duration-150 hover:bg-raised/60"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/work/projects/${project.id}`}
                        className="font-medium text-ink hover:text-primary-dim"
                      >
                        {project.name}
                        <LinkPending />
                      </Link>
                      {openTasks[project.id] > 0 && (
                        <Link
                          href={`/debug?b=${project.id}`}
                          className="mt-0.5 block w-fit text-xs text-amber hover:underline"
                        >
                          {openTasks[project.id]} open task{openTasks[project.id] === 1 ? "" : "s"}
                          <LinkPending />
                        </Link>
                      )}
                      {(project.sector || project.type) && (
                        <p className="mt-0.5 text-xs text-faint">
                          {[
                            optionLabel(SECTOR_OPTIONS, project.sector),
                            optionLabel(PROJECT_TYPE_OPTIONS, project.type),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted">{project.client || "—"}</td>
                    <td className="px-4 py-3">
                      <ProjectStatusPicker
                        projectId={project.id}
                        status={project.status}
                        statuses={PROJECT_STATUSES}
                        tones={PROJECT_TONE}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <ProjectDeadline
                        dueOn={project.due_on}
                        status={project.status}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex gap-2">
                        {/* First in the row because it's the only link that is
                            always there, and the one the team reaches for
                            mid-call — "what does the client see right now?" */}
                        {showClientView && (
                          <Link
                            href={`/work/projects/${project.id}/client`}
                            title="Client view"
                            className="pressable text-faint hover:text-ink touch:relative touch:after:absolute touch:after:-inset-3 touch:after:content-['']"
                          >
                            <MonitorSmartphone className="size-4" aria-hidden />
                            <span className="sr-only">Client view</span>
                            <LinkPending />
                          </Link>
                        )}
                        {project.repo_url && (
                          <a
                            href={project.repo_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Repository"
                            className="pressable text-faint hover:text-ink touch:relative touch:after:absolute touch:after:-inset-3 touch:after:content-['']"
                          >
                            <GitBranch className="size-4" aria-hidden />
                            <span className="sr-only">Repository</span>
                          </a>
                        )}
                        {project.prod_url && (
                          <a
                            href={project.prod_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Production"
                            className="pressable text-faint hover:text-ink touch:relative touch:after:absolute touch:after:-inset-3 touch:after:content-['']"
                          >
                            <ExternalLink className="size-4" aria-hidden />
                            <span className="sr-only">Production</span>
                          </a>
                        )}
                        {project.prod_url && (
                          <ShareButton url={project.prod_url} title={project.name} />
                        )}
                        {!showClientView && !project.repo_url && !project.prod_url && (
                          <span className="text-faint">—</span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-faint">
                      {formatDate(project.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}

// ========================================================================
// Ideas
// ========================================================================

/** Net upvotes − downvotes for an idea row. */
function netScore(idea: IdeaRow) {
  return idea.idea_votes.reduce((sum, v) => sum + v.value, 0);
}

export function IdeasPanel({
  ideas,
  members,
  currentUserId,
}: {
  ideas: IdeaRow[];
  members: MembersMap;
  currentUserId: string;
}) {
  const filters = useWorkFilters("i", "votes");
  const { state } = filters;
  const counts = useMemo(() => statusCounts(ideas), [ideas]);

  const filtered = useMemo(() => {
    const q = state.q.trim().toLowerCase();
    const rows = ideas.filter((i) => {
      if (state.status && i.status !== state.status) return false;
      if (state.sector && i.sector !== state.sector) return false;
      if (state.type && i.type !== state.type) return false;
      if (state.owner === "me" && i.created_by !== currentUserId) return false;
      if (q && !i.title.toLowerCase().includes(q)) return false;
      return true;
    });

    const sorted = [...rows];
    const openFirst = (a: IdeaRow, b: IdeaRow) =>
      Number(a.status !== "open") - Number(b.status !== "open");
    switch (state.sort) {
      case "newest":
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
        break;
      case "discussed":
        sorted.sort(
          (a, b) =>
            (b.idea_comments[0]?.count ?? 0) - (a.idea_comments[0]?.count ?? 0)
        );
        break;
      case "closest": {
        // Nearest to the unanimous bar first (open ideas only meaningfully rank).
        const gap = (i: IdeaRow) => {
          const up = i.idea_votes.filter((v) => v.value === 1).length;
          const req = i.required_count ?? Infinity;
          return req - up;
        };
        sorted.sort((a, b) => openFirst(a, b) || gap(a) - gap(b));
        break;
      }
      default: // "votes"
        sorted.sort((a, b) => openFirst(a, b) || netScore(b) - netScore(a));
    }
    return sorted;
  }, [ideas, state, currentUserId]);

  return (
    <div className="space-y-1">
      {ideas.length > 0 && (
        <FilterBar
          filters={filters}
          statusOptions={[
            { value: "", label: "All", count: ideas.length },
            ...IDEA_STATUSES.filter((s) => counts[s]).map((s) => ({
              value: s,
              label: s,
              count: counts[s] ?? 0,
            })),
          ]}
          sectorOptions={SECTOR_OPTIONS}
          typeOptions={PROJECT_TYPE_OPTIONS}
          sortOptions={[
            { value: "votes", label: "Top voted" },
            { value: "closest", label: "Closest to promote" },
            { value: "discussed", label: "Most discussed" },
            { value: "newest", label: "Newest" },
          ]}
          showOwner
          searchPlaceholder="Search ideas…"
          resultCount={filtered.length}
          totalCount={ideas.length}
        />
      )}

      <div className="rounded-lg border border-line bg-surface">
        {ideas.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title="No ideas yet"
            hint="Post the first one. Teammates vote and discuss, and the good ones become projects."
            action={
              <LinkButton href="/work/ideas/new">
                <Plus className="size-3.5" aria-hidden />
                New idea
              </LinkButton>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title="No ideas match"
            hint="Try a different status, sector, or search term."
          />
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((idea) => {
              const up = idea.idea_votes.filter((v) => v.value === 1).length;
              const down = idea.idea_votes.filter((v) => v.value === -1).length;
              const mine = (idea.idea_votes.find((v) => v.user_id === currentUserId)
                ?.value ?? 0) as -1 | 0 | 1;
              return (
                <li
                  key={idea.id}
                  className="relative flex items-center gap-4 px-4 py-3 max-md:gap-3"
                >
                  {/* Above the stretched title link (touch), so votes stay votes. */}
                  <div className="relative z-[1] flex shrink-0">
                    <VoteControl ideaId={idea.id} size="sm" state={{ mine, up, down }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    {/* On touch the title's ::after covers the row, so the
                        whole row opens the idea, like a list cell. */}
                    <Link
                      href={`/work/ideas/${idea.id}`}
                      className="pressable break-words text-sm font-medium text-ink hover:text-primary-dim touch:after:absolute touch:after:inset-0 touch:after:content-['']"
                    >
                      {idea.title}
                      <LinkPending />
                    </Link>
                    <p className="mt-0.5 text-xs text-faint">
                      {/* Phone: status and comment count move onto this line
                          so the title keeps the row's width. */}
                      <span className="md:hidden">
                        <Badge tone={IDEA_TONE[idea.status]} className="me-1.5 align-middle">
                          {idea.status}
                        </Badge>
                        <span className="me-1.5 inline-flex items-center gap-1 align-middle">
                          <MessageSquare className="size-3.5" aria-hidden />
                          {idea.idea_comments[0]?.count ?? 0}
                          <span className="sr-only">comments</span>
                        </span>
                      </span>
                      {formatDate(idea.created_at)}
                      {idea.created_by && members[idea.created_by] && (
                        <>
                          {" · by "}
                          <span style={{ color: members[idea.created_by].color }}>
                            {members[idea.created_by].name}
                          </span>
                        </>
                      )}
                    </p>
                    {idea.status === "open" && (
                      <div className="mt-2 max-w-56">
                        <PromoteProgress
                          up={up}
                          down={down}
                          required={idea.required_count}
                        />
                      </div>
                    )}
                  </div>
                  <span className="flex items-center gap-1 text-xs text-faint max-md:hidden">
                    <MessageSquare className="size-3.5" aria-hidden />
                    {idea.idea_comments[0]?.count ?? 0}
                  </span>
                  <Badge tone={IDEA_TONE[idea.status]} className="max-md:hidden">
                    {idea.status}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
