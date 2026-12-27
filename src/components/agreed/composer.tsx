"use client";

import { useRef, useState } from "react";
import { Plus, SendHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { DateField } from "@/components/agreed/date-field";
import { PeopleChips } from "@/components/agreed/person";
import { useGlobalKeyboardInset } from "@/components/assistant/use-keyboard-inset";
import { askVote, decide, giveItem } from "@/lib/actions/agreed";
import { haptic } from "@/lib/native-bridge";
import { useAction } from "@/lib/use-action";
import { addDays, cn } from "@/lib/utils";
import type { TeamPerson } from "@/lib/agreed/types";

type Kind = "decision" | "todo" | "vote";

const KINDS = [
  { key: "decision", label: "Decision" },
  { key: "todo", label: "To-do" },
  { key: "vote", label: "Vote" },
] as const;

const PLACEHOLDER: Record<Kind, string> = {
  decision: "What did we decide?",
  todo: "What has to be done?",
  vote: "What are we voting on?",
};

/**
 * The live-call input: type, Enter, and it is ready for the next one. Focus
 * never leaves the box, and the owner and date stay on the last choice, since
 * people hand out several things in a row.
 *
 * Inline, not a full-screen create form (DESIGN.md's rule elsewhere): during a
 * call the list you are adding to has to stay in sight.
 */
export function Composer({
  meetingId,
  people,
  me,
  today,
  kinds = ["decision", "todo", "vote"],
  docked = false,
}: {
  meetingId: string | null;
  people: TeamPerson[];
  me: string;
  today: string;
  kinds?: Kind[];
  /** Pinned to the bottom of the screen (the live meeting). */
  docked?: boolean;
}) {
  useGlobalKeyboardInset();
  const { run, pending, toast } = useAction();
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [text, setText] = useState("");
  const [extra, setExtra] = useState("");
  const [owner, setOwner] = useState(me);
  const [due, setDue] = useState(addDays(today, 7));
  const [options, setOptions] = useState(["Yes", "No"]);
  const box = useRef<HTMLInputElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const title = text.trim();
    if (!title || pending) return;
    const kept = { text, extra, options };
    const filled = options.map((o) => o.trim()).filter(Boolean);
    if (kind === "vote" && new Set(filled.map((o) => o.toLowerCase())).size < 2) {
      toast.error("A vote needs at least two different options.");
      return;
    }
    haptic("light");
    box.current?.focus();
    run(
      () =>
        kind === "decision"
          ? decide({ body: title, reason: extra, meetingId })
          : kind === "todo"
            ? giveItem({ title, ownerId: owner, dueOn: due, doneWhen: extra, meetingId })
            : askVote({ question: title, options: filled, meetingId }),
      {
        optimistic: () => {
          setText("");
          setExtra("");
          if (kind === "vote") setOptions(["Yes", "No"]);
        },
        // Never lose what someone typed while people were talking. If they
        // have already started the next one, leave that alone.
        rollback: () => {
          setText((now) => now || kept.text);
          setExtra((now) => now || kept.extra);
          setOptions(kept.options);
        },
      }
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Add to this meeting"
      className={cn(
        "space-y-2.5",
        docked
          ? "sticky bottom-[calc(var(--kb,0px)+var(--tabbar-h,0px))] z-[16] -mx-4 mt-8 border-t border-line bg-bg px-4 pb-3 pt-3 md:mx-0 md:px-0 md:pb-5"
          : "rounded-lg border border-line bg-surface p-3"
      )}
    >
      {kinds.length > 1 && (
        <Segmented
          size="sm"
          label="What to add"
          options={KINDS.filter((k) => kinds.includes(k.key))}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setExtra("");
            box.current?.focus();
          }}
        />
      )}
      <div className="flex items-center gap-2">
        <Input
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={kind === "decision" ? 1000 : 300}
          placeholder={PLACEHOLDER[kind]}
          aria-label={PLACEHOLDER[kind]}
          autoComplete="off"
          enterKeyHint="send"
          className="min-w-0 flex-1"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!text.trim() || pending}
          aria-label="Add"
          className="shrink-0 touch:size-11"
        >
          <SendHorizontal className="size-4" aria-hidden />
        </Button>
      </div>

      {kind === "vote" ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {options.map((o, i) => (
            <span key={i} className="relative">
              <Input
                value={o}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
                maxLength={200}
                aria-label={`Option ${i + 1}`}
                placeholder={`Option ${i + 1}`}
                className={cn("w-32", options.length > 2 && "pe-8")}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => setOptions(options.filter((_, j) => j !== i))}
                  className="absolute inset-y-0 end-0 grid w-8 place-items-center text-faint transition-colors duration-150 hover:text-ink"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </span>
          ))}
          {options.length < 8 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setOptions([...options, ""])}>
              <Plus className="size-3.5" aria-hidden />
              Option
            </Button>
          )}
        </div>
      ) : (
        <Input
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          maxLength={kind === "decision" ? 300 : 500}
          placeholder={kind === "decision" ? "Why, in one line (optional)" : "Finished means… (optional)"}
          aria-label={kind === "decision" ? "Why" : "Finished means"}
          autoComplete="off"
          enterKeyHint="send"
        />
      )}
      {kind === "todo" && (
        <>
          <PeopleChips people={people} value={[owner]} onToggle={setOwner} label="Who does it" />
          <DateField value={due} onChange={setDue} today={today} label="Due date" />
        </>
      )}
    </form>
  );
}
