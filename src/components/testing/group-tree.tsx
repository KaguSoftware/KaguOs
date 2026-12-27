"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Pencil, Plus, RotateCcw } from "lucide-react";
import { renameGroup, resetGroup } from "@/lib/actions/testing";
import { formatGroup, GROUP_SEP, groupSegments } from "@/lib/testing";
import { useConfirm } from "@/lib/use-confirm";
import { isTouchDevice } from "@/lib/use-touch";
import { Button } from "@/components/ui/button";
import { ConfirmSheet, MoreButton } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { CaseSummary } from "@/components/testing/cases";
import { GroupInput } from "@/components/testing/group-input";
import { useAttempt } from "@/components/testing/use-attempt";
import { cn } from "@/lib/utils";
import type { TestStatus } from "@/lib/types";

export type GroupNode = {
  /** Stored form, "Mobile app > Home". "" for the root. */
  path: string;
  name: string;
  /** 1 for a top-level group. */
  depth: number;
  /** Checks directly in this group, not its subgroups. */
  cases: CaseSummary[];
  children: GroupNode[];
};

export type GroupCounts = Record<TestStatus, number> & { total: number };

/** Groups in order of first appearance — the order checks were added in. */
export function buildGroupTree(cases: CaseSummary[]): GroupNode {
  const root: GroupNode = { path: "", name: "", depth: 0, cases: [], children: [] };
  const index = new Map<string, GroupNode>([["", root]]);
  for (const c of cases) {
    const parts = groupSegments(c.area);
    let node = root;
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join(GROUP_SEP);
      let child = index.get(path);
      if (!child) {
        child = { path, name, depth: i + 1, cases: [], children: [] };
        node.children.push(child);
        index.set(path, child);
      }
      node = child;
    });
    node.cases.push(c);
  }
  return root;
}

/**
 * Counts per group, rolled up: a component's checks count toward its page and
 * its app too. Built from the project's whole list, not the filtered one, so a
 * header always tells the truth about its group.
 */
export function countGroups(cases: CaseSummary[]): Map<string, GroupCounts> {
  const out = new Map<string, GroupCounts>();
  for (const c of cases) {
    const parts = groupSegments(c.area);
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join(GROUP_SEP);
      let n = out.get(path);
      if (!n) {
        n = { total: 0, untested: 0, pass: 0, fail: 0, blocked: 0, retest: 0 };
        out.set(path, n);
      }
      n.total += 1;
      n[c.status] += 1;
    }
  }
  return out;
}

/** Bar segments, in reading order: the good news first, the gaps last. */
const BAR: { key: TestStatus; className: string }[] = [
  { key: "pass", className: "bg-primary-dim" },
  { key: "retest", className: "bg-info" },
  { key: "blocked", className: "bg-amber" },
  { key: "fail", className: "bg-danger" },
  { key: "untested", className: "bg-line-strong" },
];

export function StatusBar({
  counts,
  total,
  className,
}: {
  counts: Record<TestStatus, number>;
  total: number;
  className?: string;
}) {
  return (
    <div
      className={cn("flex overflow-hidden rounded-full bg-raised", className)}
      role="img"
      aria-label={`${counts.pass} of ${total} checks working`}
    >
      {total > 0 &&
        BAR.map(({ key, className: segment }) =>
          counts[key] > 0 ? (
            <div
              key={key}
              className={segment}
              style={{ width: `${(counts[key] / total) * 100}%` }}
            />
          ) : null
        )}
    </div>
  );
}

/** Everything a group section needs from the board, passed down the tree. */
export type TreeProps = {
  projectId: string;
  counts: Map<string, GroupCounts>;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  /** The group whose inline add box is open, if any. */
  addingAt: string | null;
  onAddHere: (path: string) => void;
  renderAdd: (path: string) => ReactNode;
  renderCase: (c: CaseSummary) => ReactNode;
  /** Every group path in the project, suggested when renaming. */
  groups: string[];
  canEdit: boolean;
};

export function CaseList({
  cases,
  render,
}: {
  cases: CaseSummary[];
  render: (c: CaseSummary) => ReactNode;
}) {
  return (
    // Rounds its first and last rows rather than clipping them, which would
    // also cut off the group suggestions inside an open row.
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface [&>li:first-child]:rounded-t-[calc(var(--radius-lg)-1px)] [&>li:last-child]:rounded-b-[calc(var(--radius-lg)-1px)]">
      {cases.map(render)}
    </ul>
  );
}

