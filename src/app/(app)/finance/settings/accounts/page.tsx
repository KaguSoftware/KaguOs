import type { Metadata } from "next";
import { Landmark, Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { Money } from "@/components/finance/shell";
import { ArchiveButton } from "@/components/finance/settings/archive-button";
import { setAccountArchived } from "@/lib/fin/actions/accounts";
import type { FinAccount } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const ctx = await requireFinance();
  const accounts = (await rowsOrThrow(
    ctx.supabase.from("fin_accounts").select("*").order("archived_at", { nullsFirst: true }).order("name"),
    "fin_accounts"
  )) as FinAccount[];
  return (
    <>
      <PageHeader
        title="Accounts"
        back="/finance/settings"
        description="Where the money sits. Accounts are archived, never deleted."
        actions={<NavAction href="/finance/settings/accounts/new" label="Add account" icon={<Plus />} />}
      />
      <div className="max-w-3xl">
        {accounts.length === 0 ? (
          <EmptyState icon={Landmark} title="No accounts yet" hint="Add your bank account to start recording money." />
        ) : (
          <ListGroup>
            {accounts.map((a) => (
              <div key={a.id} className="flex items-center gap-1 pe-2">
                <ListCell
                  className="flex-1"
                  href={`/finance/settings/accounts/${a.id}`}
                  title={a.name}
                  subtitle={`${a.kind} · ${a.currency}`}
                  trailing={
                    <span className="flex items-center gap-2">
                      {a.archived_at && <Badge tone="faint">Archived</Badge>}
                      <Money minor={a.opening_balance_minor} currency={a.currency} className="text-sm text-muted" />
                    </span>
                  }
                />
                <ArchiveButton
                  archived={Boolean(a.archived_at)}
                  label={a.name}
                  onToggle={async (next) => {
                    "use server";
                    return setAccountArchived(a.id, next);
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
