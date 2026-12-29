import type { Row } from "@/lib/db-row";

/* ── Testing (0085) ─────────────────────────────────────────────────────────
 *
 * A living checklist per project. The case row carries its LATEST result; the
 * history is test_results. A failure files (or reopens) a debug task through
 * the record_test_result() function, and that task being marked done flips the
 * case to 'retest'.
 */
export type TestStatus = TestCase["status"];

/** What a person can record. 'untested' and 'retest' are states, not results. */
export type TestOutcome = TestResult["status"];

export type TestEnvironment = TestResult["environment"];

/**
 * Columns:
 * area: Group path, "Mobile app > Home > Header" (or just "Auth"). null = ungrouped.
 * debug_task_id: The debug task the last failure filed (or reopened).
 */
export type TestCase = Row<"test_cases">;

export type TestResult = Row<"test_results">;

/** A screenshot on a result. Bytes live in the `debug` bucket under `testing/`.  *
 * Columns:
 * file_path: "testing/<case_id>/<uuid>.<ext>"
 */
export type TestResultImage = Row<"test_result_images">;
