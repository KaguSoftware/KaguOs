"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh, type ChangePayload } from "@/lib/use-realtime-refresh";
import {
  doubtOthers,
  failLoad,
  NOTHING_HELD,
  OPEN_STATUSES,
  sortTallies,
  startLoad,
  takeChanges,
  takeSnapshot,
  toSummary,
  type CaseChange,
  type CaseSummary,
  type ProjectTally,
} from "@/components/testing/cases";
import { fetchCases, fetchTallies } from "@/components/testing/queries";

/** Changes patch the list below, so none is worth a reload of the page. */
const never = () => false;
/** One bulk reset is hundreds of events; they are applied together. */
const FLUSH_MS = 100;
/** The tabs' numbers for projects not opened yet are counted again this often at most. */
const RECOUNT_MS = 1000;

/**
 * Set once the list has moved past what the server sent. The router may keep
 * that older page and show it on the way back here, so the next mount asks for
 * a fresh one.
 */
let pageIsBehind = false;

/**
 * The checklist, one project at a time. The page brings the project it opens
 * on; `open` loads another and keeps it. Everything held stays current in
 * place: teammates' changes arrive by realtime, your own through `patch` and
 * `remove`. The page reloads only after a dropped connection (see
 * useRealtimeRefresh).
 */
export function useLiveCases({
  projectId,
  initial,
  tallies: initialTallies,
  showcase,
}: {
  /** The project `initial` belongs to. */
  projectId: string;
  initial: CaseSummary[];
  tallies: ProjectTally[];
  showcase: boolean;
}) {
  const router = useRouter();
  const [held, setHeld] = useState(() => takeSnapshot(NOTHING_HELD, projectId, initial));
  const [counted, setCounted] = useState(initialTallies);
  const [failed, setFailed] = useState<string | null>(null);

  // Fold a server refresh in during render, as the Debug board does.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setCounted(initialTallies);
    setHeld((prev) => doubtOthers(takeSnapshot(prev, projectId, initial), projectId));
  }

  useEffect(() => {
    if (!pageIsBehind) return;
    pageIsBehind = false;
    router.refresh();
  }, [router]);

  const waiting = useRef<CaseChange[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      for (const timer of [flushTimer, countTimer]) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
      }
    },
    []
  );

  // What the callbacks below need to know about the last render.
  const latest = useRef(held);
  useEffect(() => {
    latest.current = held;
  }, [held]);

  const recount = useCallback(() => {
    countTimer.current ??= setTimeout(() => {
      countTimer.current = null;
      // Numbers on other tabs: if this fails, the next change tries again.
      fetchTallies(createClient(), showcase).then(setCounted, () => {});
    }, RECOUNT_MS);
  }, [showcase]);

  const onChange = useCallback(
    (payload: ChangePayload) => {
      if (payload.eventType === "DELETE") {
        const id = payload.old.id as string;
        waiting.current.push({ id, row: null });
        // A delete says only which row, so one not held is another project's.
        if (!latest.current.cases.some((c) => c.id === id)) recount();
      } else {
        if (payload.new.is_demo !== showcase) return;
        const row = toSummary(payload.new);
        waiting.current.push({ id: row.id, row });
        if (!latest.current.projects.get(row.project_id)?.ready) recount();
      }
      pageIsBehind = true;
      flushTimer.current ??= setTimeout(() => {
        flushTimer.current = null;
        const changes = waiting.current;
        waiting.current = [];
        setHeld((prev) => takeChanges(prev, changes));
      }, FLUSH_MS);
    },
    [showcase, recount]
  );
  useRealtimeRefresh("test_cases", never, onChange);

  /** Have a project's checks here. Does nothing for one that is already current. */
  const open = useCallback(
    (id: string) => {
      if (latest.current.projects.get(id)?.current) return;
      latest.current = startLoad(latest.current, id);
      setHeld((prev) => startLoad(prev, id));
      setFailed((prev) => (prev === id ? null : prev));
      fetchCases(createClient(), id, showcase).then(
        (rows) => setHeld((prev) => takeSnapshot(prev, id, rows)),
        () => {
          setHeld((prev) => failLoad(prev, id));
          setFailed(id);
        }
      );
    },
    [showcase]
  );

  /**
   * Show a saved change without waiting for its realtime event. Skipped when
   * the event got here first: the row then already is what the server has.
   */
  const patch = useCallback((before: CaseSummary, fields: Partial<CaseSummary>) => {
    pageIsBehind = true;
    setHeld((prev) => ({
      ...prev,
      cases: prev.cases.map((c) =>
        c.id === before.id && c.updated_at === before.updated_at ? { ...c, ...fields } : c
      ),
    }));
  }, []);

  const remove = useCallback((id: string) => {
    pageIsBehind = true;
    setHeld((prev) => takeChanges(prev, [{ id, row: null }]));
  }, []);

  /** Counted from the checks where they are here, by the database where not. */
  const tallies = useMemo(() => {
    const here = new Map<string, { total: number; open: number }>();
    for (const [id, project] of held.projects) if (project.ready) here.set(id, { total: 0, open: 0 });
    for (const c of held.cases) {
      const tally = here.get(c.project_id);
      if (!tally) continue;
      tally.total += 1;
      if (OPEN_STATUSES.includes(c.status)) tally.open += 1;
    }
    return sortTallies(counted.map((project) => ({ ...project, ...here.get(project.id) })));
  }, [counted, held]);

  return {
    cases: held.cases,
    tallies,
    open,
    isReady: (id: string) => held.projects.get(id)?.ready ?? false,
    hasFailed: (id: string) => failed === id,
    patch,
    remove,
  };
}