export function GroupSection({ node, tree }: { node: GroupNode; tree: TreeProps }) {
  const toast = useToast();
  const attempt = useAttempt();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(node.path);
  const [busy, setBusy] = useState(false);
  const open = tree.isOpen(node.path);
  const n = tree.counts.get(node.path);
  const top = node.depth === 1;

  async function rename() {
    if (busy) return;
    setBusy(true);
    const res = await attempt(() => renameGroup(tree.projectId, node.path, name));
    setBusy(false);
    if (!res) return;
    if (res.message !== "Nothing changed.") toast.success(res.message);
    setRenaming(false);
  }

  async function reset() {
    const res = await attempt(() => resetGroup(tree.projectId, node.path));
    if (res) toast.success(res.message);
  }
  const confirmReset = useConfirm(reset, 3000, {
    title: `Reset every check in ${node.name}?`,
    message: "They all go back to untested.",
    confirmLabel: "Reset all",
  });
  // Opening rename focuses the field on desktop only; on a phone that would
  // raise the keyboard before the person has chosen to type.
  const renameRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  useEffect(() => {
    if (renaming && !isTouchDevice()) renameRef.current?.focus();
  }, [renaming]);
  function startRename() {
    setName(node.path);
    setRenaming(true);
  }

  return (
    <section aria-label={formatGroup(node.path)}>
      <div className="group/header flex min-h-8 items-center gap-2 px-1 touch:min-h-11">
        {renaming ? (
          <form
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              rename();
            }}
          >
            <GroupInput
              inputRef={renameRef}
              value={name}
              groups={tree.groups}
              onChange={setName}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRenaming(false);
              }}
              aria-label="Group path"
              aria-describedby={hintId}
              className="min-w-0 flex-1 max-md:basis-full"
              inputClassName="h-8 touch:h-11"
            />
            <Button size="sm" variant="primary" type="submit" disabled={busy}>
              Save
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
            {/* Field's hint style; visible, not a tooltip, so a phone reads it too. */}
            <p id={hintId} className="basis-full text-[calc(13px*var(--text-scale,1))] text-faint">
              This is the full path. Change the part before &gt; to move the group.
            </p>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => tree.onToggle(node.path)}
            aria-expanded={open}
            className="pressable flex min-w-0 flex-1 items-center gap-2 text-start touch:min-h-11"
          >
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-faint transition-transform duration-150",
                !open && "-rotate-90"
              )}
              aria-hidden
            />
            <span
              className={cn(
                "truncate",
                top
                  ? "text-xs font-medium uppercase tracking-wide text-faint"
                  : "text-[calc(13px*var(--text-scale,1))] font-medium text-muted"
              )}
            >
              {node.name}
            </span>
            {n && (
              <>
                <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] text-faint">
                  {n.pass}/{n.total}
                </span>
                <StatusBar counts={n} total={n.total} className="h-1 w-10 shrink-0" />
                {n.fail > 0 && (
                  <span className="shrink-0 text-[calc(11px*var(--text-scale,1))] text-danger">
                    {n.fail} broken
                  </span>
                )}
                {n.fail === 0 && n.retest > 0 && (
                  <span className="shrink-0 text-[calc(11px*var(--text-scale,1))] text-info">
                    {n.retest} to retest
                  </span>
                )}
              </>
            )}
          </button>
        )}

        {tree.canEdit && !renaming && (
          <>
            {/* Desktop: icons, revealed on hover above sm. */}
            <div className="flex shrink-0 items-center gap-0.5 transition-opacity duration-150 sm:opacity-0 sm:group-hover/header:opacity-100 sm:group-focus-within/header:opacity-100 touch:hidden">
              <HeaderAction
                label={`Add checks to ${node.name}`}
                onClick={() => tree.onAddHere(node.path)}
              >
                <Plus className="size-3.5" aria-hidden />
              </HeaderAction>
              <HeaderAction label="Rename or move" onClick={startRename}>
                <Pencil className="size-3.5" aria-hidden />
              </HeaderAction>
              <HeaderAction
                label={
                  confirmReset.armed
                    ? "Click again to reset every check in this group"
                    : "Reset every check in this group to untested"
                }
                onClick={confirmReset.trigger}
                danger={confirmReset.armed}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {confirmReset.armed && (
                  <span className="text-[calc(12px*var(--text-scale,1))]">Reset all?</span>
                )}
              </HeaderAction>
            </div>
            {/* Touch: one ⋯ with the same three verbs, labelled. */}
            <MoreButton
              className="hidden touch:inline-flex"
              label={`Actions for ${node.name}`}
              title={node.name}
              actions={[
                {
                  label: "Add checks",
                  icon: <Plus />,
                  onSelect: () => tree.onAddHere(node.path),
                },
                { label: "Rename or move", icon: <Pencil />, onSelect: startRename },
                {
                  label: "Reset all to untested",
                  icon: <RotateCcw />,
                  destructive: true,
                  onSelect: confirmReset.trigger,
                },
              ]}
            />
            <ConfirmSheet {...confirmReset.sheetProps} />
          </>
        )}
      </div>

      {open && (
        <div
          // The guide line shows what sits inside what.
          className="ml-[0.6875rem] mt-1.5 space-y-3 border-l border-line pl-3 sm:pl-6"
        >
          {tree.addingAt === node.path && tree.renderAdd(node.path)}
          {node.cases.length > 0 && <CaseList cases={node.cases} render={tree.renderCase} />}
          {node.children.map((child) => (
            <GroupSection key={child.path} node={child} tree={tree} />
          ))}
        </div>
      )}
    </section>
  );
}

function HeaderAction({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-md px-1.5 transition-colors duration-150",
        danger
          ? "bg-danger/10 text-danger"
          : "text-faint hover:bg-raised hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}
