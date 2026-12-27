/**
 * Expense groups (0096): every expense falls under company fees,
 * subscriptions or other. A category with no group of its own takes the
 * nearest ancestor's; with none anywhere, it is "other".
 */
import type { ExpenseGroup, FinCategory } from "./types";

export const EXPENSE_GROUP_LABEL: Record<ExpenseGroup, string> = {
  company_fee: "Company fees",
  subscription: "Subscriptions",
  other: "Other expenses",
};

export const EXPENSE_GROUP_HINT: Record<ExpenseGroup, string> = {
  company_fee: "Accountant, insurance, taxes, bank and legal fees",
  subscription: "Software, hosting and AI tools",
  other: "Business cards, marketing and one-off costs",
};

export const EXPENSE_GROUP_ORDER: ExpenseGroup[] = ["company_fee", "subscription", "other"];

type Cat = Pick<FinCategory, "id" | "parent_id"> & { expense_group?: ExpenseGroup | null };

/** The group a category id belongs to. Unknown or missing category: "other". */
export function groupResolver(categories: Cat[]): (categoryId: string | null | undefined) => ExpenseGroup {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const memo = new Map<string, ExpenseGroup>();
  const resolve = (id: string | null | undefined): ExpenseGroup => {
    if (!id) return "other";
    const hit = memo.get(id);
    if (hit) return hit;
    let group: ExpenseGroup = "other";
    const seen = new Set<string>();
    let cur = byId.get(id);
    // Walk up until a category names a group; `seen` stops a bad cycle.
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.expense_group) {
        group = cur.expense_group;
        break;
      }
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    memo.set(id, group);
    return group;
  };
  return resolve;
}

/** Would putting `id` under `parentId` close a loop (parentId is `id` or sits below it)? */
export function closesLoop(categories: Pick<FinCategory, "id" | "parent_id">[], id: string, parentId: string | null): boolean {
  const parentOf = new Map(categories.map((c) => [c.id, c.parent_id]));
  const seen = new Set<string>();
  let cur: string | null = parentId;
  while (cur && !seen.has(cur)) {
    if (cur === id) return true;
    seen.add(cur);
    cur = parentOf.get(cur) ?? null;
  }
  return false;
}

/** Sum signed amounts into the three groups (every group present, 0 when empty). */
export function totalsByGroup(
  rows: { categoryId: string | null | undefined; minor: number }[],
  resolve: (categoryId: string | null | undefined) => ExpenseGroup
): Record<ExpenseGroup, number> {
  const out: Record<ExpenseGroup, number> = { company_fee: 0, subscription: 0, other: 0 };
  for (const r of rows) out[resolve(r.categoryId)] += r.minor;
  return out;
}
