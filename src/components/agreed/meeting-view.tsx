"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCopy, Lock, LockOpen, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { Composer } from "@/components/agreed/composer";
import { DecisionRow } from "@/components/agreed/decision-row";
import { ItemSection, SectionTitle } from "@/components/agreed/item-row";
import { PeopleChips, PersonName } from "@/components/agreed/person";
import { PollCard } from "@/components/agreed/poll-card";
import { saveMeetingDetails, setMeetingClosed } from "@/lib/actions/agreed";
import { recapText } from "@/lib/agreed/logic";
import { canShare, haptic } from "@/lib/native-bridge";
import { useAction } from "@/lib/use-action";
import { useIsTouch } from "@/lib/use-touch";

import type {
  TeamDecision,
  TeamItem,
  TeamMeeting,
  TeamPerson,
  TeamPoll,
} from "@/lib/agreed/types";

export function MeetingView({
  meeting,
  decisions,
  replacements,
  replaced,
  items,
  polls,
  people,
  me,
  today,
}: {
  meeting: TeamMeeting;
  decisions: TeamDecision[];
  /** Old decision id → the one that replaced it, from any meeting. */
  replacements: Record<string, TeamDecision>;
  /** Decision id → the one it replaced. */
  replaced: Record<string, TeamDecision>;
  items: TeamItem[];
  polls: TeamPoll[];
  people: TeamPerson[];
  me: string;
  today: string;
}) {
  const { run, pending } = useAction();
  const [recap, setRecap] = useState(false);
  const [editing, setEditing] = useState(false);
  const open = !meeting.closed_at;
  const empty = decisions.length + items.length + polls.length === 0;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={open ? "outline" : "primary"} onClick={() => setRecap(true)}>
          <ClipboardCopy className="size-4" aria-hidden />
          Recap
        </Button>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            run(() => setMeetingClosed(meeting.id, open), {
              success: open ? "Meeting closed." : "Meeting opened again.",
              // The recap is what comes next after hanging up.
              onSuccess: () => open && setRecap(true),
            })
          }
        >
          {open ? <Lock className="size-4" aria-hidden /> : <LockOpen className="size-4" aria-hidden />}
          {open ? "Close meeting" : "Open again"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(!editing)} aria-expanded={editing}>
          <Pencil className="size-4" aria-hidden />
          Details
        </Button>
      </div>

      {editing ? (
        <DetailsForm meeting={meeting} people={people} onClose={() => setEditing(false)} />
      ) : (
        meeting.attendees.length > 0 && (
          <p className="mb-6 flex flex-wrap gap-x-2 text-[calc(13px*var(--text-scale,1))]">
            <span className="text-faint">On the call</span>
            {meeting.attendees.map((id) => (
              <PersonName key={id} id={id} people={people} me={me} />
            ))}
          </p>
        )
      )}

      <div className="space-y-8">
        {empty && (
          <EmptyState
            icon={ClipboardCopy}
            title={open ? "Nothing written down yet" : "Nothing was written down"}
            hint={open ? "Type below and press Enter. Decisions, to-dos and votes all go in the same box." : undefined}
          />
        )}
        {decisions.length > 0 && (
          <section>
            <SectionTitle count={decisions.length}>Decisions</SectionTitle>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {decisions.map((d) => (
                <DecisionRow
                  key={d.id}
                  decision={d}
                  replacedBy={replacements[d.id]}
                  replaces={replaced[d.id]}
                  me={me}
                  meetingOpen={open}
                  showWhere={false}
                />
              ))}
            </ul>
          </section>
        )}
        <ItemSection title="To-dos" items={items} me={me} people={people} today={today} />
        {polls.length > 0 && (
          <section>
            <SectionTitle count={polls.length}>Votes</SectionTitle>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {polls.map((p) => (
                <PollCard key={p.id} poll={p} me={me} people={people} />
              ))}
            </ul>
          </section>
        )}
        {(open || meeting.notes) && <Notes meeting={meeting} />}
      </div>

      {open && <Composer meetingId={meeting.id} people={people} me={me} today={today} docked />}
      <RecapSheet
        open={recap}
        onClose={() => setRecap(false)}
        text={recapText({ meeting, decisions: decisions.filter((d) => !replacements[d.id]), items, polls, people })}
      />
    </>
  );
}

