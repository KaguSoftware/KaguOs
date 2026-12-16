import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { todayInIstanbul } from "@/lib/utils";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { NewTransactionForm } from "@/components/finance/transactions/new-form";
import type { Direction } from "@/lib/fin/types";

export const metadata: Metadata = { title: "New transaction" };

type Search = { again?: string; d?: string; dir?: string; acct?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export default async function NewTransactionPage({ searchParams }: { searchParams: Promise<Search> }) {
  const ctx = await requireFinance();
  const [ref, sp] = await Promise.all([loadRefData(ctx), searchParams]);
  // "Add another after saving" comes back here with what to keep. Validated,
  // never trusted: a bad value just falls back to the normal default.
  const carry = sp.again
    ? {
        date: sp.d && ISO.test(sp.d) ? sp.d : undefined,
        direction: sp.dir === "in" || sp.dir === "out" || sp.dir === "transfer" ? (sp.dir as Direction) : undefined,
        accountId: sp.acct && UUID.test(sp.acct) ? sp.acct : undefined,
      }
    : undefined;
  return (
    <CreatePage title="New transaction" hint="Money in, money out, or a move between your own accounts.">
      <NewTransactionForm
        // A new key per "again" visit remounts the form, so every field starts fresh.
        key={sp.again ?? "first"}
        refData={{
          accounts: ref.accounts,
          categories: ref.categories,
          counterparties: ref.counterparties,
          projects: ref.projects,
          currencies: ref.currencies,
        }}
        today={todayInIstanbul()}
        defaultKdvBp={ref.settings?.default_kdv_bp ?? 2000}
        carry={carry}
      />
    </CreatePage>
  );
}
