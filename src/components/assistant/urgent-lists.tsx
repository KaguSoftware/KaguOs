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
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {marks.map((m) => (
        <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <Link href={m.url} className="block truncate text-[15px] text-ink hover:text-primary-dim">
              {m.label}
            </Link>
            <p className="text-xs text-faint">{ENTITY_LABELS[m.entity] ?? m.entity} · since {when(m.created_at)}</p>
          </div>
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
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {alerts.map((a) => (
        <li key={a.id} className="px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <Link href={a.url} className="min-w-0 truncate text-[15px] text-ink hover:text-primary-dim">
              {a.source === "self" ? "From your Mac" : (a.title ?? "Urgent")}
            </Link>
            <span className="shrink-0 text-xs text-faint">{when(a.created_at)}</span>
          </div>
          {a.body && <p className="mt-0.5 text-[13px] text-muted [overflow-wrap:anywhere]">{a.body}</p>}
          <p className="mt-0.5 text-xs text-faint">
            {a.source === "coworker" && a.sender_id ? `${names[a.sender_id] ?? "A coworker"} · ` : ""}
            {a.devices === 0 ? "No device registered" : `Sent to ${a.devices} ${a.devices === 1 ? "device" : "devices"}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
