"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from "lucide-react";
import { Button, ConfirmButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dropdown } from "@/components/ui/dropdown";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import {
  deleteInvoice,
  deleteMilestone,
  deleteProjectLink,
  moveMilestone,
  moveProjectLink,
  updateInvoice,
  updateMilestone,
  updateProjectLink,
} from "@/lib/actions/client-portal";
import { useAction } from "@/lib/use-action";
import {
  INVOICE_CURRENCIES,
  INVOICE_STATUSES,
  INVOICE_STATUS_LABELS,
  MILESTONE_STATUSES,
  MILESTONE_STATUS_LABELS,
  PROJECT_LINK_KINDS,
  PROJECT_LINK_KIND_HINTS,
  PROJECT_LINK_KIND_LABELS,
  type ProjectInvoice,
  type ProjectLink,
  type ProjectLinkKind,
  type ProjectMilestone,
  milestoneTree,
} from "@/lib/types";
import { cn, formatMoney } from "@/lib/utils";

/**
 * What the team publishes to the client portal, edited.
 *
 * ── Why editing is inline when creating is a page ──────────────────────────
 *
 * Adding a milestone or an invoice goes through a dedicated /new surface, the
 * way every "add new X" in KaguOs does — the moment of writing a sentence a
 * customer will read deserves room, and the empty-field confirm on that surface
 * is the last check before it goes out.
 *
 * Editing is the opposite shape of job. It is almost always "mark that one
 * done" or "this invoice was paid on Tuesday", done while looking at the rest
 * of the plan, and a page navigation per one-word change would hide the list at
 * exactly the moment the reader is comparing against it. So rows expand in
 * place: the panel stays legible when nothing is open — one line each, the way
 * the client will read them — and opening one shows every field it has.
 *
 * Behind a Save button rather than save-on-blur, unlike the client's own input
 * pack. These rows are things Kagu SAYS to a customer, and a half-typed
 * sentence reaching the portal on blur is a different kind of mistake from a
 * half-typed answer reaching Kagu.
 *
 * ── The visibility switch ──────────────────────────────────────────────────
 *
 * A milestone can be planned internally before it is announced, an invoice is a
 * draft until it is sent, and a preview URL usually exists a week before it is
 * worth anybody opening (0082). All three states are gated in the RLS policies
 * (0074 §3, 0082 §3), not here — this component only has to make which one a
 * row is in unmissable, which is what the eye/eye-off marker down the left is
 * for, on all three panels.
 */
const MILESTONE_OPTIONS = MILESTONE_STATUSES.map((status) => ({
  value: status,
  label: MILESTONE_STATUS_LABELS[status],
}));

const INVOICE_OPTIONS = INVOICE_STATUSES.map((status) => ({
  value: status,
  label: INVOICE_STATUS_LABELS[status],
}));

const CURRENCY_OPTIONS = INVOICE_CURRENCIES.map((currency) => ({
  value: currency,
  label: currency,
}));

const LABEL =
  "mb-1.5 block font-mono text-[calc(10px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint";

/**
 * A percentage as this panel writes it: trailing zeroes dropped, sign always
 * present. `20%` and `16.5%`, never `20.00%` — these sit inside sentences.
 */
function pct(value: number | string) {
  return `${Math.round((Number(value) || 0) * 100) / 100}%`;
}

