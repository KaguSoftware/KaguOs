"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { LinkPending } from "@/components/shell/route-progress";
import { useToast } from "@/components/ui/toast";
import { setTaskState } from "@/lib/actions/debug/tasks";
import { cn, formatDate } from "@/lib/utils";
import type { DebugState } from "@/lib/types";

export type MyTask = {
  id: string;
  title: string;
  state: DebugState;
  dueOn: string | null;
  project: string | null;
};

/**
 * Your claimed debug tasks, most urgent first, on the dashboard: what to do
 * next without opening the board, and finishing one is a single press. A
 * finished row stays, struck through with Undo, until the list next loads.
 */
export function MyTasks({
  tasks,
  total,
  today,
  boardHref,
  canEdit,
}: {
  tasks: MyTask[];
  total: number;
  today: string;
  boardHref: string;
  canEdit: boolean;
}) {
  // Finished here, with where each row was: the save reloads the list without
  // the task, and the row has to stay put for Undo.
  const [done, setDone] = useState<ReadonlyMap<string, { task: MyTask; at: number }>>(new Map());
  const [, startTransition] = useTransition();
  const toast = useToast();

  const rows = tasks.filter((t) => !done.has(t.id));
  for (const { task, at } of [...done.values()].sort((a, b) => a.at - b.at)) rows.splice(at, 0, task);

  function set(task: MyTask, finished: boolean, at: number) {
    // `task` is the row as it was before finishing, so its state is the one to restore.
    const previous = done.get(task.id)?.task.state ?? task.state;
    const mark = (on: boolean) =>
      setDone((m) => {
        const next = new Map(m);
        if (on) next.set(task.id, { task, at });
        else next.delete(task.id);
        return next;
      });
    mark(finished);
    startTransition(async () => {
      const result = await setTaskState(task.id, finished ? "done" : previous);
      if (!result?.ok) {
        mark(!finished);
        toast.error(result?.message ?? "That didn't save. Try again.");
      }
    });
  }

  if (rows.length === 0) return null;

  return (
    <Panel className="mb-6">
      <PanelHeader
        title="Your tasks"
        summary={total > tasks.length ? `${tasks.length} most urgent of ${total}` : undefined}
        action={
          <Link href={boardHref} className="text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink">
            Open board
            <LinkPending />
          </Link>
        }
      />
      <ul className="divide-y divide-line">
        {rows.map((task, at) => {
          const finished = done.has(task.id);
          const overdue = task.dueOn !== null && task.dueOn < today;
          return (
            <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm max-md:line-clamp-2 md:truncate", finished ? "text-faint line-through" : "text-ink")}>
                  {task.title}
                </p>
                <p className="truncate text-xs text-faint">
                  {/* On a phone the date is words here, so the title keeps the row. */}
                  {task.dueOn && !finished && (
                    <span className={cn("md:hidden", overdue && "text-danger")}>
                      {overdue ? "Overdue " : "Due "}
                      {formatDate(task.dueOn)} ·{" "}
                    </span>
                  )}
                  {task.project ?? "General"}
                  {task.state === "in_progress" && !finished && <span className="text-amber"> · In progress</span>}
                </p>
              </div>
              {task.dueOn && !finished && (
                <Badge tone={overdue ? "danger" : "faint"} className="max-md:hidden">
                  {overdue ? "Overdue " : "Due "}
                  {formatDate(task.dueOn)}
                </Badge>
              )}
              {canEdit && (
                <Button size="sm" variant={finished ? "ghost" : "outline"} onClick={() => set(task, !finished, at)}>
                  {finished ? (
                    "Undo"
                  ) : (
                    <>
                      <Check className="size-3.5" aria-hidden />
                      Done
                    </>
                  )}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
