import { redirect } from "next/navigation";

// The old ledger page was retired (2026-12-29). Old links and bookmarks land in Finance.
export default async function OldFinanceRedirect({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  redirect(tab === "contracts" ? "/finance/contracts" : "/finance");
}
