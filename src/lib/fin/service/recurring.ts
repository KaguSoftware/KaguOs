import { fromGross } from "../kdv";
import { nextOccurrence, occurrencesBetween } from "../recurring";
import type { FinRecurringRule } from "../types";
import { insertStamp, UNIQUE_VIOLATION, updateStamp, type Actor, type FinDb } from "./common";
import { resolveFx } from "./transactions";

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
