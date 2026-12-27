"use client";

import { useState } from "react";
import { Flag, FolderKanban, Pause, Play } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dropdown } from "@/components/ui/dropdown";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/agreed/date-field";
import { ItemRow } from "@/components/agreed/item-row";
import { PeopleChips, PersonName } from "@/components/agreed/person";
import { giveItem, setProjectOwner, setTeamProjectStatus } from "@/lib/actions/agreed";
import { useAction } from "@/lib/use-action";
import { addDays, formatDate } from "@/lib/utils";
import type { TeamPerson, TeamProject } from "@/lib/agreed/types";
import type { ProjectStatus } from "@/lib/types";

const STATUS: Record<ProjectStatus, { label: string; tone: BadgeTone }> = {
  planning: { label: "Planning", tone: "neutral" },
  active: { label: "Active", tone: "green" },
  paused: { label: "Paused", tone: "amber" },
  done: { label: "Done", tone: "faint" },
};

/** Running work first, then what is waiting, then what is finished. */
const ORDER: ProjectStatus[] = ["active", "planning", "paused", "done"];

export function ProjectsList({
  owned,
  free,
  people,
  me,
  today,
}: {
  owned: TeamProject[];
  free: { id: string; name: string }[];
  people: TeamPerson[];
  me: string;
  today: string;
}) {
  const sorted = [...owned].sort(
    (a, b) =>
      ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
      (a.goal?.due_on ?? "9999").localeCompare(b.goal?.due_on ?? "9999") ||
      a.name.localeCompare(b.name)
  );
  return (
    <div className="space-y-4">
      {free.length > 0 && <GiveOwner free={free} people={people} me={me} />}
      {sorted.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No project has an owner yet"
          hint={free.length > 0 ? "Pick one above and say whose it is." : "Projects come from Work. Add one there first."}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {sorted.map((p) => (
            <ProjectCard key={p.id} project={p} people={people} me={me} today={today} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProjectCard({
  project,
  people,
  me,
  today,
}: {
  project: TeamProject;
  people: TeamPerson[];
  me: string;
  today: string;
}) {
  const { run, pending } = useAction();
  const [mode, setMode] = useState<"view" | "goal" | "owner">("view");
  const [status, setStatus] = useState(project.status);
  const [seen, setSeen] = useState(project);
  if (seen !== project) {
    setSeen(project);
    setStatus(project.status);
  }
  const move = (next: "active" | "paused" | "done") =>
    run(() => setTeamProjectStatus(project.id, next), {
      optimistic: () => setStatus(next),
      rollback: () => setStatus(project.status),
    });

  return (
    <li className="min-w-0 rounded-lg border border-line bg-surface">
      <div className="flex items-start justify-between gap-3 px-4 pt-3">
        <div className="min-w-0">
          <h2 className="break-words text-[calc(16px*var(--text-scale,1))] font-semibold text-ink">{project.name}</h2>
          <button
            type="button"
            onClick={() => setMode(mode === "owner" ? "view" : "owner")}
            aria-expanded={mode === "owner"}
            title="Change the owner"
            className="relative text-[calc(13px*var(--text-scale,1))] text-muted after:absolute after:-inset-2 after:content-[''] hover:underline"
          >
            <PersonName id={project.ownerId} people={people} me={me} />
          </button>
        </div>
        <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
      </div>

      {mode === "owner" && (
        <div className="px-4 pt-3">
          <PeopleChips
            people={people}
            value={[project.ownerId]}
            label="Owner"
            disabled={pending}
            onToggle={(id) => run(() => setProjectOwner(project.id, id), { onSuccess: () => setMode("view") })}
          />
        </div>
      )}

      {project.goal ? (
        <ul className="mt-1">
          <ItemRow item={project.goal} me={me} people={people} today={today} showOwner={project.goal.owner_id !== project.ownerId} />
        </ul>
      ) : mode === "goal" ? (
        <GoalForm project={project} today={today} onClose={() => setMode("view")} />
      ) : (
        <p className="flex items-center gap-2 px-4 py-3 text-[calc(14px*var(--text-scale,1))] text-faint">
          <Flag className="size-3.5" aria-hidden />
          {status === "done" ? "Finished" : "No next goal"}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        {!project.goal && mode !== "goal" && status !== "done" && (
          <Button size="sm" variant="primary" onClick={() => setMode("goal")}>
            Set the next goal
          </Button>
        )}
        {status === "active" || status === "planning" ? (
          <Button size="sm" disabled={pending} onClick={() => move(status === "planning" ? "active" : "paused")}>
            {status === "planning" ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            {status === "planning" ? "Start" : "Pause"}
          </Button>
        ) : (
          <Button size="sm" disabled={pending} onClick={() => move("active")}>
            <Play className="size-3.5" aria-hidden />
            {status === "paused" ? "Pick it up again" : "Open again"}
          </Button>
        )}
        {status === "active" && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => move("done")}>
            Mark done
          </Button>
        )}
      </div>

      {project.past.length > 0 && (
        <details className="border-t border-line px-4 py-2.5 text-[calc(13px*var(--text-scale,1))]">
          <summary className="chrome cursor-pointer text-muted touch:py-2">
            {project.past.length} goal{project.past.length === 1 ? "" : "s"} reached
          </summary>
          <ul className="mt-2 space-y-1 text-muted">
            {project.past.map((g) => (
              <li key={g.id} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{g.title}</span>
                <span className="shrink-0 tabular-nums text-faint">{formatDate(g.done_at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function GoalForm({ project, today, onClose }: { project: TeamProject; today: string; onClose: () => void }) {
  const { run, pending } = useAction();
  const [title, setTitle] = useState("");
  const [doneWhen, setDoneWhen] = useState("");
  const [due, setDue] = useState(addDays(today, 7));
  return (
    <form
      className="space-y-2.5 px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            giveItem({
              kind: "goal",
              title,
              doneWhen,
              dueOn: due,
              ownerId: project.ownerId,
              projectId: project.id,
            }),
          { onSuccess: onClose }
        );
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="Next goal" aria-label="Next goal" />
      <Input
        value={doneWhen}
        onChange={(e) => setDoneWhen(e.target.value)}
        maxLength={500}
        placeholder="Finished means… (optional)"
        aria-label="Finished means"
      />
      <DateField value={due} onChange={setDue} today={today} label="Goal date" />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending || !title.trim()}>
          Set goal
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function GiveOwner({ free, people, me }: { free: { id: string; name: string }[]; people: TeamPerson[]; me: string }) {
  const { run, pending } = useAction();
  const [project, setProject] = useState("");
  const [owner, setOwner] = useState(me);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dropdown
        options={free.map((p) => ({ value: p.id, label: p.name }))}
        value={project}
        onChange={setProject}
        placeholder="Give a project an owner"
        className="w-full sm:w-64"
      />
      {project && (
        <>
          <PeopleChips people={people} value={[owner]} onToggle={setOwner} label="Owner" />
          <Button
            size="sm"
            variant="primary"
            disabled={pending}
            onClick={() => run(() => setProjectOwner(project, owner), { onSuccess: () => setProject("") })}
          >
            Set owner
          </Button>
        </>
      )}
    </div>
  );
}
