"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { unmarkUrgent } from "@/lib/actions/assistant";
import type { UrgentAlert, UrgentMark } from "@/lib/assistant/urgent";

const ENTITY_LABELS: Record<string, string> = {
  debug_task: "Debug task",
  project_milestone: "Milestone",
  project: "Project",
  test_case: "Test",
  reminder: "Reminder",
  idea: "Idea",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

export function UrgentMarksList({ marks: initial }: { marks: UrgentMark[] }) {
  const [marks, setMarks] = useState(initial);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  if (marks.length === 0) {
    return <p className="text-[13px] text-faint">Nothing marked yet. Use &ldquo;Mark urgent&rdquo; on a debug task, project or idea.</p>;
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {marks.map((m) => (
        <li key={m.id} className="flex items-center gap-1 ps-3 pe-1">
          {/* The whole two-line cell is the link, not just the title. */}
          <Link href={m.url} className="pressable min-w-0 flex-1 py-2.5 hover:text-primary-dim">
            <span className="block text-[15px] text-ink max-md:line-clamp-2 md:truncate">{m.label}</span>
            <span className="block text-xs text-faint">{ENTITY_LABELS[m.entity] ?? m.entity} · since {when(m.created_at)}</span>
          </Link>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await unmarkUrgent(m.id);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                setMarks((all) => all.filter((x) => x.id !== m.id));
              })
            }
          >
            Unmark
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function UrgentAlertsList({ alerts, names }: { alerts: UrgentAlert[]; names: Record<string, string> }) {
  if (alerts.length === 0) return <p className="text-[13px] text-faint">No urgent alerts yet.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {alerts.map((a) => (
        <li key={a.id}>
          {/* The whole cell is the link. On a phone the time moves to the last line so the title gets the full width. */}
          <Link href={a.url} className="pressable block px-3 py-2.5 hover:bg-raised">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-[15px] text-ink max-md:line-clamp-2 md:truncate">
                {a.source === "self" ? "From your Mac" : (a.title ?? "Urgent")}
              </span>
              <span className="shrink-0 text-xs text-faint max-md:hidden">{when(a.created_at)}</span>
            </div>
            {a.body && <p className="mt-0.5 text-[13px] text-muted [overflow-wrap:anywhere]">{a.body}</p>}
            <p className="mt-0.5 text-xs text-faint">
              <span className="md:hidden">{when(a.created_at)} · </span>
              {a.source === "coworker" && a.sender_id ? `${names[a.sender_id] ?? "A coworker"} · ` : ""}
              {a.devices === 0 ? "No device registered" : `Sent to ${a.devices} ${a.devices === 1 ? "device" : "devices"}`}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
