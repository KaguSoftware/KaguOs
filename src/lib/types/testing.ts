/* ── Testing (0085) ─────────────────────────────────────────────────────────
 *
 * A living checklist per project. The case row carries its LATEST result; the
 * history is test_results. A failure files (or reopens) a debug task through
 * the record_test_result() function, and that task being marked done flips the
 * case to 'retest'.
 */
export type TestStatus = "untested" | "pass" | "fail" | "blocked" | "retest";

/** What a person can record. 'untested' and 'retest' are states, not results. */
export type TestOutcome = "pass" | "fail" | "blocked";

export type TestEnvironment = "prod" | "staging" | "local";

export type TestCase = {
  id: string;
  project_id: string;
  /** Group path, "Mobile app > Home > Header" (or just "Auth"). null = ungrouped. */
  area: string | null;
  title: string;
  steps: string | null;
  expected: string | null;
  status: TestStatus;
  position: number;
  /** The debug task the last failure filed (or reopened). */
  debug_task_id: string | null;
  last_tested_by: string | null;
  last_tested_at: string | null;
  last_environment: TestEnvironment | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TestResult = {
  id: string;
  case_id: string;
  status: TestOutcome;
  environment: TestEnvironment;
  note: string | null;
  tester_id: string | null;
  is_demo: boolean;
  created_at: string;
};

/** A screenshot on a result. Bytes live in the `debug` bucket under `testing/`. */
export type TestResultImage = {
  id: string;
  result_id: string;
  /** "testing/<case_id>/<uuid>.<ext>" */
  file_path: string;
  width: number | null;
  height: number | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
};
