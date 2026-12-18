import { getSessionContext } from "@/lib/data/session";
import { isFinanceMember } from "@/lib/fin/access";
import { todayInIstanbul } from "@/lib/utils";
import { loadReportData, isMonth, REPORT_KEYS, type ReportKey } from "@/components/finance/reports/data";
import { accountantCsv, reportCsv } from "@/components/finance/reports/csv-rows";

const notFound = () => new Response("Not found", { status: 404 });

/**
 * GET /finance/reports/export/<report>?from=YYYY-MM&to=YYYY-MM
 * GET /finance/reports/export/accountant?month=YYYY-MM
 *
 * Non-members get a bare 404 (never a redirect: that would confirm the route
 * exists). The session is checked first, before anything is read.
 */
export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const ctx = await getSessionContext();
  if (!(await isFinanceMember(ctx))) return notFound();

  const { report } = await params;
  const accountant = report === "accountant";
  if (!accountant && !(REPORT_KEYS as readonly string[]).includes(report)) return notFound();

  const url = new URL(request.url);
  const today = todayInIstanbul();
  const month = url.searchParams.get("month");
  let from = url.searchParams.get("from");
  let to = url.searchParams.get("to");
  if (accountant) {
    if (!isMonth(month)) return new Response("month=YYYY-MM is required", { status: 400 });
    from = to = month;
  } else {
    if (!isMonth(from) || !isMonth(to) || from > to) {
      to = today.slice(0, 7);
      from = to;
    }
  }

  const data = await loadReportData(ctx.supabase, from!, to!, today);
  const csv = accountant ? accountantCsv(month!, data) : reportCsv(report as ReportKey, data);
  const name = accountant ? `accountant-${month}` : `${report}-${from === to ? from : `${from}_${to}`}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kagu-${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
