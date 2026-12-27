"use client";

import { useState } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import {
  Ban,
  Bug,
  Check,
  ChevronDown,
  History,
  ImageIcon,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteCase,
  recordResult,
  resetCase,
  updateCase,
} from "@/lib/actions/testing";
import { ENV_LABEL, normalizeGroup, STALE_DAYS, STATUS_LABEL } from "@/lib/testing";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/native-bridge";
import { useConfirm } from "@/lib/use-confirm";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { CaseSummary } from "@/components/testing/cases";
import { FailSheet } from "@/components/testing/fail-sheet";
import { ResultImages } from "@/components/testing/result-images";
import { GroupInput } from "@/components/testing/group-input";
import { useAttempt } from "@/components/testing/use-attempt";
import { useCaseDetail } from "@/components/testing/use-case-detail";
import { cn, formatRelative, iconButtonSize } from "@/lib/utils";
import type { MembersMap, TestEnvironment, TestOutcome, TestStatus } from "@/lib/types";
import { usePendingPush } from "@/components/shell/route-progress";

const TONE: Record<TestStatus, BadgeTone> = {
  untested: "faint",
  pass: "green",
  fail: "danger",
  blocked: "amber",
  retest: "info",
};

export function CaseRow({
  testCase: c,
  stale,
  members,
  groups,
  meId,
  env,
  canEdit,
  canDelete,
  canSeeDebug,
  onPatch,
  onRemove,
}: {
  testCase: CaseSummary;
  stale: boolean;
  members: MembersMap;
  /** Every group path in the project, suggested while editing. */
  groups: string[];
  meId: string;
  env: TestEnvironment;
  canEdit: boolean;
  canDelete: boolean;
  canSeeDebug: boolean;
  /** Show a saved change at once, given the row it was made from. */
  onPatch: (before: CaseSummary, fields: Partial<CaseSummary>) => void;
  onRemove: (id: string) => void;
}) {
  const toast = useToast();
  const attempt = useAttempt();
  const push = usePendingPush();
  const [open, setOpen] = useState(false);
  const [failing, setFailing] = useState(false);
  // Bumped on every open; 0 = never opened. The sheet stays mounted after
  // first use so it can animate out, and its key is this count, so each open
  // starts fresh: env from the CURRENT "Testing on", priority medium, no
  // leftover note or screenshots.
  const [failOpens, setFailOpens] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, setPending] = useState<TestOutcome | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const { detail, fresh, failed, retry, setText } = useCaseDetail(
    c.id,
    open,
    `${c.updated_at}|${c.last_tested_at}`
  );
  const [form, setForm] = useState<{
    area: string;
    title: string;
    steps: string;
    expected: string;
  } | null>(null);
  // The form starts once the row's text is known to be current, so saving can't
  // put back an older version of it. From then on it's the person's own draft.
  if (editing && !form && detail && fresh) {
    setForm({
      area: c.area ?? "",
      title: c.title,
      steps: detail.steps ?? "",
      expected: detail.expected ?? "",
    });
  }

  const tester = c.last_tested_by ? members[c.last_tested_by]?.name : null;

  function showResult(status: TestOutcome, environment: TestEnvironment, taskId?: string | null) {
    onPatch(c, {
      status,
      last_tested_by: meId,
      last_tested_at: new Date().toISOString(),
      last_environment: environment,
      ...(taskId ? { debug_task_id: taskId } : {}),
    });
  }

  async function quick(status: Exclude<TestOutcome, "fail">) {
    setPending(status);
    haptic("light");
    const res = await attempt(() => recordResult(c.id, { status, environment: env }));
    setPending(null);
    if (!res) return;
    toast.success(res.message);
    showResult(status, env);
  }

  function closeEdit() {
    setEditing(false);
    setForm(null);
  }

  async function save() {
    if (!form || saving) return;
    setSaving(true);
    const res = await attempt(() => updateCase(c.id, form));
    setSaving(false);
    if (!res) return;
    onPatch(c, { title: form.title.trim(), area: normalizeGroup(form.area) });
    setText(form.steps.trim() || null, form.expected.trim() || null);
    closeEdit();
  }

  async function reset() {
    const res = await attempt(() => resetCase(c.id));
    if (res) onPatch(c, { status: "untested" });
  }

  async function remove() {
    const res = await attempt(() => deleteCase(c.id));
    if (!res) return;
    toast.success(res.message);
    onRemove(c.id);
  }

  // One copy for both deletes: the desktop two-step (whose touch path opens
  // this sheet) and the phone ⋯ menu's Delete.
  const deleteSheet = {
    title: `Delete “${c.title}”?`,
    message: "Its results and screenshots go with it.",
    confirmLabel: "Delete",
  };
  const confirmDelete = useConfirm(remove, 3000, deleteSheet);

  function openFail() {
    setFailOpens((n) => n + 1);
    setFailing(true);
  }

  function startEdit() {
    setForm(null);
    setEditing(true);
    setOpen(true);
  }

  const linkedDebug = Boolean(c.debug_task_id && canSeeDebug);
  const meta = (
    <>
      {c.last_tested_at ? (
        <>
          {tester ?? "Someone"} · {formatRelative(c.last_tested_at)}
          {c.last_environment && ` · ${ENV_LABEL[c.last_environment]}`}
        </>
      ) : (
        "Never tested"
      )}
      {stale && (
        <span className="text-amber" title={`Not checked in ${STALE_DAYS}+ days`}>
          {" "}· stale
        </span>
      )}
    </>
  );

  // The phone row's ⋯: every verb the desktop row and its open panel carry,
  // except Works, which keeps its own control on the row.
  const phoneActions: SheetAction[] = [
    ...(canEdit
      ? [
          { label: "Broken", icon: <X />, onSelect: openFail },
          { label: "Blocked", icon: <Ban />, onSelect: () => quick("blocked") },
          { label: "Edit", icon: <Pencil />, onSelect: startEdit },
        ]
      : []),
    ...(c.last_tested_at
      ? [{ label: "History", icon: <History />, onSelect: () => setOpen(true) }]
      : []),
    ...(linkedDebug
      ? [{ label: "Open the Debug board", icon: <Bug />, onSelect: () => push("/debug") }]
      : []),
    ...(canEdit && c.status !== "untested"
      ? [{ label: "Reset to untested", icon: <RotateCcw />, onSelect: reset }]
      : []),
    ...(canDelete
      ? [
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            onSelect: () => setConfirmingDelete(true),
          },
        ]
      : []),
  ];
  const worksDone = c.status === "pass" || pending === "pass";

  return (
    <li className={cn(c.status === "fail" && "bg-danger/[0.03]")}>
      {/* Phone: a two-line cell, title then badge and meta, with ONE fast
          path (the Works check) and a ⋯ for the rest. The badge alone says
          where the check stands. Switched by width, not by touch, so an iPad
          gets the desktop row. */}
      <div className="flex items-center gap-0.5 ps-3 pe-1 md:hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="pressable flex min-h-[3.75rem] min-w-0 flex-1 items-start gap-2 py-2.5 text-start"
        >
          <ChevronDown
            className={cn(
              "mt-[0.2em] size-3.5 shrink-0 text-faint transition-transform duration-150",
              !open && "-rotate-90 rtl:rotate-90"
            )}
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 break-words text-[calc(15px*var(--text-scale,1))] leading-snug text-ink">
              {c.title}
            </span>
            <span className="mt-1 flex items-center gap-2 text-xs text-faint">
              <Badge tone={TONE[c.status]} className="shrink-0">
                {STATUS_LABEL[c.status]}
              </Badge>
              <span className="min-w-0 truncate">{meta}</span>
            </span>
          </span>
        </button>
        {canEdit && (
          <WorksCheck
            title={c.title}
            done={worksDone}
            busy={pending !== null}
            onClick={() => quick("pass")}
          />
        )}
        {phoneActions.length > 0 && (
          <MoreButton label={`More for “${c.title}”`} title={c.title} actions={phoneActions} />
        )}
      </div>

      {/* Desktop (md+): the one-line row, as it has always been. */}
      <div className="hidden items-center gap-3 px-3 py-2.5 md:flex">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="pressable flex min-w-0 flex-1 items-center gap-2.5 text-start"
        >
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-faint transition-transform duration-150",
              !open && "-rotate-90 rtl:rotate-90"
            )}
            aria-hidden
          />
          <Badge tone={TONE[c.status]} className="w-[4.75rem] justify-center">
            {STATUS_LABEL[c.status]}
          </Badge>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-ink">{c.title}</span>
            <span className="block truncate text-[calc(12px*var(--text-scale,1))] text-faint">
              {meta}
            </span>
          </span>
        </button>

        {linkedDebug && (
          <Link
            href="/debug"
            title="Open the Debug board"
            className="hidden shrink-0 items-center gap-1 text-[calc(12px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:text-ink sm:inline-flex"
          >
            <Bug className="size-3.5" aria-hidden />
            Debug
            <LinkPending />
          </Link>
        )}

        {canEdit && (
          <div className="flex shrink-0 gap-1">
            <ResultButton
              label="Works"
              icon={Check}
              tone="pass"
              busy={pending === "pass"}
              onClick={() => quick("pass")}
            />
            <ResultButton label="Broken" icon={X} tone="fail" onClick={openFail} />
            <ResultButton
              label="Blocked"
              icon={Ban}
              tone="blocked"
              busy={pending === "blocked"}
              onClick={() => quick("blocked")}
            />
          </div>
        )}
      </div>

      {open && (
        <div className="space-y-4 rounded-b-[inherit] border-t border-line bg-raised/40 px-4 py-3 pl-10 max-md:pl-4">
          {editing && form ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title" className="sm:col-span-2">
                <Input
                  aria-label="Title"
                  maxLength={200}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </Field>
              <Field label="Group" className="sm:col-span-2">
                <GroupInput
                  aria-label="Group"
                  value={form.area}
                  groups={groups}
                  placeholder="e.g. Mobile app > Home > Booking card"
                  onChange={(area) => setForm({ ...form, area })}
                />
              </Field>
              <Field label="How to test">
                <Textarea
                  value={form.steps}
                  placeholder={"1. Open the app logged out\n2. Tap Continue with Google"}
                  onChange={(e) => setForm({ ...form, steps: e.target.value })}
                />
              </Field>
              <Field label="Should happen">
                <Textarea
                  value={form.expected}
                  placeholder="Lands on the dashboard, name shown top right"
                  onChange={(e) => setForm({ ...form, expected: e.target.value })}
                />
              </Field>
              <div className="flex gap-2 sm:col-span-2">
                <Button size="sm" variant="primary" onClick={save} disabled={saving}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={closeEdit}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : detail ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Detail label="How to test" value={detail.steps} />
              <Detail label="Should happen" value={detail.expected} />
            </div>
          ) : null}
          {failed && (!detail || editing) && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 text-[calc(13px*var(--text-scale,1))] text-muted"
            >
              Couldn&apos;t load this check.
              <Button size="sm" onClick={retry}>
                Try again
              </Button>
            </div>
          )}
          {!detail && !failed && (
            <div aria-busy="true" className="space-y-2">
              <span className="sr-only">Loading</span>
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          )}

          {/* The row's inline Debug link is desktop only; this is the phone
              way in. There's no per-task page to deep-link, so it says what
              it opens: the board. */}
          {linkedDebug && (
            <Link
              href="/debug"
              className="chrome pressable inline-flex min-h-11 items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted md:hidden"
            >
              <Bug className="size-3.5" aria-hidden />
              Open the Debug board
              <LinkPending />
            </Link>
          )}

          {detail && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-faint">History</p>
              {detail.results.length === 0 ? (
                <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
                  No results yet.
                </p>
              ) : (
                <ol className="space-y-2">
                  {detail.results.map((r) => (
                    <li key={r.id} className="text-[calc(13px*var(--text-scale,1))]">
                      <div className="flex flex-wrap items-center gap-x-2 text-muted">
                        <Badge tone={TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                        <span>
                          {(r.tester_id && members[r.tester_id]?.name) || "Someone"}
                        </span>
                        <span className="text-faint">
                          {formatRelative(r.created_at)} · {ENV_LABEL[r.environment]}
                        </span>
                        {r.images.length > 0 && (
                          <ImageIcon className="size-3 text-faint" aria-label="Has screenshots" />
                        )}
                      </div>
                      {r.note && (
                        <p className="mt-1 whitespace-pre-wrap text-ink">{r.note}</p>
                      )}
                      <ResultImages images={r.images} />
                    </li>
                  ))}
                  {detail.older > 0 && (
                    <li className="text-[calc(12px*var(--text-scale,1))] text-faint">
                      + {detail.older} older
                    </li>
                  )}
                </ol>
              )}
            </div>
          )}

          {canEdit && !editing && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={startEdit}>
                Edit
              </Button>
              {c.status !== "untested" && (
                <Button size="sm" variant="ghost" onClick={reset} title="Features changed, test from scratch">
                  <RotateCcw className="size-3.5" aria-hidden />
                  Reset to untested
                </Button>
              )}
              {canDelete && (
                // ConfirmButton's look and two-step, with the sheet copy
                // naming the check (ConfirmButton's own sheet can't yet).
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    if (confirmDelete.armed) haptic("warning");
                    confirmDelete.trigger();
                  }}
                >
                  {confirmDelete.armed ? "Click again to confirm" : "Delete"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {failOpens > 0 && (
        <FailSheet
          key={failOpens}
          open={failing}
          testCase={c}
          defaultEnv={env}
          onClose={() => setFailing(false)}
          onSent={(environment, taskId) => showResult("fail", environment, taskId)}
        />
      )}
      <ConfirmSheet {...confirmDelete.sheetProps} />
      <ConfirmSheet
        {...deleteSheet}
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        destructive
        onConfirm={remove}
      />
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-faint">{label}</p>
      <p className="whitespace-pre-wrap text-[calc(13px*var(--text-scale,1))] text-ink">
        {value || <span className="text-faint">None</span>}
      </p>
    </div>
  );
}