/** Row shell: the collapsed summary line, and the expanded editor beneath it. */
function Row({
  summary,
  hidden,
  open,
  onToggle,
  children,
}: {
  summary: React.ReactNode;
  /** True when the client cannot see this row — draft invoice, unpublished step. */
  hidden: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex items-start gap-2 px-3 py-2.5">
        <span
          className="mt-0.5 shrink-0 touch:mt-1"
          title={hidden ? "Not visible to the client" : "Visible to the client"}
        >
          {hidden ? (
            <EyeOff className="size-3.5 text-faint" aria-hidden />
          ) : (
            <Eye className="size-3.5 text-primary-dim" aria-hidden />
          )}
          <span className="sr-only">
            {hidden ? "Hidden from the client" : "Visible to the client"}
          </span>
        </span>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="chrome pressable min-w-0 flex-1 text-left touch:min-h-11"
        >
          {summary}
          {/* The eye's meaning lives in a tooltip on desktop; touch has none,
              so a hidden row says it in words. */}
          {hidden && (
            <span className="hidden text-[calc(12px*var(--text-scale,1))] text-faint touch:block">
              Hidden from the client
            </span>
          )}
        </button>

        <ChevronDown
          className={cn(
            "mt-0.5 size-3.5 shrink-0 text-faint transition-transform duration-150 ease-mac touch:mt-1",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </div>

      {open && <div className="border-t border-line/60 bg-raised/20 px-3 py-4">{children}</div>}
    </li>
  );
}

/**
 * The touch version of an editor's secondary buttons. Desktop keeps its row of
 * small icon buttons (move up, move down, open, delete); on touch they'd be
 * 28px targets in a wrapping row, so they fold into one ⋯ next to Save, and
 * Delete asks through a confirm sheet. Hidden from devices that can hover.
 */
function TouchRowActions({
  title,
  pending,
  onMove,
  first,
  last,
  openUrl,
  deleteTitle,
  deleteMessage,
  onDelete,
}: {
  title: string;
  pending: boolean;
  onMove?: (direction: "up" | "down") => void;
  first?: boolean;
  last?: boolean;
  openUrl?: string;
  /** The confirm sheet's question, naming the row: Delete “Design”?. */
  deleteTitle: string;
  /** One line on what goes with it. */
  deleteMessage: string;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const actions: SheetAction[] = [];
  if (openUrl) {
    actions.push({
      label: "Open it",
      icon: <ExternalLink />,
      onSelect: () => window.open(openUrl, "_blank", "noopener,noreferrer"),
    });
  }
  if (onMove) {
    actions.push(
      { label: "Move up", icon: <ChevronUp />, disabled: first, onSelect: () => onMove("up") },
      { label: "Move down", icon: <ChevronDown />, disabled: last, onSelect: () => onMove("down") }
    );
  }
  actions.push({
    label: "Delete",
    icon: <Trash2 />,
    destructive: true,
    onSelect: () => setConfirming(true),
  });
  return (
    <>
      <MoreButton
        className="ms-auto hidden touch:inline-flex"
        label={`Actions for ${title}`}
        title={title}
        disabled={pending}
        actions={actions}
      />
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={deleteTitle}
        message={deleteMessage}
        confirmLabel="Delete"
        destructive
        onConfirm={onDelete}
      />
    </>
  );
}

/* ── Milestones ───────────────────────────────────────────────────────────── */

function MilestoneEditor({
  projectId,
  milestone,
  rolledUp = false,
  first,
  last,
  canEdit,
  onDone,
}: {
  projectId: string;
  milestone: ProjectMilestone;
  /** It has steps, so the database works its completion out from them (0078). */
  rolledUp?: boolean;
  first: boolean;
  last: boolean;
  canEdit: boolean;
  onDone: () => void;
}) {
  const { run, pending } = useAction();
  // A phase takes its sub-phases with it (`on delete cascade`, 0078).
  const milestoneDeleteMessage = milestone.parent_id
    ? "The client stops seeing it straight away."
    : "Any sub-phases go with it, and the client stops seeing them straight away.";
  const [status, setStatus] = useState(milestone.status);
  const [visible, setVisible] = useState(milestone.visible_to_client);
  const [title, setTitle] = useState(milestone.title);
  const [detail, setDetail] = useState(milestone.detail ?? "");
  const [targetOn, setTargetOn] = useState(milestone.target_on ?? "");
  const [doneOn, setDoneOn] = useState(milestone.done_on ?? "");
  const [weight, setWeight] = useState(String(milestone.weight ?? 0));
  const [completion, setCompletion] = useState(String(milestone.completion ?? 0));

  /**
   * The status dropdown moves the completion figure with it, because the
   * database will anyway (0075 §1d). Mirrored here so the number on screen is
   * the number about to be saved — a form that shows 30% and stores 100% is
   * worse than one that has no field at all.
   */
  function changeStatus(next: ProjectMilestone["status"]) {
    setStatus(next);
    if (next === "done") setCompletion("100");
    else if (Number(completion) >= 100) setCompletion("0");
  }

  const contribution = (Number(weight) || 0) * ((Number(completion) || 0) / 100);

  return (
    <fieldset disabled={!canEdit} className="grid min-w-0 gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`m-title-${milestone.id}`}>
            Title
          </label>
          <Input
            id={`m-title-${milestone.id}`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`m-detail-${milestone.id}`}>
            Detail: the client reads this verbatim
          </label>
          <Textarea
            id={`m-detail-${milestone.id}`}
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            maxLength={4000}
            placeholder="One sentence in their language. Not a commit message."
          />
        </div>

        <div>
          <span className={LABEL}>Status</span>
          <Dropdown
            options={MILESTONE_OPTIONS}
            value={status}
            onChange={(value) => changeStatus(value as ProjectMilestone["status"])}
          />
        </div>

        <div>
          <span className={LABEL}>Target date</span>
          <DatePicker
            name={`m-target-${milestone.id}`}
            defaultValue={targetOn}
            onChange={setTargetOn}
          />
        </div>

        {/* The two numbers behind the client's bar. Side by side because they
            only mean anything as a pair, with the arithmetic spelled out under
            them — "20% of the build × 80% done = 16 points" is the sentence
            somebody needs to read once to trust the figure ever after. */}
        <div>
          <span className={LABEL}>Weight: share of the whole build</span>
          <NumberInput
            name={`m-weight-${milestone.id}`}
            defaultValue={weight}
            onValueChange={setWeight}
            suffix="%"
          />
        </div>

        <div>
          <span className={LABEL}>Completion: of this phase alone</span>
          {/* Keyed on the status so that changing the dropdown REMOUNTS this
              field. NumberInput is uncontrolled — it seeds from defaultValue
              once — so without the key, marking a phase done would move the
              value about to be saved without moving the number on screen,
              which is the exact mismatch `changeStatus` exists to prevent. */}
          {rolledUp ? (
            <p className="py-2 text-[calc(13px*var(--text-scale,1))] text-muted">
              <span className="font-mono tabular-nums text-ink">{pct(completion)}</span>{" "}
              worked out from its steps
            </p>
          ) : (
            <NumberInput
              key={`m-completion-${milestone.id}-${status}`}
              name={`m-completion-${milestone.id}`}
              defaultValue={completion}
              onValueChange={setCompletion}
              suffix="%"
            />
          )}
        </div>

        <p className="text-[calc(12px*var(--text-scale,1))] text-faint sm:col-span-2">
          {Number(weight) > 0 ? (
            <>
              This phase is worth{" "}
              <span className="font-mono tabular-nums text-muted">{pct(weight)}</span>{" "}
              of the project and is{" "}
              <span className="font-mono tabular-nums text-muted">{pct(completion)}</span>{" "}
              done, so it moves the client&apos;s bar by{" "}
              <span className="font-mono tabular-nums text-ink">
                {pct(contribution)}
              </span>
              .
            </>
          ) : (
            <>
              No weight set. While every phase of this project is at 0, they all
              count equally; give one a weight and the unweighted ones stop
              counting at all.
            </>
          )}
        </p>

        {status === "done" && (
          <div>
            <span className={LABEL}>Completed on</span>
            <DatePicker
              name={`m-done-${milestone.id}`}
              defaultValue={doneOn}
              onChange={setDoneOn}
            />
            <p className="mt-1.5 text-[calc(12px*var(--text-scale,1))] text-faint">
              Left blank, it stamps today.
            </p>
          </div>
        )}
      </div>

      <Checkbox
        checked={visible}
        onChange={(event) => setVisible(event.target.checked)}
        label="Visible to the client"
      />

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateMilestone(projectId, milestone.id, {
                    title,
                    detail,
                    status,
                    target_on: targetOn,
                    done_on: doneOn,
                    weight,
                    completion: rolledUp ? undefined : completion,
                    visible_to_client: visible,
                  }),
                { success: "Saved.", onSuccess: onDone }
              )
            }
          >
            Save
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="touch:hidden"
            disabled={pending || first}
            aria-label="Move up"
            onClick={() => run(() => moveMilestone(projectId, milestone.id, "up"))}
          >
            <ChevronUp className="size-3.5" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="touch:hidden"
            disabled={pending || last}
            aria-label="Move down"
            onClick={() => run(() => moveMilestone(projectId, milestone.id, "down"))}
          >
            <ChevronDown className="size-3.5" aria-hidden />
          </Button>

          <ConfirmButton
            size="sm"
            className="ml-auto touch:hidden"
            disabled={pending}
            sheetTitle={`Delete “${milestone.title}”?`}
            sheetMessage={milestoneDeleteMessage}
            onConfirm={() =>
              run(() => deleteMilestone(projectId, milestone.id), {
                success: "Milestone removed.",
                onSuccess: onDone,
              })
            }
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </ConfirmButton>

          <TouchRowActions
            title={milestone.title}
            pending={pending}
            onMove={(direction) => run(() => moveMilestone(projectId, milestone.id, direction))}
            first={first}
            last={last}
            deleteTitle={`Delete “${milestone.title}”?`}
            deleteMessage={milestoneDeleteMessage}
            onDelete={() =>
              run(() => deleteMilestone(projectId, milestone.id), {
                success: "Milestone removed.",
                onSuccess: onDone,
              })
            }
          />
        </div>
      )}
    </fieldset>
  );
}


