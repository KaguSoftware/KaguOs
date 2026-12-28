"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { mergeSnapshot, type GoneRows } from "@/lib/merge-snapshot";
import { useRealtimeRefresh, type ChangePayload } from "@/lib/use-realtime-refresh";
import {
  applyChanges,
  toSummary,
  type CaseChange,
  type CaseSummary,
} from "@/components/testing/cases";

const updatedAt = (row: CaseSummary) => row.updated_at;
/** Changes patch the list below, so none is worth a reload of every check. */
const never = () => false;
/** One bulk reset is hundreds of events; they are applied together. */
const FLUSH_MS = 100;

/**
 * Set once the list has moved past what the server sent. The router may keep
 * that older page and show it on the way back here, so the next mount asks for
 * a fresh one.
 */
let pageIsBehind = false;

/**
 * The checklist, kept current in place: teammates' changes arrive by realtime,
 * your own through `patch` and `remove`. The page reloads only after a dropped
 * connection (see useRealtimeRefresh).
 */
export function useLiveCases(initial: CaseSummary[], showcase: boolean) {
  const router = useRouter();
  const [cases, setCases] = useState(initial);
  const [gone, setGone] = useState<GoneRows>(() => new Map());

  // Fold a server refresh in during render, as the Debug board does.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setCases((local) =>
      mergeSnapshot({ local, previous: seen, snapshot: initial, version: updatedAt, gone })
    );
  }

  useEffect(() => {
    if (!pageIsBehind) return;
    pageIsBehind = false;
    router.refresh();
  }, [router]);

  const waiting = useRef<CaseChange[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    []
  );

  const drop = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setGone((prev) => new Map([...prev, ...ids.map((id) => [id, null] as const)]));
  }, []);

  const onChange = useCallback(
    (payload: ChangePayload) => {
      if (payload.eventType === "DELETE") {
        waiting.current.push({ id: payload.old.id as string, row: null });
      } else {
        if (payload.new.is_demo !== showcase) return;
        const row = toSummary(payload.new);
        waiting.current.push({ id: row.id, row });
      }
      pageIsBehind = true;
      timer.current ??= setTimeout(() => {
        timer.current = null;
        const changes = waiting.current;
        waiting.current = [];
        drop(changes.filter((c) => !c.row).map((c) => c.id));
        setCases((prev) => applyChanges(prev, changes));
      }, FLUSH_MS);
    },
    [showcase, drop]
  );
  useRealtimeRefresh("test_cases", never, onChange);

  /**
   * Show a saved change without waiting for its realtime event. Skipped when
   * the event got here first: the row then already is what the server has.
   */
  const patch = useCallback((before: CaseSummary, fields: Partial<CaseSummary>) => {
    pageIsBehind = true;
    setCases((prev) =>
      prev.map((c) =>
        c.id === before.id && c.updated_at === before.updated_at ? { ...c, ...fields } : c
      )
    );
  }, []);

  const remove = useCallback(
    (id: string) => {
      pageIsBehind = true;
      drop([id]);
      setCases((prev) => prev.filter((c) => c.id !== id));
    },
    [drop]
  );

  return { cases, patch, remove };
}
