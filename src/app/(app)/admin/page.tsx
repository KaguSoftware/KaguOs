import type { Metadata } from "next";
import { Activity, Building2, FileUp, KeyRound } from "lucide-react";
import { requireAdmin, type SectionAccess } from "@/lib/data/session";
import { rowsOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { CreateUserForm } from "@/components/admin/create-user-form";
import {
  UserRow,
  type AdminProject,
  type AdminUser,
} from "@/components/admin/user-row";
import {
  ReportsPanel,
  type AdminReport,
} from "@/components/admin/reports-panel";
import { createServiceClient } from "@/lib/supabase/service";
import { GROUP_LABEL } from "@/lib/messages-shared";
import type { ProfileKind, Section } from "@/lib/types";

/**
 * The open chat-report queue (0089), shaped for ReportsPanel.
 *
 * The reports come through the admin's own RLS. The reported MESSAGES come
 * through the service client: an admin's messages_select does not cover a DM
 * between two other people, and judging a report means reading the line. This
 * runs only behind requireAdmin() above it.
 */
async function getOpenReports(
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  names: Map<string, string>
): Promise<AdminReport[]> {
  const reports = await rowsOrThrow<{
    id: string;
    message_id: string;
    reporter_id: string;
    reason: string | null;
    created_at: string;
  }>(
    supabase
      .from("message_reports")
      .select("id, message_id, reporter_id, reason, created_at")
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    "message_reports: open"
  );
  if (reports.length === 0) return [];

  const ids = [...new Set(reports.map((r) => r.message_id))];
  const service = createServiceClient();
  const [{ data: messages }, { data: images }] = await Promise.all([
    service
      .from("messages")
      .select("id, sender_id, recipient_id, body")
      .in("id", ids),
    service.from("message_images").select("message_id").in("message_id", ids),
  ]);
  const byId = new Map(
    (messages ?? []).map((m) => [
      m.id as string,
      m as {
        id: string;
        sender_id: string;
        recipient_id: string | null;
        body: string;
      },
    ])
  );
  const imageCounts = new Map<string, number>();
  for (const i of images ?? [])
    imageCounts.set(i.message_id, (imageCounts.get(i.message_id) ?? 0) + 1);

  const nameOf = (id: string | null | undefined) =>
    (id && names.get(id)) || "Former member";

  return reports.map((r) => {
    const m = byId.get(r.message_id);
    return {
      id: r.id,
      messageId: r.message_id,
      excerpt: m ? m.body : null,
      imageCount: imageCounts.get(r.message_id) ?? 0,
      where: !m
        ? "—"
        : m.recipient_id === null
          ? GROUP_LABEL
          : `DM to ${nameOf(m.recipient_id)}`,
      senderName: m ? nameOf(m.sender_id) : "Unknown",
      reporterName: nameOf(r.reporter_id),
      reason: r.reason,
      createdAt: r.created_at,
    };
  });
}

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const ctx = await requireAdmin();

  const [profiles, memberships, projects, assignments] = await Promise.all([
    rowsOrThrow(
      // BOTH kinds (0072). This screen is where an account's role is decided,
      // so it is the one list in the app that must show clients alongside
      // colleagues — everywhere else, `kind = 'member'` still holds and
      // check:principals still enforces it. The explicit `.in()` is what keeps
      // this read scoped rather than open: a third kind added tomorrow does not
      // silently appear in the team panel.
      ctx.supabase
        .from("profiles")
        .select("*")
        .in("kind", ["member", "client"])
        .order("created_at"),
      "profiles"
    ),
    rowsOrThrow(
      ctx.supabase.from("section_memberships").select("user_id, section, access"),
      "section_memberships"
    ),
    // What a client account can be pointed at. Real projects only — a demo row
    // would be an assignment to a project that does not exist outside showcase,
    // and `my_client_projects()` filters them out anyway (0072 §2), so offering
    // one here would produce a silently empty portal.
    rowsOrThrow(
      ctx.supabase
        .from("projects")
        .select("id, name, client, status")
        .eq("is_demo", false)
        .order("name"),
      "projects"
    ),
    rowsOrThrow(
      ctx.supabase.from("client_projects").select("user_id, project_id"),
      "client_projects"
    ),
  ]);

  // One entry per user: section -> tier. Absent key means no access at all, so
  // the row needs no separate "sections" list.
  const accessByUser = new Map<string, Partial<Record<Section, SectionAccess>>>();
  for (const m of memberships) {
    const map = accessByUser.get(m.user_id) ?? {};
    map[m.section as Section] = (m.access as SectionAccess) ?? "write";
    accessByUser.set(m.user_id, map);
  }

  const projectsByUser = new Map<string, string[]>();
  for (const a of assignments) {
    const list = projectsByUser.get(a.user_id) ?? [];
    list.push(a.project_id);
    projectsByUser.set(a.user_id, list);
  }

  const allProjects: AdminProject[] = projects.map((p) => ({
    id: p.id,
    name: p.name,
    client: p.client ?? null,
    status: p.status,
  }));

  const users: AdminUser[] = profiles.map((p) => ({
    id: p.id,
    email: p.email,
    full_name: p.full_name,
    kind: (p.kind ?? "member") as ProfileKind,
    is_admin: p.is_admin,
    color: p.color,
    access: accessByUser.get(p.id) ?? {},
    projectIds: projectsByUser.get(p.id) ?? [],
    last_seen_at: p.last_seen_at ?? null,
  }));

  const team = users.filter((u) => u.kind === "member");
  const clients = users.filter((u) => u.kind === "client");

  // After the roster wave: the excerpts need its names, and the queue is small.
  const reports = await getOpenReports(
    ctx.supabase,
    new Map(profiles.map((p) => [p.id, p.full_name || p.email]))
  );

  return (
    <>
      <PageHeader
        title="Admin"
        description="Create accounts, decide who is staff and who is a client, and control what each of them sees."
        back="/more"
        actions={
          <>
            <NavAction href="/admin/api" label="API" variant="outline" icon={<KeyRound />} />
            <NavAction href="/admin/system" label="System" variant="outline" icon={<Activity />} />
            <NavAction
              href="/admin/import-debug"
              label="Import debug sheet"
              variant="outline"
              icon={<FileUp />}
            />
          </>
        }
      />

      <div className="grid gap-6">
        {/* First, so an open report is the first thing an admin sees — the
            notification links straight to #reports. */}
        <ReportsPanel reports={reports} />

        <Panel>
          <PanelHeader title={`Team (${team.length})`} />
          <div>
            {team.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                isSelf={user.id === ctx.userId}
                projects={allProjects}
              />
            ))}
          </div>
        </Panel>

        {/* Kept as its own panel rather than a filter on the list above. The
            two lists answer different questions — "who works here" and "who are
            we building for" — and a client mixed into the roster is exactly the
            confusion 0062 spent a whole migration preventing. */}
        <Panel>
          <PanelHeader title={`Clients (${clients.length})`} />
          {clients.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No client accounts"
              hint="A client is an outsider with a login: they see the projects you share with them, fill in their own input pack, and nothing else. Switch someone's role above, or create one below."
            />
          ) : (
            <div>
              {clients.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  isSelf={user.id === ctx.userId}
                  projects={allProjects}
                />
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Add someone" />
          <CreateUserForm projects={allProjects} />
        </Panel>
      </div>
    </>
  );
}
