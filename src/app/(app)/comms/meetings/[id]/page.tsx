import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireSectionWrite } from "@/lib/data/session";
import { demoName } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { MeetingForm } from "@/components/comms/meeting-form";
import type { CommsMeeting } from "@/lib/types";

export const metadata: Metadata = { title: "Edit meeting" };

export default async function EditMeetingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSectionWrite("comms");

  const [{ data: meeting }, profiles] = await Promise.all([
    selectOrThrow(
      ctx.supabase.from("comms_meetings").select("*").eq("id", id).eq("is_demo", ctx.showcase).maybeSingle(),
      "comms_meeting"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("profiles")
        .select("id, full_name, email")
        // kind = 'member' (0062) — this list is "which colleague", never an
        // outside client account.
        .eq("kind", "member")
        .order("full_name"),
      "profiles"
    ),
  ]);
  if (!meeting) notFound();

  const members = profiles.map((p) => ({
    id: p.id,
    name: ctx.showcase ? demoName(p.id) : p.full_name || p.email,
  }));

  return (
    <CreatePage title="Edit meeting" hint="Correct the record. Everyone in Comms sees it.">
      <MeetingForm members={members} meeting={meeting as CommsMeeting} />
    </CreatePage>
  );
}
