import { fromGross } from "../kdv";
import { isoAddDays } from "../fx";
import { anchorDayFor, nextOccurrence, occurrencesBetween } from "../recurring";
import {
  endRecurringRuleSchema,
  updateRecurringRuleSchema,
  type EndRecurringRuleInput,
  type UpdateRecurringRuleInput,
} from "../schemas";
import type { FinRecurringRule } from "../types";
import {
  dbFail,
  fail,
  insertStamp,
  UNIQUE_VIOLATION,
  updateStamp,
  type Actor,
  type FinDb,
  type WriteOptions,
  type WriteResult,
} from "./common";
import { resolveFx } from "./transactions";

/** What a rule edit will change: the field values before and after. */
export type RuleChangePlan = {
  rule_id: string;
  description: string;
  changes: Record<string, { from: unknown; to: unknown }>;
  /** Pending rows this rule already created. Edits never touch them; they are confirmed or voided on their own. */
  pending_rows: number;
  reason: string;
};

const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => `${i.path.map(String).join(".") || "input"}: ${i.message}`).join("; ");

async function loadRule(db: FinDb, id: string): Promise<FinRecurringRule | null> {
  const { data } = await db.from("fin_recurring_rules").select("*").eq("id", id).maybeSingle();
  return (data as FinRecurringRule | null) ?? null;
}

async function countPending(db: FinDb, ruleId: string, after?: string): Promise<number> {
  let q = db.from("fin_transactions").select("id").eq("recurring_rule_id", ruleId).eq("status", "pending");
  if (after) q = q.gt("occurred_on", after);
  const { data } = await q;
  return (data ?? []).length;
}

/**
 * The reason is kept on the rule itself (appended to notes, dated) as well as in
 * the audit log's before/after, so anyone reading the rule sees why it changed.
 */
function noteWithReason(existing: string | null, line: string): string {
  const next = existing ? `${existing}\n${line}` : line;
  return next.length > 1000 ? next.slice(next.length - 1000) : next;
}

async function applyRulePatch(
  db: FinDb,
  actor: Actor,
  rule: FinRecurringRule,
  patch: Record<string, unknown>,
  plan: RuleChangePlan,
  confirm: boolean,
  warnings: string[],
): Promise<WriteResult<RuleChangePlan>> {
  if (!confirm) return { ok: true, preview: true, plan, warnings };
  const { data, error } = await db
    .from("fin_recurring_rules")
    .update({ ...patch, ...updateStamp(actor) })
    .eq("id", rule.id)
    .select()
    .single();
  if (error || !data) return dbFail("Could not update the recurring rule", error);
  return { ok: true, preview: false, ids: [rule.id], record: plan, warnings };
}

/**
 * Change a recurring rule from now on. Only the fields given change. Pending
 * rows the rule already created are left as they are; posted history is never touched.
 */