/**
 * What the weights add up to, in one sentence. The client's bar is fed by the
 * published phases alone, so a weighted phase that is still hidden is the first
 * thing to say: every number after it would be about a bar nobody sees.
 */
function weightNote(top: ProjectMilestone[]): { text: string; warn: boolean } {
  const total = (phases: ProjectMilestone[]) =>
    Math.round(phases.reduce((sum, m) => sum + (Number(m.weight) || 0), 0) * 100) / 100;
  const visible = top.filter((m) => m.visible_to_client);
  const allocated = total(top);
  const shown = total(visible);

  if (allocated === 0) {
    return {
      text: `No phase is weighted, so all ${top.length} count equally: ${pct(100 / top.length)} each. Give them weights to make the big ones move the bar further.`,
      warn: false,
    };
  }
  if (shown < allocated && shown <= 100) {
    const outcome =
      visible.length === 0
        ? "the client sees no plan yet"
        : shown === 0
          ? "the client's bar counts the published ones equally"
          : shown === 100
            ? "the client's bar already reaches 100 without them"
            : `the client's bar stops at ${pct(shown)}`;
    return {
      text: `Weights add up to ${pct(allocated)}, but ${pct(allocated - shown)} is on hidden phases, so ${outcome}.`,
      warn: true,
    };
  }
  if (allocated === 100) {
    return {
      text: "Weights add up to 100%. The bar reaches 100 when the plan does.",
      warn: false,
    };
  }
  return {
    text:
      allocated < 100
        ? `Weights add up to ${pct(allocated)}, so ${pct(100 - allocated)} of the project is unallocated and this plan can only ever reach ${pct(allocated)}.`
        : `Weights add up to ${pct(allocated)}, past a whole project. Every phase is scaled down to fit, so each one moves the bar less than its number says.`,
    warn: true,
  };
}

