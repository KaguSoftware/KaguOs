import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import {
  ContactInteractions,
  ContactLinks,
  ContactStatusPicker,
  DeleteContactButton,
  EditContactPanel,
} from "@/components/comms/bits";
import { CONTACT_STATUS_LABEL, CONTACT_STATUS_TONE } from "@/components/comms/contact-status";
import type { Contact, ContactInteraction, ContactLink } from "@/lib/types";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("comms");
  const writable = canWrite(ctx, "comms");

  const [{ data: contact }, links, interactions, members] = await Promise.all([
      // Gate the contact on the demo/real split — a real contact id is notFound
      // in showcase, so its real links/interactions never render in a demo.
      selectOrThrow(
        ctx.supabase
          .from("contacts")
          .select("*")
          .eq("id", id)
          .eq("is_demo", ctx.showcase)
          .maybeSingle(),
        "contact"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("contact_links")
          .select("*")
          .eq("contact_id", id)
          .eq("is_demo", ctx.showcase)
          .order("created_at", { ascending: true }),
        "contact_links"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("contact_interactions")
          .select("*")
          .eq("contact_id", id)
          .eq("is_demo", ctx.showcase)
          .order("happened_on", { ascending: false })
          .order("created_at", { ascending: false }),
        "contact_interactions"
      ),
      getMembersMap(ctx.supabase),
    ]);
  if (!contact) notFound();

  const c = contact as Contact;
  const owner = c.owner_id ? members[c.owner_id] : null;
  const interactionList = interactions as ContactInteraction[];

  return (
    <>
      {/* Phone: the nav bar's back chevron. Desktop keeps a text link, since
          the sidebar doesn't say "back to the list". */}
      <Link
        href="/comms"
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:in-data-[shell=app]:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All contacts
        <LinkPending />
      </Link>
      <PageHeader
        back="/comms"
        title={c.name}
        text
        description={c.company ?? (c.kind === "client" ? "Client" : "Lead")}
        action={
          writable && (
            <ContactStatusPicker contactId={c.id} kind={c.kind} status={c.status} />
          )
        }
      />

      <div className="grid max-w-3xl gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={c.kind === "client" ? "green" : "info"}>
            {c.kind === "client" ? "Client" : "Lead"}
          </Badge>
          <Badge tone={CONTACT_STATUS_TONE[c.status]}>
            {CONTACT_STATUS_LABEL[c.status]}
          </Badge>
          {owner && (
            <span className="text-[calc(13px*var(--text-scale,1))] text-faint">
              owner{" "}
              <span style={{ color: owner.color }}>{owner.name}</span>
            </span>
          )}
        </div>

        <Panel>
          <PanelHeader title="Details" />
          <div className="p-4">
            <EditContactPanel contact={c} canWrite={writable} />
          </div>
        </Panel>

        <Panel>
          <PanelHeader title={`Interactions (${interactionList.length})`} />
          <ContactInteractions
            contactId={c.id}
            interactions={interactionList}
            members={members}
            meId={ctx.userId}
            isAdmin={ctx.isAdmin}
            canWrite={writable}
          />
        </Panel>

        <Panel>
          <PanelHeader title={`Linked resources (${links.length})`} />
          <ContactLinks
            contactId={c.id}
            links={links as ContactLink[]}
            canWrite={writable}
          />
        </Panel>

        {writable && (ctx.isAdmin || c.created_by === ctx.userId) && (
          <div>
            <DeleteContactButton contactId={c.id} name={c.name} />
          </div>
        )}
      </div>
    </>
  );
}
