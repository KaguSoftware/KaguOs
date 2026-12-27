import type { Metadata } from "next";
import { requireAdmin } from "@/lib/data/session";
import { CreatePage } from "@/components/ui/create";
import { getLearnRoster } from "@/app/(app)/learn/people";
import { SprintComposer } from "@/components/learn/sprint-composer";

export const metadata: Metadata = { title: "New sprint" };

export default async function NewSprintPage() {
  const ctx = await requireAdmin();

  const members = (await getLearnRoster(ctx)).filter((p) => p.hasLearn);

  return (
    <CreatePage
      title="New learning sprint"
      hint="Build the whole sprint here: participants, goals and resources included."
      wide
    >
      <SprintComposer members={members} />
    </CreatePage>
  );
}
