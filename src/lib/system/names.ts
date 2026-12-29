/**
 * The things KaguOS watches, in the order the page lists them. Pure, so the
 * page, the alerts and the tests share it. The rows are in `system_checks`.
 */
export type CheckName = "backup" | "deploy" | "email" | "finance" | "daily" | "digest";

export const CHECKS: Record<
  CheckName,
  {
    label: string;
    /** What it does, for the page. */
    about: string;
    /** Longest silence that is still normal. None: it only runs when needed. */
    maxAgeHours?: number;
  }
> = {
  // Nightly, and GitHub may start it hours late.
  backup: { label: "Nightly backup", about: "Saves both databases, encrypted, outside Supabase.", maxAgeHours: 36 },
  deploy: { label: "Deploys", about: "Checks each change to main and that the live site runs it." },
  email: { label: "Emails", about: "Client emails, the weekly digest and these alerts." },
  // Weekdays only, so Friday to Monday is quiet.
  finance: { label: "Exchange rates and recurring items", about: "Runs on weekday afternoons.", maxAgeHours: 80 },
  digest: { label: "Weekly digest", about: "Goes to the team on Monday mornings.", maxAgeHours: 8 * 24 },
  daily: { label: "Daily check", about: "Looks for anything on this list that has gone quiet.", maxAgeHours: 36 },
};

export const CHECK_NAMES = Object.keys(CHECKS) as CheckName[];

export type SystemCheck = {
  name: string;
  /** null = it has not reported yet. */
  ok: boolean | null;
  detail: string | null;
  url: string | null;
  checked_at: string;
  last_ok_at: string | null;
};

/** Has this check been silent for longer than it should be? */
export function isQuiet(check: Pick<SystemCheck, "name" | "checked_at">, now: Date): boolean {
  const max = CHECKS[check.name as CheckName]?.maxAgeHours;
  return max !== undefined && now.getTime() - Date.parse(check.checked_at) > max * 3_600_000;
}
