import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { CategoryForm } from "@/components/finance/settings/category-form";

export const metadata: Metadata = { title: "New category" };

export default async function NewCategoryPage() {
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  return (
    <CreatePage title="New category" hint="Group income or expenses so reports can add them up.">
      <CategoryForm categories={ref.categories} />
    </CreatePage>
  );
}