function DetailsForm({
  meeting,
  people,
  onClose,
}: {
  meeting: TeamMeeting;
  people: TeamPerson[];
  onClose: () => void;
}) {
  const { run, pending } = useAction();
  const [title, setTitle] = useState(meeting.title);
  const [heldOn, setHeldOn] = useState(meeting.held_on);
  const [attendees, setAttendees] = useState(meeting.attendees);
  return (
    <form
      className="mb-8 max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveMeetingDetails(meeting.id, { title, heldOn, attendees }), {
          onSuccess: onClose,
          success: "Saved.",
        });
      }}
    >
      <Field label="Title" htmlFor="m-title">
        <Input id="m-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Day" htmlFor="m-day">
        <DatePicker id="m-day" name="held_on" value={heldOn} onChange={(d) => d && setHeldOn(d)} className="w-48" />
      </Field>
      <Field label="On the call">
        <PeopleChips
          people={people}
          value={attendees}
          onToggle={(id) =>
            setAttendees(attendees.includes(id) ? attendees.filter((a) => a !== id) : [...attendees, id])
          }
          label="On the call"
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={pending || !title.trim()}>
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Free notes for whatever is neither a decision nor a to-do. Saved when you
    leave the box; a teammate's newer text only replaces an untouched draft. */
function Notes({ meeting }: { meeting: TeamMeeting }) {
  const { run, pending } = useAction();
  const saved = meeting.notes ?? "";
  const [text, setText] = useState(saved);
  const [base, setBase] = useState(saved);
  if (base !== saved) {
    if (text === base) setText(saved);
    setBase(saved);
  }
  const dirty = text !== saved;
  return (
    <section>
      <SectionTitle>Notes</SectionTitle>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => dirty && run(() => saveMeetingDetails(meeting.id, { notes: text }))}
        maxLength={20000}
        rows={4}
        placeholder="Anything else worth keeping"
        aria-label="Meeting notes"
        className="[field-sizing:content]"
      />
      <p aria-live="polite" className="mt-1 h-5 text-[calc(13px*var(--text-scale,1))] text-faint">
        {pending ? "Saving…" : dirty ? "Saves when you leave the box" : ""}
      </p>
    </section>
  );
}

function RecapSheet({ open, onClose, text }: { open: boolean; onClose: () => void; text: string }) {
  const { toast } = useAction();
  const touch = useIsTouch();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      haptic("success");
      toast.success("Copied. Paste it into WhatsApp.");
      onClose();
    } catch {
      toast.error("Copying was blocked. Select the text and copy it yourself.");
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Recap"
      footer={
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1 touch:min-h-[50px]" onClick={copy}>
            Copy
          </Button>
          {touch && canShare() && typeof navigator !== "undefined" && "share" in navigator && (
            <Button
              className="flex-1 touch:min-h-[50px]"
              onClick={() => navigator.share({ text }).catch(() => {})}
            >
              Share
            </Button>
          )}
        </div>
      }
    >
      <pre className="select-text whitespace-pre-wrap break-words pb-2 font-sans text-[calc(14px*var(--text-scale,1))] leading-relaxed text-ink">
        {text}
      </pre>
    </Sheet>
  );
}

/** One tap opens today's meeting with everyone on it; details can wait. */
export function OpenMeetingButton({ people, title }: { people: string[]; title?: string }) {
  const { run, pending, toast } = useAction();
  const router = useRouter();
  return (
    <Button
      variant="primary"
      disabled={pending}
      onClick={() =>
        run(async () => {
          const { openMeeting } = await import("@/lib/actions/agreed");
          const res = await openMeeting({ title: title ?? "", attendees: people });
          if (res.ok) router.push(`/agreed/meetings/${res.id}`);
          else toast.error(res.message);
          return res.ok ? { ok: true, message: "" } : null;
        })
      }
    >
      {pending ? "Opening…" : "Open a meeting"}
    </Button>
  );
}

