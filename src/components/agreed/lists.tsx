"use client";

import { useDeferredValue, useState } from "react";
import { BookOpenCheck, Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { DecisionForm, DecisionRow } from "@/components/agreed/decision-row";
import { decide } from "@/lib/actions/agreed";
import { replacedBy } from "@/lib/agreed/logic";
import { formatDate } from "@/lib/utils";
import type { TeamDecision, TeamMeeting } from "@/lib/agreed/types";

const PAGE = 40;

const norm = (s: string) => s.toLocaleLowerCase("tr").normalize("NFKD").replace(/\p{M}/gu, "");

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative mb-4 max-w-md">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
        className="ps-9"
      />
    </div>
  );
}

function More({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <div className="mt-4 text-center">
      <Button size="sm" onClick={onClick}>
        Show {Math.min(left, PAGE)} more
      </Button>
    </div>
  );
}

export type MeetingSummary = TeamMeeting & { decisions: number; items: number; haystack: string };

export function MeetingsList({ meetings }: { meetings: MeetingSummary[] }) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const q = norm(useDeferredValue(query).trim());
  const hits = q ? meetings.filter((m) => norm(m.haystack).includes(q)) : meetings;

  if (meetings.length === 0)
    return (
      <EmptyState
        icon={Users}
        title="No meetings yet"
        hint="Open one at the start of a call. Everything you add stays here."
      />
    );
  return (
    <>
      <SearchBox value={query} onChange={setQuery} label="Search meetings and what was said" />
      {hits.length === 0 ? (
        <EmptyState icon={Search} title={`Nothing matches “${query}”`} />
      ) : (
        <ListGroup>
          {hits.slice(0, shown).map((m) => (
            <ListCell
              key={m.id}
              href={`/agreed/meetings/${m.id}`}
              title={m.title}
              subtitle={[
                formatDate(m.held_on),
                m.decisions > 0 && `${m.decisions} decision${m.decisions === 1 ? "" : "s"}`,
                m.items > 0 && `${m.items} to-do${m.items === 1 ? "" : "s"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
              trailing={m.closed_at ? undefined : <Badge tone="green">Open now</Badge>}
            />
          ))}
        </ListGroup>
      )}
      <More left={hits.length - shown} onClick={() => setShown(shown + PAGE)} />
    </>
  );
}

export function DecisionsList({
  decisions,
  meetings,
  me,
}: {
  decisions: TeamDecision[];
  meetings: Record<string, { id: string; title: string; open: boolean }>;
  me: string;
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const q = norm(useDeferredValue(query).trim());
  const newer = replacedBy(decisions);
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const hits = q
    ? decisions.filter((d) =>
        norm(`${d.body} ${d.reason ?? ""} ${d.meeting_id ? (meetings[d.meeting_id]?.title ?? "") : ""}`).includes(q)
      )
    : decisions;

  return (
    <>
      <div className="mb-4">
        {adding ? (
          <div className="rounded-lg border border-line bg-surface px-4 pb-4 pt-1">
            <DecisionForm
              submitLabel="Add decision"
              onSubmit={(body, reason) => decide({ body, reason })}
              onClose={() => setAdding(false)}
            />
          </div>
        ) : (
          <Button size="sm" onClick={() => setAdding(true)}>
            Add a decision
          </Button>
        )}
      </div>
      {decisions.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title="Nothing decided yet"
          hint="Decisions you write down in a meeting end up here."
        />
      ) : (
        <>
          <SearchBox value={query} onChange={setQuery} label="Search decisions" />
          {hits.length === 0 ? (
            <EmptyState icon={Search} title={`Nothing matches “${query}”`} />
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {hits.slice(0, shown).map((d) => (
                <DecisionRow
                  key={d.id}
                  decision={d}
                  replacedBy={newer.get(d.id)}
                  replaces={d.replaces_id ? byId.get(d.replaces_id) : undefined}
                  meeting={d.meeting_id ? meetings[d.meeting_id] : undefined}
                  meetingOpen={d.meeting_id ? meetings[d.meeting_id]?.open : false}
                  me={me}
                />
              ))}
            </ul>
          )}
          <More left={hits.length - shown} onClick={() => setShown(shown + PAGE)} />
        </>
      )}
    </>
  );
}