export async function updateRecurringRule(
  db: FinDb,
  actor: Actor,
  input: UpdateRecurringRuleInput,
  { confirm }: WriteOptions,
  today: string,
): Promise<WriteResult<RuleChangePlan>> {
  const parsed = updateRecurringRuleSchema.safeParse(input);
  if (!parsed.success) return fail(issues(parsed.error));
  const { rule_id, reason, ...fields } = parsed.data;
  const rule = await loadRule(db, rule_id);
  if (!rule) return fail("No recurring rule with that id.");

  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if ((rule as Record<string, unknown>)[k] !== v) patch[k] = v;
  }
  if (patch.next_date && fields.anchor_day === undefined) {
    const anchor = anchorDayFor(patch.next_date as string, rule.anchor_day);
    if (anchor !== rule.anchor_day) patch.anchor_day = anchor;
  }
  // interval_months always follows the interval: 1 for monthly, 12 for yearly, given for custom.
  const interval = fields.interval ?? rule.interval;
  const implied = interval === "monthly" ? 1 : interval === "yearly" ? 12 : null;
  if (implied !== null && fields.interval_months !== undefined && fields.interval_months !== implied) {
    return fail(`interval_months only applies to a custom interval (this rule would be ${interval}).`);
  }
  const months = implied ?? fields.interval_months ?? (rule.interval === "custom" ? rule.interval_months : undefined);
  if (months === undefined) return fail("interval_months is required when switching to a custom interval.");
  if (months !== rule.interval_months) patch.interval_months = months;
  else delete patch.interval_months;
  if (Object.keys(patch).length === 0) return fail("Nothing to change: every field given already has that value.");

  const nextDate = (patch.next_date as string | undefined) ?? rule.next_date;
  const endDate = "end_date" in patch ? (patch.end_date as string | null) : rule.end_date;
  if (endDate && endDate < nextDate) return fail("end_date is before next_date. To stop the rule, use end_recurring_rule.");

  const warnings: string[] = [];
  if (patch.next_date && (patch.next_date as string) < today) {
    warnings.push(`next_date ${String(patch.next_date)} is in the past: the next run will create pending rows for every missed date up to today.`);
  }
  const pending = await countPending(db, rule.id);
  if (pending > 0 && ("amount_minor" in patch || "currency" in patch)) {
    warnings.push(`${pending} pending row(s) from this rule keep the old amount; confirm them with the right amount or void them in the app.`);
  }

  const changes: RuleChangePlan["changes"] = {};
  for (const [k, v] of Object.entries(patch)) changes[k] = { from: (rule as Record<string, unknown>)[k] ?? null, to: v };
  const userNotes = "notes" in patch ? (patch.notes as string | null) : rule.notes;
  patch.notes = noteWithReason(userNotes, `[${today}] Changed (${Object.keys(changes).join(", ")}): ${reason}`);

  return applyRulePatch(
    db,
    actor,
    rule,
    patch,
    { rule_id: rule.id, description: rule.description, changes, pending_rows: pending, reason },
    confirm,
    warnings,
  );
}

/**
 * Stop a rule by giving it an end date. Never deletes: the rule and all its
 * history stay. If no occurrence is left (end_date before next_date) the rule
 * is also marked inactive. Pending rows dated after the end date are reported,
 * not removed; void them in the app if they should not count.
 */
export async function endRecurringRule(
  db: FinDb,
  actor: Actor,
  input: EndRecurringRuleInput,
  { confirm }: WriteOptions,
  today: string,
): Promise<WriteResult<RuleChangePlan>> {
  const parsed = endRecurringRuleSchema.safeParse(input);
  if (!parsed.success) return fail(issues(parsed.error));
  const { rule_id, end_date, reason } = parsed.data;
  const rule = await loadRule(db, rule_id);
  if (!rule) return fail("No recurring rule with that id.");
  if (!rule.active) return fail("That rule is already stopped.");
  if (rule.end_date && rule.end_date <= end_date) {
    return fail(`The rule already ends on ${rule.end_date}. Use update_recurring_rule to move the end date later.`);
  }

  const patch: Record<string, unknown> = { end_date };
  const finished = end_date < rule.next_date;
  if (finished) patch.active = false;
  const changes: RuleChangePlan["changes"] = { end_date: { from: rule.end_date, to: end_date } };
  if (finished) changes.active = { from: true, to: false };
  patch.notes = noteWithReason(rule.notes, `[${today}] Ended ${end_date}: ${reason}`);

  const warnings: string[] = [];
  const later = await countPending(db, rule.id, end_date);
  if (later > 0) warnings.push(`${later} pending row(s) from this rule are dated after ${end_date}. They are not removed; void them in the app if they should not count.`);
  if (!finished) warnings.push(`The rule still runs until ${end_date} (next due ${rule.next_date}).`);

  return applyRulePatch(
    db,
    actor,
    rule,
    patch,
    { rule_id: rule.id, description: rule.description, changes, pending_rows: later, reason },
    confirm,
    warnings,
  );
}

/**
 * What turning a stopped rule back on writes: a next_date left behind while it
 * was off moves to the first occurrence from today on, so the months it was
 * stopped are never charged. null when its end date leaves no occurrence.
 */