const BUTTON_TONE: Record<"pass" | "fail" | "blocked", string> = {
  pass: "hover:border-primary/40 hover:bg-primary/10 hover:text-primary-dim",
  fail: "hover:border-danger/40 hover:bg-danger/10 hover:text-danger",
  blocked: "hover:border-amber/40 hover:bg-amber/10 hover:text-amber",
};

function ResultButton({
  label,
  icon: Icon,
  tone,
  busy,
  onClick,
}: {
  label: string;
  icon: typeof Check;
  tone: "pass" | "fail" | "blocked";
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      title={label}
      aria-label={label}
      className={cn(
        "chrome pressable inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 disabled:opacity-50",
        // A tablet's finger gets the full 44px.
        "touch:h-11",
        BUTTON_TONE[tone]
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

/**
 * The phone row's fast path: a 44px target around a 28px round check. Idle it
 * is an outlined ring with a green tick; pressed it sinks and tints; done (the
 * check works, or the tap is in flight) it fills. Tapping a done check records
 * another pass, which is how a stale one gets freshened.
 */
function WorksCheck({
  title,
  done,
  busy,
  onClick,
}: {
  title: string;
  done: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={done ? `Works. Record “${title}” as working again` : `Mark “${title}” as working`}
      className={cn(
        "chrome group/works inline-flex shrink-0 items-center justify-center rounded-full disabled:pointer-events-none",
        iconButtonSize
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-7 place-items-center rounded-full border transition-[transform,background-color,border-color,color] duration-150 ease-out",
          "group-active/works:scale-90 motion-reduce:group-active/works:scale-100",
          done
            ? "border-primary bg-primary text-primary-ink"
            : "border-line-strong text-primary-dim group-hover/works:border-primary/40 group-hover/works:bg-primary/10 group-active/works:border-primary/40 group-active/works:bg-primary/15"
        )}
      >
        <Check className="size-4" strokeWidth={2.5} />
      </span>
    </button>
  );
}
