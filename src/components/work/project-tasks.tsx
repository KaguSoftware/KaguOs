import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { LinkPending } from "@/components/shell/route-progress";
import { formatDate } from "@/lib/utils";

/** What's still open on a project's debug board, at the top of its page. */
export function ProjectTasks({
  projectId,
  tasks,
  total,
  today,
  canAdd,
}: {
  projectId: string;
  tasks: { id: string; title: string; state: string; due_on: string | null }[];
  total: number;
  today: string;
  canAdd: boolean;
}) {
  return (
    <Panel>
      <PanelHeader
        title="Open tasks"
        summary={total > 0 ? `${total} on the debug board` : undefined}
        action={
          canAdd && (
            <LinkButton href={`/debug/new?board=${projectId}`} variant="outline" size="sm">
              <Plus className="size-3.5" aria-hidden />
              New task
            </LinkButton>
          )
        }
      />
      {total === 0 ? (
        <p className="px-4 py-3.5 text-[calc(13px*var(--text-scale,1))] text-faint">
          Nothing open on this project.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
                <p className="min-w-0 flex-1 text-sm text-ink max-md:line-clamp-2 md:truncate">{task.title}</p>
                {task.state === "in_progress" && <Badge tone="amber">In progress</Badge>}
                {task.due_on && (
                  <Badge tone={task.due_on < today ? "danger" : "faint"} className="max-md:hidden">
                    {task.due_on < today ? "Overdue " : "Due "}
                    {formatDate(task.due_on)}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
          <Link
            href={`/debug?b=${projectId}`}
            className="block border-t border-line px-4 py-2.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink"
          >
            {total > tasks.length ? `See all ${total} on the board` : "Open the board"}
            <LinkPending />
          </Link>
        </>
      )}
    </Panel>
  );
}
