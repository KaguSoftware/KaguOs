"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmSheet, MoreButton } from "@/components/ui/sheet";
import { castVote, closeVote, removeAgreed } from "@/lib/actions/agreed";
import { pollTally } from "@/lib/agreed/logic";
import { haptic } from "@/lib/native-bridge";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import type { TeamPerson, TeamPoll } from "@/lib/agreed/types";
import { PersonName } from "@/components/agreed/person";

/** A question, its options with who picked what, and how to settle it. */
export function PollCard({ poll, me, people }: { poll: TeamPoll; me: string; people: TeamPerson[] }) {
  const { run, pending } = useAction();
  const [confirming, setConfirming] = useState(false);
  const [votes, setVotes] = useState(poll.votes);
  const [seen, setSeen] = useState(poll);
  if (seen !== poll) {
    setSeen(poll);
    setVotes(poll.votes);
  }

  const open = !poll.closed_at;
  const { rows, leaders } = pollTally({ ...poll, votes });
  const missing = people.filter((p) => !votes.some((v) => v.user_id === p.id));

  function pick(optionId: string) {
    const before = votes;
    haptic("light");
    run(() => castVote(optionId), {
      optimistic: () =>
        setVotes([...before.filter((v) => v.user_id !== me), { user_id: me, option_id: optionId }]),
      rollback: () => setVotes(before),
    });
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 break-words text-[calc(15px*var(--text-scale,1))] leading-6 text-ink">
          {poll.question}
        </p>
        {!open && <Badge tone="faint">{poll.saved ? "Saved as a decision" : "Closed"}</Badge>}
        {open && poll.created_by === me && (
          <MoreButton
            label={`Actions for ${poll.question}`}
            title={poll.question}
            className="-my-1 touch:-my-2.5"
            actions={[
              { label: "Remove vote", icon: <Trash2 />, destructive: true, onSelect: () => setConfirming(true) },
            ]}
          />
        )}
      </div>

      <ul className="mt-2 space-y-1.5">
        {rows.map((o) => {
          const mine = o.voters.includes(me);
          const share = people.length > 0 ? (o.voters.length / people.length) * 100 : 0;
          const body = (
            <>
              <span
                aria-hidden
                className="absolute inset-y-0 start-0 bg-raised transition-[width] duration-300 ease-out motion-reduce:transition-none"
                style={{ width: `${share}%` }}
              />
              <span className="relative flex w-full items-center gap-2">
                <span className="grid size-4 shrink-0 place-items-center text-primary-dim">
                  {mine && <Check className="size-4" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1 break-words text-ink">{o.label}</span>
                <span className="flex flex-wrap justify-end gap-x-1.5 text-[calc(13px*var(--text-scale,1))]">
                  {o.voters.map((v) => (
                    <PersonName key={v} id={v} people={people} me={me} />
                  ))}
                </span>
                <span className="w-4 shrink-0 text-end font-mono text-[calc(13px*var(--text-scale,1))] tabular-nums text-muted">
                  {o.voters.length}
                </span>
              </span>
            </>
          );
          const box = cn(
            "relative flex min-h-9 w-full items-center overflow-hidden rounded-md border px-2.5 py-1.5 text-start text-[calc(14px*var(--text-scale,1))] touch:min-h-11",
            mine ? "border-line-strong" : "border-line"
          );
          return (
            <li key={o.id}>
              {open ? (
                <button
                  type="button"
                  aria-pressed={mine}
                  onClick={() => !mine && pick(o.id)}
                  className={cn(box, "chrome transition-colors duration-150 hover:border-line-strong")}
                >
                  {body}
                </button>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      {open && (
        <p className="mt-2 text-[calc(13px*var(--text-scale,1))] text-faint">
          {missing.length === 0
            ? "Everyone has voted."
            : `Waiting for ${missing.map((p) => (p.id === me ? "you" : p.name.split(" ")[0])).join(", ")}.`}
        </p>
      )}

      {!poll.saved && leaders.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {/* A tie has no result of its own: the team says which one it is. */}
          {leaders.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant={leaders.length === 1 ? "primary" : "outline"}
              disabled={pending}
              onClick={() => run(() => closeVote(poll.id, o.id), { success: "Saved as a decision." })}
            >
              {leaders.length === 1 ? "Save as decision" : `Decide: ${o.label}`}
            </Button>
          ))}
          {open && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => closeVote(poll.id))}>
              Close vote
            </Button>
          )}
        </div>
      )}
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Remove this vote?"
        message="The question and everyone's picks disappear."
        confirmLabel="Remove"
        destructive
        onConfirm={() => run(() => removeAgreed("poll", poll.id), { success: "Removed." })}
      />
    </li>
  );
}
