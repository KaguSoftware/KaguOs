import type { Metadata } from "next";
import { Plus, Tags } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { flattenCategories } from "@/components/finance/shell";
import { ArchiveButton } from "@/components/finance/settings/archive-button";
import { setCategoryArchived } from "@/lib/fin/actions/categories";
import type { FinCategory } from "@/lib/fin/types";
import { EXPENSE_GROUP_LABEL, groupResolver } from "@/lib/fin/groups";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const ctx = await requireFinance();
  const categories = (await rowsOrThrow(ctx.supabase.from("fin_categories").select("*"), "fin_categories")) as FinCategory[];
  const flat = flattenCategories(categories);
  const groupOf = groupResolver(categories);
  return (
    <>
      <PageHeader
        title="Categories"
        back="/finance/settings"
        description="The income and expense tree. Archived categories stay on past entries."
        actions={<NavAction href="/finance/settings/categories/new" label="Add category" icon={<Plus />} />}
      />
      <div className="max-w-3xl">
        {flat.length === 0 ? (
          <EmptyState icon={Tags} title="No categories yet" hint="Add a few, like Client projects and Software & tools." />
        ) : (
          <ListGroup>
            {flat.map(({ category: c, depth }) => (
              <div key={c.id} className="flex items-center gap-1 pe-2">
                <ListCell
                  className="flex-1"
                  href={`/finance/settings/categories/${c.id}`}
                  title={<span style={{ paddingInlineStart: `${depth * 1.25}rem` }}>{c.name}</span>}
                  subtitle={
                    <span style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
                      {c.kind}
                      {c.kind === "expense" && ` · ${EXPENSE_GROUP_LABEL[groupOf(c.id)]}${!c.expense_group && c.parent_id ? " (from parent)" : ""}`}
                    </span>
                  }
                  trailing={c.archived_at ? <Badge tone="faint">Archived</Badge> : undefined}
                />
                <ArchiveButton
                  archived={Boolean(c.archived_at)}
                  label={c.name}
                  onToggle={async (next) => {
                    "use server";
                    return setCategoryArchived(c.id, next);
                  }}
                />
              </div>
            ))}
          </ListGroup>
        )}
      </div>
    </>
  );
}
