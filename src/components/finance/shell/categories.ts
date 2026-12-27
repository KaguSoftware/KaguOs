import type { CategoryKind, ExpenseGroup } from "@/lib/fin/types";

/* No "use client" here: the Categories page calls this on the server. */

export type CategoryOption = {
  id: string;
  name: string;
  kind: CategoryKind;
  parent_id: string | null;
  sort_order?: number;
  archived_at?: string | null;
  expense_group?: ExpenseGroup | null;
};

/** Depth-first flatten so children follow their parent, indented in the label. */
export function flattenCategories(categories: CategoryOption[]) {
  const byParent = new Map<string | null, CategoryOption[]>();
  const ids = new Set(categories.map((c) => c.id));
  for (const c of categories) {
    // An orphan (parent archived out of the list) surfaces at the root.
    const key = c.parent_id && ids.has(c.parent_id) ? c.parent_id : null;
    const list = byParent.get(key) ?? [];
    list.push(c);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
  }
  const out: { category: CategoryOption; depth: number }[] = [];
  const seen = new Set<string>();
  const visit = (c: CategoryOption, depth: number) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push({ category: c, depth });
    for (const child of byParent.get(c.id) ?? []) visit(child, depth + 1);
  };
  for (const c of byParent.get(null) ?? []) visit(c, 0);
  // Categories in a parent loop hang off no root: list them there so they can be fixed.
  for (const c of categories) visit(c, 0);
  return out;
}
