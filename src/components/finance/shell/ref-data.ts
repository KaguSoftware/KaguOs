import "server-only";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import type { SessionContext } from "@/lib/data/session";
import type {
  FinAccount,
  FinCategory,
  FinCounterparty,
  FinProject,
  FinSettings,
} from "@/lib/fin/types";
import { FIN_BASE_CURRENCY, FIN_DEFAULT_CURRENCIES } from "@/lib/fin/types";

/** The lookup data every finance form needs, fetched in one wave. */
export type FinanceRefData = {
  settings: FinSettings | null;
  currencies: string[];
  accounts: FinAccount[];
  categories: FinCategory[];
  counterparties: FinCounterparty[];
  projects: FinProject[];
};

export async function loadRefData(ctx: SessionContext): Promise<FinanceRefData> {
  const db = ctx.supabase;
  const [settings, accounts, categories, counterparties, projects] = await Promise.all([
    selectOrThrow(db.from("fin_settings").select("*").maybeSingle(), "fin_settings"),
    rowsOrThrow(db.from("fin_accounts").select("*").order("name"), "fin_accounts"),
    rowsOrThrow(
      db.from("fin_categories").select("*").order("sort_order").order("name"),
      "fin_categories"
    ),
    rowsOrThrow(db.from("fin_counterparties").select("*").order("name"), "fin_counterparties"),
    rowsOrThrow(db.from("fin_projects").select("*").order("name"), "fin_projects"),
  ]);
  const s = (settings.data ?? null) as FinSettings | null;
  return {
    settings: s,
    currencies: s?.enabled_currencies?.length ? s.enabled_currencies : [...FIN_DEFAULT_CURRENCIES],
    accounts: accounts as FinAccount[],
    categories: categories as FinCategory[],
    counterparties: counterparties as FinCounterparty[],
    projects: projects as FinProject[],
  };
}

export { FIN_BASE_CURRENCY };
