import type { Metadata } from "next";
import { KeyRound, Landmark, Tags } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { getMembersMap } from "@/lib/data/members";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { SettingsForm } from "@/components/finance/settings/settings-form";
import type { FinMember } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Settings" };

export default async function FinanceSettingsPage() {
  const ctx = await requireFinance();
  const [ref, memberRows, names] = await Promise.all([
    loadRefData(ctx),
    rowsOrThrow(ctx.supabase.from("fin_members").select("*"), "fin_members"),
    getMembersMap(ctx.supabase),
  ]);
  const s = ref.settings;
  return (
    <>
      <PageHeader title="Settings" description="Currencies, tax, reminders, accounts and Claude access." />
      <div className="grid max-w-3xl gap-6">
        <ListGroup>
          <ListCell
            href="/finance/settings/accounts"
            title="Accounts"
            subtitle="Banks, cash, card and payment providers"
            leading={<Landmark className="size-5" />}
            chevron
          />
          <ListCell
            href="/finance/settings/categories"
            title="Categories"
            subtitle="The income and expense tree"
            leading={<Tags className="size-5" />}
            chevron
          />
          <ListCell
            href="/finance/settings/api-keys"
            title="API keys"
            subtitle="Let Claude read and write finance over MCP"
            leading={<KeyRound className="size-5" />}
            chevron
          />
        </ListGroup>

        {s ? (
          <SettingsForm
            initial={{
              enabled_currencies: s.enabled_currencies,
              default_kdv_bp: s.default_kdv_bp,
              tax_reserve_bp: s.tax_reserve_bp,
              fiscal_year_start_month: s.fiscal_year_start_month,
              kdv_declared_through: s.kdv_declared_through,
              reminders: s.reminders,
            }}
          />
        ) : (
          <Panel>
            <EmptyState icon={Landmark} title="No settings row" hint="Apply the finance seed migration, then reload." />
          </Panel>
        )}

        <Panel>
          <PanelHeader title="Members" summary="Read-only. Who can see finance" />
          <ul className="divide-y divide-line">
            {(memberRows as FinMember[]).map((m) => (
              <li key={m.user_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-sm text-ink">{names[m.user_id]?.name ?? "Unknown member"}</span>
                <span className="text-xs text-faint">{m.role}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
