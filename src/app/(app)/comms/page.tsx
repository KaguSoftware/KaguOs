import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { Plus, Users } from "lucide-react";
import { canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow } from "@/lib/data/query";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Badge } from "@/components/ui/badge";
import { ListCell } from "@/components/ui/list-cell";
import { CONTACT_STATUS_TONE, CONTACT_STATUS_LABEL } from "@/components/comms/contact-status";
import { CommsWorkspace } from "@/components/comms/workspace";
import { formatDate } from "@/lib/utils";
import type { CommsMeeting, CommsNote, Contact } from "@/lib/types";

export const metadata: Metadata = { title: "Comms" };

export default async function CommsPage() {
  const ctx = await requireSection("comms");
  const writable = canWrite(ctx, "comms");

  const [contacts, interactions, members, meetings, notes] = await Promise.all([
      rowsOrThrow(
        ctx.supabase
          .from("contacts")
          .select("*")
          .eq("is_demo", ctx.showcase)
          .order("updated_at", { ascending: false }),
        "contacts"
      ),
      // Every interaction, newest-first — reduced below to the latest per contact.
      // One extra query in the existing wave (~3ms), not a per-row round-trip.
      rowsOrThrow(
        ctx.supabase
          .from("contact_interactions")
          .select("contact_id, happened_on, summary")
          .eq("is_demo", ctx.showcase)
          .order("happened_on", { ascending: false })
          .order("created_at", { ascending: false }),
        "contact_interactions"
      ),
      getMembersMap(ctx.supabase),
      // Internal comms rides the SAME wave — two extra queries here cost ~3ms,
      // whereas awaiting them after this block would be two more serial
      // round-trips to the Tokyo db (~305ms each).
      rowsOrThrow(
        ctx.supabase
          .from("comms_meetings")
          .select("*")
          .eq("is_demo", ctx.showcase)
          .order("held_on", { ascending: false })
          .order("created_at", { ascending: false }),
        "comms_meetings"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("comms_notes")
          .select("*")
          .eq("is_demo", ctx.showcase)
          .order("created_at", { ascending: false }),
        "comms_notes"
      ),
    ]);

  const rows = contacts as Contact[];
  // First seen wins because the query is already sorted newest-first.
  const lastByContact = new Map<string, { happened_on: string; summary: string }>();
  for (const it of interactions) {
    if (!lastByContact.has(it.contact_id)) {
      lastByContact.set(it.contact_id, {
        happened_on: it.happened_on,
        summary: it.summary,
      });
    }
  }

  const leads = rows.filter((c) => c.kind === "lead");
  const clients = rows.filter((c) => c.kind === "client");

  return (
    <>
      <LiveRefresh
        tables={[
          "contacts",
          "contact_interactions",
          "comms_meetings",
          "comms_notes",
        ]}
      />
      <CommsWorkspace
        meetings={meetings as CommsMeeting[]}
        notes={notes as CommsNote[]}
        members={members}
        meId={ctx.userId}
        isAdmin={ctx.isAdmin}
        canWrite={writable}
        external={<ExternalContacts
          rows={rows}
          leads={leads}
          clients={clients}
          members={members}
          lastByContact={lastByContact}
          canWrite={writable}
        />}
      />
    </>
  );
}

/** The outward-facing half: leads and clients, server-rendered as before. */
function ExternalContacts({
  rows,
  leads,
  clients,
  members,
  lastByContact,
  canWrite,
}: {
  rows: Contact[];
  leads: Contact[];
  clients: Contact[];
  members: Record<string, { name: string; color: string }>;
  lastByContact: Map<string, { happened_on: string; summary: string }>;
  canWrite: boolean;
}) {
  return (
    <>
      {rows.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface">
          <EmptyState
            icon={Users}
            title="No contacts yet"
            hint="Track every lead and client here: status, owner, and links to everything about them."
            action={
              canWrite && (
                <LinkButton href="/comms/new">
                  <Plus className="size-3.5" aria-hidden />
                  New contact
                </LinkButton>
              )
            }
          />
        </div>
      ) : (
        <div className="grid gap-6">
          <ContactGroup
            title="Leads"
            contacts={leads}
            members={members}
            lastByContact={lastByContact}
          />
          <ContactGroup
            title="Clients"
            contacts={clients}
            members={members}
            lastByContact={lastByContact}
          />
        </div>
      )}
    </>
  );
}

function ContactGroup({
  title,
  contacts,
  members,
  lastByContact,
}: {
  title: string;
  contacts: Contact[];
  members: Record<string, { name: string; color: string }>;
  lastByContact: Map<string, { happened_on: string; summary: string }>;
}) {
  if (contacts.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">
        {title} ({contacts.length})
      </h2>
      {/* Phone: fixed two-line cells (name + status, then company and how to
          reach them). From md up the original wide row below is unchanged. */}
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
        {contacts.map((c) => {
          const owner = c.owner_id ? members[c.owner_id] : null;
          const reach = c.email || c.phone;
          return (
            <ListCell
              key={c.id}
              href={`/comms/${c.id}`}
              title={
                <span className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium">{c.name}</span>
                  <Badge tone={CONTACT_STATUS_TONE[c.status]} className="shrink-0">
                    {CONTACT_STATUS_LABEL[c.status]}
                  </Badge>
                </span>
              }
              subtitle={
                <span className="block min-w-0 truncate">
                  {[c.company, reach].filter(Boolean).join(" · ") ||
                    "No contact details"}
                  {owner && (
                    <>
                      {" · "}
                      <span style={{ color: owner.color }}>{owner.name}</span>
                    </>
                  )}
                </span>
              }
            />
          );
        })}
      </div>
      <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
        <ul className="divide-y divide-line">
          {contacts.map((c) => {
            const owner = c.owner_id ? members[c.owner_id] : null;
            const last = lastByContact.get(c.id);
            return (
              <li key={c.id}>
                <Link
                  href={`/comms/${c.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-raised/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {c.name}
                      {c.company && (
                        <span className="ml-1.5 font-normal text-faint">· {c.company}</span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-faint">
                      {c.email || c.phone || "No contact details"}
                      {owner && (
                        <>
                          {" · "}
                          <span style={{ color: owner.color }}>{owner.name}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex min-w-0 max-w-[16rem] flex-col items-end text-right">
                    {last ? (
                      <>
                        <span className="text-xs text-muted">
                          {formatDate(last.happened_on)}
                        </span>
                        <span className="truncate text-xs text-faint">
                          {last.summary}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-faint">No contact yet</span>
                    )}
                  </div>
                  <Badge tone={CONTACT_STATUS_TONE[c.status]}>
                    {CONTACT_STATUS_LABEL[c.status]}
                  </Badge>
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
