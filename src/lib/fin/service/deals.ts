import {
  addRecurringRuleSchema,
  createDealSchema,
  updateDealStageSchema,
  type AddRecurringRuleInput,
  type CreateDealInput,
  type UpdateDealStageInput,
} from "../schemas";
import type { FinCounterparty, FinDeal } from "../types";
import {
  dbFail,
  fail,
  insertStamp,
  likeEscape,
  updateStamp,
  type Actor,
  type FinDb,
  type WriteOptions,
  type WriteResult,
} from "./common";
import { todayInIstanbul } from "@/lib/dates";

export async function createDeal(
  db: FinDb,
  actor: Actor,
  input: CreateDealInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = createDealSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;
  if (v.amount_minor && !v.currency) return fail("currency is required when amount_minor is given.");
  if (v.payment_schedule?.length && !v.amount_minor) return fail("payment_schedule needs amount_minor.");
  const warnings: string[] = [];
  if (v.payment_schedule?.length) {
    const sum = v.payment_schedule.reduce((s, p) => s + p.amount_minor, 0);
    if (sum !== v.amount_minor) warnings.push(`payment_schedule sums to ${sum} but the deal amount is ${v.amount_minor} (minor units).`);
  }

  let counterpartyId: string | null = v.counterparty_id ?? null;
  let newCounterparty: Record<string, unknown> | null = null;
  if (!counterpartyId && v.counterparty_name) {
    const { data, error } = await db
      .from("fin_counterparties")
      .select("id,name")
      .ilike("name", likeEscape(v.counterparty_name))
      .is("archived_at", null)
      .limit(1);
    if (error) return dbFail("Could not look up the client", error);
    const found = ((data ?? []) as Pick<FinCounterparty, "id" | "name">[])[0];
    if (found) counterpartyId = found.id;
    else {
      newCounterparty = {
        name: v.counterparty_name,
        type: "client",
        default_currency: v.currency ?? null,
        ...insertStamp(actor),
      };
    }
  }

  const dealRow = (cpId: string | null): Record<string, unknown> => ({
    counterparty_id: cpId,
    title: v.title,
    amount_minor: v.amount_minor ?? null,
    currency: v.currency ?? null,
    probability: v.probability,
    expected_close_date: v.expected_close_date ?? null,
    payment_schedule: v.payment_schedule ?? [],
    stage: v.stage,
    notes: v.notes ?? null,
    ...insertStamp(actor),
  });

  if (!confirm) {
    return {
      ok: true,
      preview: true,
      plan: { deal: dealRow(counterpartyId), new_counterparty: newCounterparty },
      warnings,
    };
  }
  const ids: string[] = [];
  if (newCounterparty) {
    const { data, error } = await db.from("fin_counterparties").insert(newCounterparty).select().single();
    if (error || !data) return dbFail("Could not create the client", error);
    counterpartyId = data.id as string;
    ids.push(counterpartyId);
  }
  const { data, error } = await db.from("fin_deals").insert(dealRow(counterpartyId)).select().single();
  if (error || !data) return dbFail("Could not create the deal", error);
  return { ok: true, preview: false, ids: [data.id as string, ...ids], record: data as Record<string, unknown>, warnings };
}

export async function updateDealStage(
  db: FinDb,
  actor: Actor,
  input: UpdateDealStageInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = updateDealStageSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;
  const { data: dealData, error: dErr } = await db.from("fin_deals").select("*").eq("id", v.deal_id).maybeSingle();
  if (dErr) return dbFail("Could not read the deal", dErr);
  if (!dealData) return fail("Deal not found.");
  const deal = dealData as FinDeal;
  if (deal.fin_project_id && v.stage !== "won") {
    return fail("This deal was already converted to a project; it cannot leave the 'won' stage.");
  }

  const convert = (v.convert_to_project ?? v.stage === "won") && v.stage === "won" && !deal.fin_project_id;
  const schedule = deal.payment_schedule ?? [];
  const project: Record<string, unknown> | null = convert
    ? {
        name: deal.title,
        counterparty_id: deal.counterparty_id,
        contract_value_minor: deal.amount_minor,
        currency: deal.currency,
        start_date: todayInIstanbul(),
        status: "active",
        billing_model: schedule.length > 0 ? "milestone" : "fixed",
        ...insertStamp(actor),
      }
    : null;
  const milestoneRows = (projectId: string) =>
    schedule.map((p, i) => ({
      fin_project_id: projectId,
      name: `Payment ${i + 1}`,
      amount_minor: p.amount_minor,
      currency: deal.currency,
      due_date: p.date,
      status: "planned",
      sort_order: i,
      ...insertStamp(actor),
    }));

  const plan = {
    deal_id: deal.id,
    from_stage: deal.stage,
    to_stage: v.stage,
    new_project: project,
    new_milestones: project ? milestoneRows("<new project id>") : [],
  };
  if (!confirm) return { ok: true, preview: true, plan: plan as unknown as Record<string, unknown> };

  const ids: string[] = [];
  const patch: Record<string, unknown> = { stage: v.stage, ...updateStamp(actor) };
  if (project) {
    const { data: p, error: pErr } = await db.from("fin_projects").insert(project).select().single();
    if (pErr || !p) return dbFail("Could not create the project", pErr);
    const projectId = p.id as string;
    ids.push(projectId);
    if (schedule.length > 0) {
      const { data: ms, error: mErr } = await db.from("fin_milestones").insert(milestoneRows(projectId)).select();
      if (mErr) return dbFail(`Project ${projectId} was created, but its milestones failed`, mErr);
      for (const m of (ms ?? []) as { id: string }[]) ids.push(m.id);
    }
    patch.fin_project_id = projectId;
  }
  const { data, error } = await db.from("fin_deals").update(patch).eq("id", deal.id).select().single();
  if (error || !data) return dbFail("Could not update the deal", error);
  return { ok: true, preview: false, ids: [deal.id, ...ids], record: data as Record<string, unknown> };
}

export async function addRecurringRule(
  db: FinDb,
  actor: Actor,
  input: AddRecurringRuleInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = addRecurringRuleSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;
  if (v.interval === "custom" && !v.interval_months) return fail("interval_months is required for a custom interval.");
  if (v.end_date && v.end_date < v.next_date) return fail("end_date is before next_date.");
  const row: Record<string, unknown> = {
    description: v.description,
    direction: v.direction,
    amount_minor: v.amount_minor,
    currency: v.currency,
    interval: v.interval,
    interval_months: v.interval === "monthly" ? 1 : v.interval === "yearly" ? 12 : v.interval_months,
    anchor_day: v.anchor_day ?? Number(v.next_date.slice(8, 10)),
    next_date: v.next_date,
    end_date: v.end_date ?? null,
    category_id: v.category_id ?? null,
    account_id: v.account_id ?? null,
    counterparty_id: v.counterparty_id ?? null,
    fin_project_id: v.fin_project_id ?? null,
    kdv_bp: v.kdv_bp ?? null,
    auto_post: false,
    active: true,
    notes: v.notes ?? null,
    ...insertStamp(actor),
  };
  if (!confirm) return { ok: true, preview: true, plan: row };
  const { data, error } = await db.from("fin_recurring_rules").insert(row).select().single();
  if (error || !data) return dbFail("Could not add the recurring rule", error);
  return { ok: true, preview: false, ids: [data.id as string], record: data as Record<string, unknown> };
}
