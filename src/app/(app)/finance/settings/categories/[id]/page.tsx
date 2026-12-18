import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { CategoryForm } from "@/components/finance/settings/category-form";

export const metadata: Metadata = { title: "Edit category" };

export default async function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  const category = ref.categories.find((c) => c.id === id);
  if (!category) notFound();
  return (
    <CreatePage title="Edit category">
      <CategoryForm category={category} categories={ref.categories} />
    </CreatePage>
  );
}
