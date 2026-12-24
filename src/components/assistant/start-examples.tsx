"use client";

/** `send` is a whole question and goes at once. `start` needs a name and a message first, so it only fills the box. */
type Example = { label: string; send: string } | { label: string; start: string };

/** Mail, WhatsApp and the calendar are Majed's own; the Mac refuses them to the other admins. */
const OWNER: Example[] = [
  { label: "What needs me today?", send: "What needs me today?" },
  { label: "Any new messages?", send: "Any new messages?" },
  { label: "What’s on tomorrow?", send: "What's on tomorrow?" },
];
const EVERY_ADMIN: Example[] = [{ label: "Who pushed what this week?", send: "Who pushed what this week?" }];
const OWNER_WRITES: Example[] = [
  { label: "Write a WhatsApp message…", start: "Tell " },
  { label: "Write an email…", start: "Email " },
];

export function StartExamples({ isOwner, onSend, onStart }: { isOwner: boolean; onSend: (text: string) => void; onStart: (text: string) => void }) {
  const examples = isOwner ? [...OWNER, ...EVERY_ADMIN, ...OWNER_WRITES] : EVERY_ADMIN;
  return (
    <ul className="mx-auto mt-6 max-w-sm divide-y divide-line border-y border-line text-left" aria-label="Example questions">
      {examples.map((e) => (
        <li key={e.label}>
          <button
            type="button"
            onClick={() => ("send" in e ? onSend(e.send) : onStart(e.start))}
            className="block w-full px-2 py-2.5 text-left text-[calc(15px*var(--text-scale,1))] text-muted touch:min-h-11 hover:bg-raised hover:text-ink active:bg-raised"
          >
            {e.label}
          </button>
        </li>
      ))}
    </ul>
  );
}
