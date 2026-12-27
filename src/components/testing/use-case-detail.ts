"use client";

import { useEffect, useState } from "react";
import { allRowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast";
import type { TestResult, TestResultImage } from "@/lib/types";

/** How many results an open row lists. */
const HISTORY = 10;

export type CaseResult = TestResult & { images: TestResultImage[] };

type Detail = {
  /** The `version` it was read for. */
  version: string;
  steps: string | null;
  expected: string | null;
  results: CaseResult[];
  /** Results beyond the ones listed. */
  older: number;
};

async function loadDetail(caseId: string, version: string): Promise<Detail> {
  const supabase = createClient();
  const [text, history] = await Promise.all([
    selectOrThrow(
      supabase.from("test_cases").select("steps, expected").eq("id", caseId).single(),
      "test_cases"
    ),
    selectOrThrow(
      supabase
        .from("test_results")
        .select("*, images:test_result_images(*)", { count: "exact" })
        .eq("case_id", caseId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .order("created_at", { referencedTable: "images", ascending: true })
        .limit(HISTORY),
      "test_results"
    ),
  ]);
  const results = (history.data ?? []) as CaseResult[];
  return {
    version,
    steps: text.data?.steps ?? null,
    expected: text.data?.expected ?? null,
    results,
    older: Math.max(0, (history.count ?? 0) - results.length),
  };
}

/**
 * What one check's open row shows: its text, latest results and screenshots.
 * Read when it opens, and again whenever `version` changes while it's open.
 */
export function useCaseDetail(caseId: string, open: boolean, version: string) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadDetail(caseId, version).then(
      (next) => {
        if (cancelled) return;
        setDetail(next);
        setFailed(false);
      },
      () => {
        if (!cancelled) setFailed(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [caseId, open, version, attempt]);

  return {
    detail,
    /** The text is what the server has now, so an edit can start from it. */
    fresh: detail?.version === version,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
    /** Show saved text at once. */
    setText: (steps: string | null, expected: string | null) =>
      setDetail((prev) => (prev ? { ...prev, steps, expected } : prev)),
  };
}

/**
 * The project's "How to test" and "Should happen" text, for the search box.
 * Fetched when a search starts, since the list itself arrives without it.
 */
export function useCaseTexts(projectId: string, searching: boolean) {
  const toast = useToast();
  const [texts, setTexts] = useState<{ projectId: string; byId: Map<string, string> } | null>(
    null
  );
  const toastError = toast.error;

  useEffect(() => {
    if (!searching || !projectId) return;
    let cancelled = false;
    const supabase = createClient();
    allRowsOrThrow<{ id: string; steps: string | null; expected: string | null }>(
      (from, to) =>
        supabase
          .from("test_cases")
          .select("id, steps, expected", { count: "exact" })
          .eq("project_id", projectId)
          .or("steps.not.is.null,expected.not.is.null")
          .order("id", { ascending: true })
          .range(from, to),
      "test_cases"
    ).then(
      (rows) => {
        if (cancelled) return;
        const byId = new Map(
          rows.map((r) => [r.id, `${r.steps ?? ""}\n${r.expected ?? ""}`.toLowerCase()])
        );
        setTexts({ projectId, byId });
      },
      () => {
        if (cancelled) return;
        setTexts({ projectId, byId: new Map() });
        toastError("Couldn't search the steps. Only titles and groups are searched.");
      }
    );
    return () => {
      cancelled = true;
    };
  }, [projectId, searching, toastError]);

  const ready = texts?.projectId === projectId;
  return { texts: ready ? texts.byId : null, loading: searching && !ready };
}
