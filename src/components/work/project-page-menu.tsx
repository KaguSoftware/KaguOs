"use client";

import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, ExternalLink, GitBranch, MoreHorizontal, Share2, Trash2 } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import { ActionSheet, ConfirmSheet, type SheetAction } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { PROJECT_DELETE_MESSAGE } from "@/components/work/project-actions";
import { useUrgentMark } from "@/components/assistant/mark-urgent-button";
import { markUrgent, unmarkUrgent } from "@/lib/actions/assistant";
import { deleteProject } from "@/lib/actions/work/projects";
import { canShare, haptic, shareLink } from "@/lib/native-bridge";
import { useAction } from "@/lib/use-action";

/**
 * The project page's verbs on a phone: one ⋯ in the nav bar opening an
 * ActionSheet, instead of buttons wrapping under the description. Desktop
 * never sees it (the header keeps its own buttons there).
 *
 * Mark urgent calls the same two server actions as MarkUrgentButton
 * (components/assistant), with the same toasts; that button can't be pressed
 * from outside, so its few lines are repeated here rather than moved.
 */
export function ProjectPageMenu({
  projectId,
  projectName,
  prodUrl,
  repoUrl,
  urgentMark,
  canDelete,
}: {
  projectId: string;
  projectName: string;
  prodUrl: string | null;
  repoUrl: string | null;
  /** Majed only: the current mark (null = not marked). Undefined hides the verb. */
  urgentMark?: string | null;
  canDelete: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Shared with the desktop header's MarkUrgentButton (see useUrgentMark).
  const [markId, setMarkId] = useUrgentMark("project", projectId, urgentMark ?? null);
  const [urgentPending, startTransition] = useTransition();
  const { pending, run } = useAction();
  const toast = useToast();
  // Share support is a client fact (see ShareButton).
  const [shareable, setShareable] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only capability check
  useEffect(() => setShareable(canShare()), []);

  function toggleUrgent() {
    const marked = markId !== null;
    startTransition(async () => {
      const result = marked ? await unmarkUrgent(markId) : await markUrgent("project", projectId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setMarkId(marked ? null : (result.data as string));
      toast.success(result.message);
    });
  }

  const actions: SheetAction[] = [];
  if (urgentMark !== undefined) {
    actions.push(
      markId !== null
        ? { label: "Remove urgent mark", icon: <BellOff />, disabled: urgentPending, onSelect: toggleUrgent }
        : { label: "Mark urgent", icon: <BellRing />, disabled: urgentPending, onSelect: toggleUrgent }
    );
  }
  if (prodUrl) {
    actions.push({
      label: "Open production",
      icon: <ExternalLink />,
      onSelect: () => window.open(prodUrl, "_blank", "noopener,noreferrer"),
    });
  }
  if (repoUrl) {
    actions.push({
      label: "Open repository",
      icon: <GitBranch />,
      onSelect: () => window.open(repoUrl, "_blank", "noopener,noreferrer"),
    });
  }
  if (prodUrl && shareable) {
    actions.push({
      label: "Share",
      icon: <Share2 />,
      onSelect: async () => {
        if (await shareLink({ url: prodUrl, title: projectName })) haptic("light");
      },
    });
  }
  if (canDelete) {
    actions.push({
      label: "Delete project",
      icon: <Trash2 />,
      destructive: true,
      disabled: pending,
      onSelect: () => setConfirming(true),
    });
  }
  if (actions.length === 0) return null;

  return (
    <span className="contents md:hidden">
      <NavAction label="Project actions" icon={<MoreHorizontal />} onClick={() => setOpen(true)} />
      <ActionSheet open={open} onClose={() => setOpen(false)} title={projectName} actions={actions} />
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Delete “${projectName}”?`}
        message={PROJECT_DELETE_MESSAGE}
        confirmLabel="Delete"
        destructive
        onConfirm={() =>
          run(() => deleteProject(projectId), { success: "Project deleted." })
        }
      />
    </span>
  );
}