/**
 * The plan, with its weights adding up (or not) in plain sight.
 *
 * ── Why the allocation line is always there ────────────────────────────────
 *
 * Weights are the one thing on this page whose mistakes are invisible from the
 * inside. Every row can look right while the plan as a whole adds up to 60%,
 * and the only symptom is a client's bar that stops at 60 the day everything
 * ships. So the total sits in the header, permanently, and says which way it is
 * out — this is the number the producer came to check even when they didn't
 * know it.
 */
export function MilestonesPanel({
  projectId,
  milestones,
  canEdit,
}: {
  projectId: string;
  milestones: ProjectMilestone[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  // Top level only, everywhere in this panel. A sub-phase's weight is a share
  // of ITS PARENT (0078 §1c), so folding both levels into one sum produces the
  // nonsense the client's bar never shows — five tracks and twenty weeks
  // "adding up to 600%".
  const tree = milestoneTree(milestones);
  const top = tree.map((node) => node.phase);
  const published = top.filter((m) => m.visible_to_client).length;
  const weights = weightNote(top);

  return (
    <Panel>
      <PanelHeader
        title="Phases the client sees"
        // Phone: the count stacks under the title (PanelHeader's summary) so
        // the title isn't squeezed beside it and the Add button.
        summary={
          <span className="font-mono text-xs md:hidden">
            {published}/{top.length} published
          </span>
        }
        action={
          <span className="flex items-center gap-3">
            <span className="font-mono text-xs text-faint max-md:hidden">
              {published}/{top.length} published
            </span>
            {canEdit && (
              <LinkButton
                href={`/work/projects/${projectId}/client/new-milestone`}
                variant="outline"
                size="sm"
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </LinkButton>
            )}
          </span>
        }
      />

      {top.length > 0 && (
        <p
          className={cn(
            "border-b border-line px-4 py-2.5 text-[calc(12px*var(--text-scale,1))]",
            weights.warn ? "text-amber" : "text-faint"
          )}
        >
          {weights.text}
        </p>
      )}

      {top.length === 0 ? (
        <p className="px-4 py-6 text-[calc(13px*var(--text-scale,1))] text-faint">
          Nothing published yet. Until there is, the client&apos;s Progress page
          tells them the plan hasn&apos;t been shared and points them at their
          input pack.
        </p>
      ) : (
        <ul>
          {tree.map(({ phase, steps }, index) => (
            <li key={phase.id}>
              <ul>
                <Row
                  hidden={!phase.visible_to_client}
                  open={openId === phase.id}
                  onToggle={() =>
                    setOpenId((current) => (current === phase.id ? null : phase.id))
                  }
                  summary={
                    <>
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="min-w-0 truncate text-[calc(13px*var(--text-scale,1))] text-ink">
                          {phase.title}
                        </span>
                        {Number(phase.weight) > 0 && (
                          <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs tabular-nums text-muted">
                            {pct(phase.weight)} of the build
                          </span>
                        )}
                        {steps.length > 0 && (
                          <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs tabular-nums text-faint">
                            {steps.filter((s) => s.status === "done").length}/
                            {steps.length} steps
                          </span>
                        )}
                      </span>
                      <span className="block truncate font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint">
                        {MILESTONE_STATUS_LABELS[phase.status]}
                        {` · ${pct(phase.completion)} done`}
                        {steps.length > 0 && " · rolled up"}
                        {phase.target_on && ` · target ${phase.target_on}`}
                        {phase.done_on && ` · done ${phase.done_on}`}
                      </span>
                    </>
                  }
                >
                  <MilestoneEditor
                    projectId={projectId}
                    milestone={phase}
                    rolledUp={steps.length > 0}
                    first={index === 0}
                    last={index === tree.length - 1}
                    canEdit={canEdit}
                    onDone={() => setOpenId(null)}
                  />
                </Row>
              </ul>

              {/* Sub-phases. Indented and rule-marked rather than merely
                  smaller, so the level is legible at a glance instead of being
                  inferred from type size. */}
              {steps.length > 0 && (
                <ul className="ms-4 border-s border-line ps-1">
                  {steps.map((step, stepIndex) => (
                    <Row
                      key={step.id}
                      hidden={!step.visible_to_client || !phase.visible_to_client}
                      open={openId === step.id}
                      onToggle={() =>
                        setOpenId((current) => (current === step.id ? null : step.id))
                      }
                      summary={
                        <>
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="min-w-0 truncate text-[calc(12px*var(--text-scale,1))] text-muted">
                              {step.title}
                            </span>
                            {Number(step.weight) > 0 && (
                              <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs tabular-nums text-faint">
                                {pct(step.weight)} of this phase
                              </span>
                            )}
                          </span>
                          <span className="block truncate font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint">
                            {MILESTONE_STATUS_LABELS[step.status]}
                            {` · ${pct(step.completion)} done`}
                            {step.target_on && ` · target ${step.target_on}`}
                          </span>
                        </>
                      }
                    >
                      <MilestoneEditor
                        projectId={projectId}
                        milestone={step}
                        first={stepIndex === 0}
                        last={stepIndex === steps.length - 1}
                        canEdit={canEdit}
                        onDone={() => setOpenId(null)}
                      />
                    </Row>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

    </Panel>
  );
}

/* ── Invoices ─────────────────────────────────────────────────────────────── */

function InvoiceEditor({
  projectId,
  invoice,
  canEdit,
  onDone,
}: {
  projectId: string;
  invoice: ProjectInvoice;
  canEdit: boolean;
  onDone: () => void;
}) {
  const { run, pending } = useAction();
  const [number, setNumber] = useState(invoice.number);
  const [title, setTitle] = useState(invoice.title ?? "");
  const [amount, setAmount] = useState(String(invoice.amount));
  const [currency, setCurrency] = useState<string>(invoice.currency);
  const [status, setStatus] = useState<string>(invoice.status);
  const [issuedOn, setIssuedOn] = useState(invoice.issued_on);
  const [dueOn, setDueOn] = useState(invoice.due_on ?? "");
  const [paidOn, setPaidOn] = useState(invoice.paid_on ?? "");
  const [note, setNote] = useState(invoice.note ?? "");

  return (
    <fieldset disabled={!canEdit} className="grid min-w-0 gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={LABEL} htmlFor={`i-number-${invoice.id}`}>
            Number
          </label>
          <Input
            id={`i-number-${invoice.id}`}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            maxLength={40}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`i-title-${invoice.id}`}>
            What it is for
          </label>
          <Input
            id={`i-title-${invoice.id}`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
          />
        </div>

        <div>
          <span className={LABEL}>Amount</span>
          <NumberInput
            name={`i-amount-${invoice.id}`}
            defaultValue={amount}
            onValueChange={setAmount}
          />
        </div>
        <div>
          <span className={LABEL}>Currency</span>
          <Dropdown
            options={CURRENCY_OPTIONS}
            value={currency}
            onChange={setCurrency}
            searchThreshold={0}
          />
        </div>

        <div>
          <span className={LABEL}>Status</span>
          <Dropdown
            options={INVOICE_OPTIONS}
            value={status}
            onChange={setStatus}
            searchThreshold={0}
          />
        </div>
        <div>
          <span className={LABEL}>Issued</span>
          <DatePicker
            name={`i-issued-${invoice.id}`}
            defaultValue={issuedOn}
            onChange={setIssuedOn}
          />
        </div>

        <div>
          <span className={LABEL}>Due</span>
          <DatePicker
            name={`i-due-${invoice.id}`}
            defaultValue={dueOn}
            onChange={setDueOn}
          />
        </div>
        {status === "paid" && (
          <div>
            <span className={LABEL}>Paid on</span>
            <DatePicker
              name={`i-paid-${invoice.id}`}
              defaultValue={paidOn}
              onChange={setPaidOn}
            />
          </div>
        )}

        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`i-note-${invoice.id}`}>
            Note: shown to the client verbatim
          </label>
          <Textarea
            id={`i-note-${invoice.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            placeholder="A payment reference, or what a part-payment covered."
          />
        </div>
      </div>

      {status === "draft" && (
        <p className="text-[calc(13px*var(--text-scale,1))] text-amber">
          Drafts are invisible to the client. Set it to Sent when it has actually
          gone out.
        </p>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateInvoice(projectId, invoice.id, {
                    number,
                    title,
                    amount,
                    currency,
                    status,
                    issued_on: issuedOn,
                    due_on: dueOn,
                    paid_on: paidOn,
                    note,
                  }),
                { success: "Saved.", onSuccess: onDone }
              )
            }
          >
            Save
          </Button>

          {/* One secondary action, so no ⋯ here: ConfirmButton already asks
              through a confirm sheet on touch. */}
          <ConfirmButton
            size="sm"
            className="ml-auto"
            disabled={pending}
            sheetTitle={`Delete invoice “${invoice.number}”?`}
            sheetMessage="The client stops seeing it straight away."
            onConfirm={() =>
              run(() => deleteInvoice(projectId, invoice.id), {
                success: "Invoice removed.",
                onSuccess: onDone,
              })
            }
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </ConfirmButton>
        </div>
      )}
    </fieldset>
  );
}


export function InvoicesPanel({
  projectId,
  invoices,
  canEdit,
}: {
  projectId: string;
  invoices: ProjectInvoice[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const drafts = invoices.filter((invoice) => invoice.status === "draft").length;

  return (
    <Panel>
      <PanelHeader
        title="Invoices"
        // Phone: the count stacks under the title (PanelHeader's summary) so
        // the title isn't squeezed beside it and the Add button.
        summary={
          <span className="font-mono text-xs md:hidden">
            {invoices.length} total{drafts > 0 && ` · ${drafts} draft`}
          </span>
        }
        action={
          <span className="flex items-center gap-3">
            <span className="font-mono text-xs text-faint max-md:hidden">
              {invoices.length} total{drafts > 0 && ` · ${drafts} draft`}
            </span>
            {canEdit && (
              <LinkButton
                href={`/work/projects/${projectId}/client/new-invoice`}
                variant="outline"
                size="sm"
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </LinkButton>
            )}
          </span>
        }
      />

      {invoices.length === 0 ? (
        <p className="px-4 py-6 text-[calc(13px*var(--text-scale,1))] text-faint">
          Nothing billed for this project. These rows are the client&apos;s
          statement. Kagu&apos;s own books stay in Management.
        </p>
      ) : (
        <ul>
          {invoices.map((invoice) => (
            <Row
              key={invoice.id}
              hidden={invoice.status === "draft"}
              open={openId === invoice.id}
              onToggle={() =>
                setOpenId((current) => (current === invoice.id ? null : invoice.id))
              }
              summary={
                <>
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-mono text-[calc(12px*var(--text-scale,1))] text-muted">
                      {invoice.number}
                    </span>
                    <span className="min-w-0 truncate text-[calc(13px*var(--text-scale,1))] text-ink">
                      {invoice.title ?? "—"}
                    </span>
                  </span>
                  <span className="block truncate font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint">
                    {formatMoney(invoice.amount, invoice.currency)} ·{" "}
                    {INVOICE_STATUS_LABELS[invoice.status]}
                    {invoice.due_on && ` · due ${invoice.due_on}`}
                  </span>
                </>
              }
            >
              <InvoiceEditor
                projectId={projectId}
                invoice={invoice}
                canEdit={canEdit}
                onDone={() => setOpenId(null)}
              />
            </Row>
          ))}
        </ul>
      )}

    </Panel>
  );
}

/* ── Links ────────────────────────────────────────────────────────────────── */

const LINK_KIND_OPTIONS = PROJECT_LINK_KINDS.map((kind) => ({
  value: kind,
  label: PROJECT_LINK_KIND_LABELS[kind],
  hint: PROJECT_LINK_KIND_HINTS[kind],
}));

/** The value the "no phase" option submits — see `asMilestoneId`. */
const NO_PHASE = "";

/**
 * The phases a link may be filed under, as dropdown options.
 *
 * Sub-phases are listed (under their phase's name) rather than excluded: a TestFlight build usually
 * belongs to "Booking end to end" and not to the whole mobile app, and a list
 * that only offered the four systems would make the producer file it a level
 * too high. Built from the tree so the order matches the panel above.
 */
function phaseOptions(milestones: ProjectMilestone[]) {
  const options = [{ value: NO_PHASE, label: "The whole project" }];
  for (const { phase, steps } of milestoneTree(milestones)) {
    options.push({ value: phase.id, label: phase.title });
    for (const step of steps) {
      // "Phase › Step": an indent glyph reads as noise in a native select or
      // sheet, and leading spaces collapse there.
      options.push({ value: step.id, label: `${phase.title} › ${step.title}` });
    }
  }
  return options;
}

function LinkEditor({
  projectId,
  link,
  phases,
  first,
  last,
  canEdit,
  onDone,
}: {
  projectId: string;
  link: ProjectLink;
  phases: { value: string; label: string }[];
  first: boolean;
  last: boolean;
  canEdit: boolean;
  onDone: () => void;
}) {
  const { run, pending } = useAction();
  const [label, setLabel] = useState(link.label);
  const [url, setUrl] = useState(link.url);
  const [kind, setKind] = useState<ProjectLinkKind>(link.kind);
  const [detail, setDetail] = useState(link.detail ?? "");
  const [milestoneId, setMilestoneId] = useState(link.milestone_id ?? NO_PHASE);
  const [visible, setVisible] = useState(link.visible_to_client);

  const openLink = (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[calc(12px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink",
        // Someone who can edit has it in the row's ⋯ menu on touch.
        canEdit ? "touch:hidden" : "justify-self-start touch:min-h-11"
      )}
    >
      <ExternalLink className="size-3.5" aria-hidden />
      Open it
    </a>
  );

  return (
    <fieldset disabled={!canEdit} className="grid min-w-0 gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`l-label-${link.id}`}>
            Name: what the client sees
          </label>
          <Input
            id={`l-label-${link.id}`}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={120}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`l-url-${link.id}`}>
            Address
          </label>
          {/* type="url" only for the keyboard it summons on a phone. The
              validation that matters is `urlOf` in the action and the check
              constraint behind it — a browser hint is not a security control. */}
          <Input
            id={`l-url-${link.id}`}
            type="url"
            inputMode="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            maxLength={2000}
            placeholder="https://…"
          />
        </div>

        <div>
          <span className={LABEL}>Kind</span>
          <Dropdown
            options={LINK_KIND_OPTIONS}
            value={kind}
            onChange={(value) => setKind(value as ProjectLinkKind)}
            searchThreshold={0}
          />
        </div>

        <div>
          <span className={LABEL}>Belongs to</span>
          <Dropdown
            options={phases}
            value={milestoneId}
            onChange={setMilestoneId}
            placeholder="The whole project"
          />
        </div>

        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`l-detail-${link.id}`}>
            Detail: the client reads this verbatim
          </label>
          <Textarea
            id={`l-detail-${link.id}`}
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            maxLength={2000}
            placeholder="What they need to know before opening it: install TestFlight first, send us the Apple ID you want on the invite, the site rebuilds every night."
          />
        </div>
      </div>

      <Checkbox
        checked={visible}
        onChange={(event) => setVisible(event.target.checked)}
        label="Visible to the client"
      />

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateProjectLink(projectId, link.id, {
                    label,
                    url,
                    kind,
                    detail,
                    milestone_id: milestoneId,
                    visible_to_client: visible,
                  }),
                { success: "Saved.", onSuccess: onDone }
              )
            }
          >
            Save
          </Button>

          {/* Opens the thing itself. The one check nobody performs unless it is
              one click away — and a dead preview URL on a client's portal is a
              worse look than no link at all. */}
          {openLink}

          <Button
            variant="ghost"
            size="sm"
            className="touch:hidden"
            disabled={pending || first}
            aria-label="Move up"
            onClick={() => run(() => moveProjectLink(projectId, link.id, "up"))}
          >
            <ChevronUp className="size-3.5" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="touch:hidden"
            disabled={pending || last}
            aria-label="Move down"
            onClick={() => run(() => moveProjectLink(projectId, link.id, "down"))}
          >
            <ChevronDown className="size-3.5" aria-hidden />
          </Button>

          <ConfirmButton
            size="sm"
            className="ml-auto touch:hidden"
            disabled={pending}
            sheetTitle={`Delete “${link.label}”?`}
            sheetMessage="The client stops seeing it straight away."
            onConfirm={() =>
              run(() => deleteProjectLink(projectId, link.id), {
                success: "Link removed.",
                onSuccess: onDone,
              })
            }
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </ConfirmButton>

          <TouchRowActions
            title={link.label}
            pending={pending}
            openUrl={link.url}
            onMove={(direction) => run(() => moveProjectLink(projectId, link.id, direction))}
            first={first}
            last={last}
            deleteTitle={`Delete “${link.label}”?`}
            deleteMessage="The client stops seeing it straight away."
            onDelete={() =>
              run(() => deleteProjectLink(projectId, link.id), {
                success: "Link removed.",
                onSuccess: onDone,
              })
            }
          />
        </div>
      )}
      {!canEdit && openLink}
    </fieldset>
  );
}

/**
 * What the client can go and open (0082).
 *
 * ── Why this panel is on the client page and not on the project ────────────
 *
 * The repo url, the Supabase dashboard and the deploy hook live on the project,
 * in `project_secrets` and the notes, and they are addressed to colleagues.
 * These are addressed to a customer: the same staging URL is a different object
 * depending on who is being handed it, and the sentence you write under it
 * changes completely. Keeping them apart is what stops the second kind
 * accidentally becoming the first.
 *
 * The eye/eye-off marker down the left is the same one the phases and invoices
 * carry, and means the same thing — a link is hidden until somebody decides it
 * is worth opening.
 */
export function LinksPanel({
  projectId,
  links,
  milestones,
  canEdit,
}: {
  projectId: string;
  links: ProjectLink[];
  /** For the "belongs to" dropdown and for naming a link's phase in the list. */
  milestones: ProjectMilestone[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const phases = phaseOptions(milestones);
  const titles = new Map(milestones.map((m) => [m.id, m.title]));
  const published = links.filter((link) => link.visible_to_client).length;

  return (
    <Panel>
      <PanelHeader
        title="Links the client can open"
        // Phone: the count stacks under the title (PanelHeader's summary) so
        // the title isn't squeezed beside it and the Add button.
        summary={
          <span className="font-mono text-xs md:hidden">
            {published}/{links.length} published
          </span>
        }
        action={
          <span className="flex items-center gap-3">
            <span className="font-mono text-xs text-faint max-md:hidden">
              {published}/{links.length} published
            </span>
            {canEdit && (
              <LinkButton
                href={`/work/projects/${projectId}/client/new-link`}
                variant="outline"
                size="sm"
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </LinkButton>
            )}
          </span>
        }
      />

      {links.length === 0 ? (
        <p className="px-4 py-6 text-[calc(13px*var(--text-scale,1))] text-faint">
          Nothing to look at yet. This is where the staging site, the TestFlight
          invite and the design board go: the things that otherwise get pasted
          into a chat and lost. Anything here shows up on the client&apos;s
          dashboard and Progress page.
        </p>
      ) : (
        <ul>
          {links.map((link, index) => {
            const phaseTitle = link.milestone_id
              ? (titles.get(link.milestone_id) ?? null)
              : null;
            return (
              <Row
                key={link.id}
                hidden={!link.visible_to_client}
                open={openId === link.id}
                onToggle={() =>
                  setOpenId((current) => (current === link.id ? null : link.id))
                }
                summary={
                  <>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="min-w-0 truncate text-[calc(13px*var(--text-scale,1))] text-ink">
                        {link.label}
                      </span>
                      <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs text-muted">
                        {PROJECT_LINK_KIND_LABELS[link.kind]}
                      </span>
                    </span>
                    {/* The address in full rather than the host: this is the
                        page where somebody checks whether it is the right one,
                        and `truncate` keeps a long one from widening the row. */}
                    <span className="block truncate font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs text-faint">
                      {link.url}
                      {phaseTitle && ` · ${phaseTitle}`}
                    </span>
                  </>
                }
              >
                <LinkEditor
                  projectId={projectId}
                  link={link}
                  phases={phases}
                  first={index === 0}
                  last={index === links.length - 1}
                  canEdit={canEdit}
                  onDone={() => setOpenId(null)}
                />
              </Row>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
