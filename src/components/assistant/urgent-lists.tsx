"use client";

import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { Bell, BellRing } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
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

/*
 * Both lists render twice: the dense desktop rows (md+, unchanged) and an
 * iOS grouped list on phone (ListGroup/ListCell, chevron on every row that
 * opens something, EmptyState instead of a bare line of text).
 */

export function UrgentMarksList({ marks: initial }: { marks: UrgentMark[] }) {
  const [marks, setMarks] = useState(initial);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const unmark = (id: string) =>
    startTransition(async () => {
      const result = await unmarkUrgent(id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setMarks((all) => all.filter((x) => x.id !== id));
    });

  if (marks.length === 0) {
    return (
      <>
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint max-md:hidden">Nothing marked yet. Use &ldquo;Mark urgent&rdquo; on a debug task, project or idea.</p>
        <div className="md:hidden">
          <EmptyState icon={BellRing} title="Nothing marked yet" hint="Use “Mark urgent” on a debug task, project or idea." />
        </div>
      </>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface max-md:hidden">
        {marks.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <Link href={m.url} className="block truncate text-[calc(15px*var(--text-scale,1))] text-ink hover:text-primary-dim">
                {m.label}
                <LinkPending />
              </Link>
              <p className="text-xs text-faint">{ENTITY_LABELS[m.entity] ?? m.entity} · since {when(m.created_at)}</p>
            </div>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => unmark(m.id)}>
              Unmark
            </Button>
          </li>
        ))}
      </ul>
      <ListGroup className="md:hidden">
        {marks.map((m) => (
          // The cell opens the item; Unmark is the row's one action, a 44px control beside it.
          <div key={m.id} className="flex min-w-0 items-center pe-2">
            <ListCell
              className="flex-1"
              href={m.url}
              title={<span className="line-clamp-2">{m.label}</span>}
              subtitle={`${ENTITY_LABELS[m.entity] ?? m.entity} · since ${when(m.created_at)}`}
            />
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => unmark(m.id)}>
              Unmark
            </Button>
          </div>
        ))}
      </ListGroup>
    </>
  );
}

export function UrgentAlertsList({ alerts, names }: { alerts: UrgentAlert[]; names: Record<string, string> }) {
  if (alerts.length === 0) {
    return (
      <>
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint max-md:hidden">No urgent alerts yet.</p>
        <div className="md:hidden">
          <EmptyState icon={Bell} title="No urgent alerts yet" hint="Each push shows up here with who sent it and how many devices it reached." />
        </div>
      </>
    );
  }
  const title = (a: UrgentAlert) => (a.source === "self" ? "From your Mac" : (a.title ?? "Urgent"));
  const meta = (a: UrgentAlert) =>
    `${a.source === "coworker" && a.sender_id ? `${names[a.sender_id] ?? "A coworker"} · ` : ""}${
      a.devices === 0 ? "No device registered" : `Sent to ${a.devices} ${a.devices === 1 ? "device" : "devices"}`
    }`;
  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface max-md:hidden">
        {alerts.map((a) => (
          <li key={a.id} className="px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <Link href={a.url} className="min-w-0 truncate text-[calc(15px*var(--text-scale,1))] text-ink hover:text-primary-dim">
                {title(a)}
                <LinkPending />
              </Link>
              <span className="shrink-0 text-xs text-faint">{when(a.created_at)}</span>
            </div>
            {a.body && <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-muted [overflow-wrap:anywhere]">{a.body}</p>}
            <p className="mt-0.5 text-xs text-faint">{meta(a)}</p>
          </li>
        ))}
      </ul>
      <ListGroup className="md:hidden">
        {alerts.map((a) => (
          <ListCell
            key={a.id}
            href={a.url}
            title={<span className="line-clamp-2">{title(a)}</span>}
            subtitle={
              <>
                {a.body && <span className="block [overflow-wrap:anywhere]">{a.body}</span>}
                <span className="block text-xs text-faint">
                  {when(a.created_at)} · {meta(a)}
                </span>
              </>
            }
          />
        ))}
      </ListGroup>
    </>
  );
}