export function reactivationPatch(rule: FinRecurringRule, today: string): Record<string, unknown> | null {
  const next = nextOccurrence(rule, isoAddDays(today, -1));
  if (!next) return null;
  return {
    active: true,
    next_date: next,
    anchor_day: rule.anchor_day ?? Number(rule.next_date.slice(8, 10)),
  };
}

export type MaterializeResult = {
  ok: true;
  created: string[];
  skippedExisting: number;
  rulesAdvanced: number;
  errors: string[];
};

/**
 * For every active rule whose next_date <= today, insert one PENDING
 * transaction per due occurrence (catching up missed periods), then advance the
 * rule. Idempotent: (recurring_rule_id, recurring_due_on) is unique, so a rerun
 * or a crash midway inserts nothing twice. Never posts (PLAN D13).
 */
export async function materializeRecurring(db: FinDb, actor: Actor, today: string): Promise<MaterializeResult> {
  const out: MaterializeResult = { ok: true, created: [], skippedExisting: 0, rulesAdvanced: 0, errors: [] };
  const { data, error } = await db
    .from("fin_recurring_rules")
    .select("*")
    .eq("active", true)
    .lte("next_date", today);
  if (error) {
    out.errors.push(`Could not read recurring rules: ${error.message}`);
    return out;
  }

  for (const rule of (data ?? []) as FinRecurringRule[]) {
    try {
      const dues = occurrencesBetween(rule, rule.next_date, today);
      let failed = false;
      for (const due of dues) {
        const { data: exists } = await db
          .from("fin_transactions")
          .select("id")
          .eq("recurring_rule_id", rule.id)
          .eq("recurring_due_on", due)
          .limit(1);
        if (exists && exists.length > 0) {
          out.skippedExisting++;
          continue;
        }
        const split = rule.kdv_bp != null ? fromGross(rule.amount_minor, rule.kdv_bp) : null;
        const fx = await resolveFx(db, { date: due, currency: rule.currency, amountMinor: rule.amount_minor, persist: true });
        if (!fx.ok) {
          out.errors.push(`${rule.description} ${due}: ${fx.error}`);
          failed = true;
          break;
        }
        const { data: row, error: insErr } = await db
          .from("fin_transactions")
          .insert({
            occurred_on: due,
            direction: rule.direction,
            account_id: rule.account_id,
            amount_minor: rule.amount_minor,
            currency: rule.currency,
            ...fx.fx,
            category_id: rule.category_id,
            counterparty_id: rule.counterparty_id,
            fin_project_id: rule.fin_project_id,
            net_minor: split?.net ?? null,
            kdv_bp: rule.kdv_bp,
            kdv_minor: split?.kdv ?? null,
            description: rule.description,
            status: "pending",
            recurring_rule_id: rule.id,
            recurring_due_on: due,
            ...insertStamp(actor),
          })
          .select("id")
          .single();
        if (insErr) {
          if (insErr.code === UNIQUE_VIOLATION) out.skippedExisting++;
          else {
            out.errors.push(`${rule.description} ${due}: ${insErr.message}`);
            failed = true;
            break;
          }
        } else if (row) out.created.push(row.id as string);
      }
      if (failed) continue;

      const next = nextOccurrence(rule, today);
      const patch: Record<string, unknown> = {
        // Pin the anchor so advancing next_date never changes the day-of-month.
        anchor_day: rule.anchor_day ?? Number(rule.next_date.slice(8, 10)),
        ...updateStamp(actor),
      };
      if (next) patch.next_date = next;
      else patch.active = false; // end_date passed: retire the rule
      const { error: upErr } = await db.from("fin_recurring_rules").update(patch).eq("id", rule.id);
      if (upErr) out.errors.push(`${rule.description}: could not advance next_date: ${upErr.message}`);
      else out.rulesAdvanced++;
    } catch (e) {
      out.errors.push(`${rule.description}: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  return out;
}
