"use client";

import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { resolveReport } from "@/lib/actions/messages/moderation";
import { haptic } from "@/lib/native-bridge";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { buttonClasses, formatRelative } from "@/lib/utils";

export type AdminReport = {
  id: string;
  messageId: string;
  /** null = the message is gone or unreadable (the row cascades on delete). */
  excerpt: string | null;
  imageCount: number;
  /** "Work team" or "DM to <name>". */
  where: string;
  senderName: string;
  reporterName: string;
  reason: string | null;
  createdAt: string;
};

/**
 * The open chat-report queue (0089). Each report shows the reported line, who
 * wrote it, who reported it and why — the admin needs the content to judge it,
 * including a DM between two other people, which is why the page reads the
 * excerpts with the service client.
 *
 * Dismiss closes the report and leaves the message. Remove replaces the
 * message's text with a removed marker, deletes its images, and closes every
 * open report against it.
 */
export function ReportsPanel({ reports }: { reports: AdminReport[] }) {
  return (
    <Panel>
      <div id="reports" className="scroll-mt-6">
        <PanelHeader title={`Chat reports (${reports.length})`} />
      </div>
      {reports.length === 0 ? (
        <EmptyState
          icon={Flag}
          title="No open reports"
          hint="When someone reports a chat message, it lands here for you to dismiss or remove."
        />
      ) : (
        <ul className="divide-y divide-line">
          {reports.map((r) => (
            <ReportRow key={r.id} report={r} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ReportRow({ report }: { report: AdminReport }) {
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"dismissed" | "removed" | null>(null);
  const toast = useToast();

  function act(resolution: "dismissed" | "removed") {
    setBusy(resolution);
    startTransition(async () => {
      const res = await resolveReport(report.id, resolution);
      setBusy(null);
      if (!res.ok) {
        haptic("error");
        toast.error(res.message);
        return;
      }
      haptic("success");
      toast.success(res.message);
    });
  }

  const excerpt =
    report.excerpt === null
      ? "The message is no longer available."
      : report.excerpt.length > 280
        ? `${report.excerpt.slice(0, 280)}…`
        : report.excerpt;

  return (
    <li className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-xs text-faint">
          <span className="font-medium text-muted">{report.senderName}</span>
          {" · "}
          {report.where}
        </p>
        <blockquote className="whitespace-pre-wrap wrap-break-word border-l-2 border-line-strong pl-3 text-sm text-ink">
          {excerpt || <span className="italic text-faint">No text</span>}
          {report.imageCount > 0 && (
            <span className="block text-xs text-faint">
              {report.imageCount === 1
                ? "+ 1 image"
                : `+ ${report.imageCount} images`}
            </span>
          )}
        </blockquote>
        <p className="text-xs text-faint">
          Reported by{" "}
          <span className="text-muted">{report.reporterName}</span>{" "}
          {formatRelative(report.createdAt)}
          {report.reason && (
            <>
              {": "}
              <span className="text-muted">“{report.reason}”</span>
            </>
          )}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5 max-md:*:flex-1">
        <button
          type="button"
          disabled={pending}
          onClick={() => act("dismissed")}
          className={buttonClasses("ghost", "sm")}
        >
          {busy === "dismissed" ? "Dismissing…" : "Dismiss"}
        </button>
        <button
          type="button"
          disabled={pending || report.excerpt === null}
          onClick={() => act("removed")}
          className={buttonClasses("danger", "sm")}
        >
          {busy === "removed" ? "Removing…" : "Remove message"}
        </button>
      </div>
    </li>
  );
}
