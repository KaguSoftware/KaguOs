"use client";

import { useState } from "react";
import { Check, Flag, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import { DateField } from "@/components/agreed/date-field";
import { PersonName } from "@/components/agreed/person";
import {
  confirmItem,
  editItem,
  finishItem,
  removeAgreed,
  settleDate,
  suggestDate,
} from "@/lib/actions/agreed";
import { dueLabel, isLate } from "@/lib/agreed/logic";
import { haptic } from "@/lib/native-bridge";
import { useAction } from "@/lib/use-action";
import { cn, formatDate } from "@/lib/utils";
import type { TeamItem, TeamPerson } from "@/lib/agreed/types";

const T13 = "text-[calc(13px*var(--text-scale,1))]";

/**
 * One promise: a to-do or a project's goal. The same row everywhere, so "late",
 * "not confirmed yet" and "wants another date" look the same on every screen.
 */
export function ItemRow({
  item,
  me,
  people,
  today,
  showOwner = true,
  projectName,
}: {
  item: TeamItem;
  me: string;
  people: TeamPerson[];
  today: string;
  showOwner?: boolean;
  projectName?: string;
}) {
  const { run, pending } = useAction();
  const [mode, setMode] = useState<"view" | "suggest" | "edit">("view");
  const [confirming, setConfirming] = useState(false);

  // Ticking answers at once; the server's row replaces this when it arrives.
  const [done, setDone] = useState(!!item.done_at);
  const [reply, setReply] = useState(item.reply);
  const [seen, setSeen] = useState(item);
  if (seen !== item) {
    setSeen(item);
    setDone(!!item.done_at);
    setReply(item.reply);
  }

  const mine = item.owner_id === me;
  const giver = item.given_by === me;
  const late = !done && isLate(item, today);

  function toggle(next: boolean) {
    haptic(next ? "success" : "light");
    run(() => finishItem(item.id, next), {
      optimistic: () => setDone(next),
      rollback: () => setDone(!next),
    });
  }

  const actions: SheetAction[] = [];
  if (!done && (giver || mine))
    actions.push({ label: "Edit", icon: <Pencil />, onSelect: () => setMode("edit") });
  if (giver)
    actions.push({
      label: "Remove",
      icon: <Trash2 />,
      destructive: true,
      onSelect: () => setConfirming(true),
    });

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="flex h-6 shrink-0 items-center">
          {mine ? (
            <Checkbox
              checked={done}
              disabled={pending}
              onChange={(e) => toggle(e.currentTarget.checked)}
              aria-label={`Done: ${item.title}`}
              className="touch:min-h-0"
            />
          ) : (
            // Only the owner can finish it, so for everyone else this is a sign, not a control.
            <span
              role="img"
              aria-label={done ? "Done" : "Not done"}
              className={cn(
                "grid size-4 place-items-center rounded-full border",
                done ? "border-primary/40 bg-primary/15 text-primary-dim" : "border-line-strong"
              )}
            >
              {done && <Check className="size-3" aria-hidden />}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "break-words text-[calc(15px*var(--text-scale,1))] leading-6",
              done ? "text-faint line-through" : "text-ink"
            )}
          >
            {item.kind === "goal" && (
              <Flag className="me-1.5 inline size-3.5 align-[-2px] text-faint" aria-label="Goal" />
            )}
            {item.title}
          </p>
          <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-muted", T13)}>
            {showOwner && <PersonName id={item.owner_id} people={people} me={me} />}
            {!done && (
              <span
                className={cn("tabular-nums", late && "font-medium text-danger")}
                title={formatDate(item.due_on)}
              >
                {dueLabel(item.due_on, today)}
              </span>
            )}
            {done && item.done_at && <span>Done {formatDate(item.done_at)}</span>}
            {projectName && <span className="text-faint">{projectName}</span>}
            {!done && !mine && reply === "waiting" && <Badge tone="amber">No yes yet</Badge>}
            {!done && reply === "suggested" && <Badge tone="amber">Date not agreed yet</Badge>}
          </p>
          {item.done_when ? (
            <p className={cn("mt-0.5 break-words text-faint", T13)}>Finished means: {item.done_when}</p>
          ) : (
            !done &&
            (giver || mine) &&
            mode === "view" && (
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={cn(
                  "relative mt-0.5 text-faint underline decoration-line-strong underline-offset-2 transition-colors duration-150 after:absolute after:-inset-2 after:content-[''] hover:text-ink",
                  T13
                )}
              >
                Say what finished means
              </button>
            )
          )}

          {!done && reply === "suggested" && item.suggested_on && mode === "view" && (
            <div className={cn("mt-2 text-muted", T13)}>
              <p>
                <PersonName id={item.owner_id} people={people} me={me} /> asked for{" "}
                <span className="text-ink">{formatDate(item.suggested_on)}</span>
                {item.suggested_note && <>: “{item.suggested_note}”</>}
                {!giver && ". The first date counts until it is settled."}
              </p>
              {giver && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={pending}
                    onClick={() => run(() => settleDate(item.id, true))}
                  >
                    Accept {formatDate(item.suggested_on)}
                  </Button>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => settleDate(item.id, false))}
                  >
                    Keep {formatDate(item.due_on)}
                  </Button>
                </div>
              )}
            </div>
          )}

          {!done && mine && reply === "waiting" && mode === "view" && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={pending}
                onClick={() => {
                  haptic("success");
                  run(() => confirmItem(item.id), {
                    optimistic: () => setReply("confirmed"),
                    rollback: () => setReply("waiting"),
                  });
                }}
              >
                Yes, by {formatDate(item.due_on)}
              </Button>
              <Button size="sm" onClick={() => setMode("suggest")}>
                Another date
              </Button>
            </div>
          )}

          {mode === "suggest" && (
            <SuggestForm item={item} today={today} onClose={() => setMode("view")} />
          )}
          {mode === "edit" && (
            <EditForm item={item} today={today} canMove={giver} onClose={() => setMode("view")} />
          )}
        </div>

        {actions.length > 0 && mode === "view" && (
          <MoreButton
            label={`Actions for ${item.title}`}
            title={item.title}
            actions={actions}
            className="-my-1 touch:-my-2.5"
          />
        )}
      </div>
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Remove “${item.title}”?`}
        message="It disappears for everyone. Use this for mistakes, not for finished work."
        confirmLabel="Remove"
        destructive
        onConfirm={() => run(() => removeAgreed("item", item.id), { success: "Removed." })}
      />
    </li>
  );
}

function SuggestForm({ item, today, onClose }: { item: TeamItem; today: string; onClose: () => void }) {
  const { run, pending } = useAction();
  const [date, setDate] = useState(item.due_on);
  const [note, setNote] = useState("");
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => suggestDate(item.id, date, note), { onSuccess: onClose, success: "Sent." });
      }}
    >
      <DateField value={date} onChange={setDate} today={today} label="Another date" />
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Why? (optional)"
        aria-label="Why another date"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending || date === item.due_on}>
          Suggest {formatDate(date)}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function EditForm({
  item,
  today,
  canMove,
  onClose,
}: {
  item: TeamItem;
  today: string;
  canMove: boolean;
  onClose: () => void;
}) {
  const { run, pending } = useAction();
  const [title, setTitle] = useState(item.title);
  const [doneWhen, setDoneWhen] = useState(item.done_when ?? "");
  const [due, setDue] = useState(item.due_on);
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => editItem(item.id, { title, doneWhen, dueOn: due }), { onSuccess: onClose });
      }}
    >
      <Field label="What" htmlFor={`t-${item.id}`}>
        <Input id={`t-${item.id}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
      </Field>
      <Field label="Finished means" htmlFor={`d-${item.id}`}>
        <Input
          id={`d-${item.id}`}
          value={doneWhen}
          onChange={(e) => setDoneWhen(e.target.value)}
          maxLength={500}
          placeholder="How we know it is done"
        />
      </Field>
      {canMove && (
        <Field label="By" hint={item.owner_id !== item.given_by ? "Moving the date asks for a new yes." : undefined}>
          <DateField value={due} onChange={setDue} today={today} label="Due date" />
        </Field>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending || !title.trim()}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** A titled list of rows, and nothing at all when it is empty. */
export function ItemSection({
  title,
  items,
  children,
  ...row
}: {
  title: string;
  items: TeamItem[];
  me: string;
  people: TeamPerson[];
  today: string;
  showOwner?: boolean;
  projectNames?: Record<string, string>;
  children?: React.ReactNode;
}) {
  const { projectNames, ...rest } = row;
  if (items.length === 0 && !children) return null;
  return (
    <section>
      <SectionTitle count={items.length || undefined}>{title}</SectionTitle>
      {items.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((i) => (
            <ItemRow
              key={i.id}
              item={i}
              projectName={i.project_id ? projectNames?.[i.project_id] : undefined}
              {...rest}
            />
          ))}
        </ul>
      ) : (
        children
      )}
    </section>
  );
}

export function SectionTitle({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h2 className="mb-2 flex items-baseline gap-2 text-[calc(15px*var(--text-scale,1))] font-semibold text-ink">
      {children}
      {count !== undefined && (
        <span className="font-mono text-[calc(12px*var(--text-scale,1))] font-normal tabular-nums text-faint">
          {count}
        </span>
      )}
    </h2>
  );
}
