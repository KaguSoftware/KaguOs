import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { ProjectsList } from "@/components/agreed/projects";
import { requireTeam } from "@/lib/agreed/access";
import { getPeople, getProjects } from "@/lib/agreed/data";
import { todayInIstanbul } from "@/lib/utils";

export const metadata: Metadata = { title: "Projects" };

export default async function TeamProjectsPage() {
  const ctx = await requireTeam();
  const [people, projects] = await Promise.all([getPeople(ctx), getProjects(ctx.supabase)]);
  return (
    <>
      <PageHeader title="Projects" description="Who owns what, and the next goal." phoneDescription={false} />
      <ProjectsList {...projects} people={people} me={ctx.userId} today={todayInIstanbul()} />
    </>
  );
}
