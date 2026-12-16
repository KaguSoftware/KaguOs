"use client";

import { useMemo, useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";
import { usePendingPush } from "@/components/shell/route-progress";
import {
  AccountDropdown,
  CategoryDropdown,
  Money,
  type AccountOption,
  type CategoryOption,
} from "@/components/finance/shell";
import { importHash, mapStatementRows, parseStatement } from "@/lib/fin/csv";
import type { StatementDateFormat, StatementMapping } from "@/lib/fin/csv";
import { formatDateTR } from "@/lib/fin/format";
import { findExistingImportHashes, importTransactions } from "@/lib/fin/actions/transactions";
import { cn } from "@/lib/utils";

const DATE_FORMATS: { value: StatementDateFormat; label: string }[] = [
  { value: "DD.MM.YYYY", label: "DD.MM.YYYY (31.12.2026)" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD (2026-12-31)" },
  { value: "MM/DD/YYYY", label: "MM/DD/YYYY (12/31/2026)" },
];

const AMOUNT_MODES = [
  { key: "single", label: "One signed amount" },
  { key: "split", label: "Debit and credit columns" },
] as const;

function guess(headers: string[], words: string[]): string {
  const i = headers.findIndex((h) => words.some((w) => h.toLowerCase().includes(w)));
  return i >= 0 ? String(i) : "";
}

type Status = "ok" | "duplicate" | "error";

export function ImportWizard({
  accounts,
  categories,
}: {
  accounts: AccountOption[];
  categories: CategoryOption[];
}) {
  const toast = useToast();
  const push = usePendingPush();
  const fileInput = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [accountId, setAccountId] = useState(accounts.find((a) => !a.archived_at)?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [dateCol, setDateCol] = useState("");
  const [descCol, setDescCol] = useState("");
  const [mode, setMode] = useState<"single" | "split">("single");
  const [amountCol, setAmountCol] = useState("");
  const [debitCol, setDebitCol] = useState("");
  const [creditCol, setCreditCol] = useState("");
  const [dateFormat, setDateFormat] = useState<StatementDateFormat>("DD.MM.YYYY");
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);

  const account = accounts.find((a) => a.id === accountId);
  const columnOptions = useMemo(
    () => [
      { value: "", label: "Not used" },
      ...(parsed?.headers ?? []).map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` })),
    ],
    [parsed]
  );

  async function onFile(file: File) {
    const text = await file.text();
    const p = parseStatement(text);
    if (p.headers.length === 0 || p.rows.length === 0) {
      toast.error("That file has no rows to import.");
      return;
    }
    setFileName(file.name);
    setParsed(p);
    setDateCol(guess(p.headers, ["date", "tarih"]));
    setDescCol(guess(p.headers, ["description", "açıklama", "aciklama", "detail", "memo"]));
    setAmountCol(guess(p.headers, ["amount", "tutar"]));
    setDebitCol(guess(p.headers, ["debit", "borç", "borc"]));
    setCreditCol(guess(p.headers, ["credit", "alacak"]));
    setExisting(new Set());
  }

  const mapping: StatementMapping | null = useMemo(() => {
    if (dateCol === "" || descCol === "") return null;
    if (mode === "single" && amountCol === "") return null;
    if (mode === "split" && debitCol === "" && creditCol === "") return null;
    return {
      date: Number(dateCol),
      description: Number(descCol),
      dateFormat,
      ...(mode === "single"
        ? { amount: Number(amountCol) }
        : {
            debit: debitCol === "" ? undefined : Number(debitCol),
            credit: creditCol === "" ? undefined : Number(creditCol),
          }),
    };
  }, [dateCol, descCol, mode, amountCol, debitCol, creditCol, dateFormat]);

  const lines = useMemo(() => {
    if (!parsed || !mapping || !accountId) return [];
    return mapStatementRows(parsed.rows, mapping).map((r) => {
      const hash =
        r.date && r.amountMinor !== null && !r.error
          ? importHash({ date: r.date, amountMinor: r.amountMinor, description: r.description, accountId })
          : null;
      return { ...r, hash };
    });
  }, [parsed, mapping, accountId]);

  const classified = lines.map((l) => {
    const status: Status = l.error || l.amountMinor === 0 ? "error" : l.hash && existing.has(l.hash) ? "duplicate" : "ok";
    return { ...l, status };
  });
  // Rows repeated inside the file itself are real (two identical coffees) only
  // if you meant them: flag later copies of a hash as duplicates too.
  const seen = new Set<string>();
  for (const l of classified) {
    if (l.status !== "ok" || !l.hash) continue;
    if (seen.has(l.hash)) l.status = "duplicate";
    else seen.add(l.hash);
  }
  const ok = classified.filter((l) => l.status === "ok");
  const dup = classified.filter((l) => l.status === "duplicate").length;
  const bad = classified.filter((l) => l.status === "error").length;

  async function check() {
    setChecking(true);
    const hashes = lines.map((l) => l.hash).filter((h): h is string => h !== null);
    const found = await findExistingImportHashes(hashes);
    setExisting(new Set(found));
    setChecking(false);
  }

  async function runImport() {
    if (!account) return;
    setImporting(true);
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    for (let i = 0; i < ok.length; i += 100) {
      const chunk = ok.slice(i, i + 100);
      const res = await importTransactions({
        accountId,
        currency: account.currency,
        categoryId: categoryId || undefined,
        rows: chunk.map((l) => ({
          date: l.date!,
          amountMinor: l.amountMinor!,
          description: l.description,
          hash: l.hash!,
        })),
      });
      if (!res.ok) {
        toast.error(res.message);
        break;
      }
      imported += res.imported;
      skipped += res.skipped;
      failed += res.failed.length;
    }
    setImporting(false);
    if (imported > 0) {
      toast.success(
        `Imported ${imported} ${imported === 1 ? "transaction" : "transactions"}${skipped ? `, skipped ${skipped} duplicates` : ""}${failed ? `, ${failed} failed` : ""}.`
      );
      push("/finance/transactions");
    } else {
      toast.error(failed ? `Nothing imported: ${failed} rows failed.` : "Nothing new to import.");
    }
  }

  return (
    <div className="grid gap-6">
      <Panel>
        <PanelHeader title="1. Pick the statement" summary="Bank CSV, any delimiter" />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Account" htmlFor="imp-account" hint="Imported rows use this account and its currency.">
            <AccountDropdown id="imp-account" accounts={accounts} value={accountId} onChange={setAccountId} allowNone={false} />
          </Field>
          <Field label="Category for every row" htmlFor="imp-cat" hint="Optional. You can recategorise later.">
            <CategoryDropdown id="imp-cat" categories={categories} value={categoryId} onChange={setCategoryId} />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-2">
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
            <Button variant="outline" onClick={() => fileInput.current?.click()}>
              <Upload className="size-3.5" aria-hidden />
              {parsed ? "Choose another file" : "Choose CSV file"}
            </Button>
            <span className="truncate text-sm text-muted">
              {fileName ? `${fileName} · ${parsed?.rows.length ?? 0} rows` : "No file chosen"}
            </span>
          </div>
        </div>
      </Panel>

      {parsed && (
        <Panel>
          <PanelHeader title="2. Map the columns" />
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <Field label="Date column" htmlFor="m-date">
              <Dropdown id="m-date" options={columnOptions} value={dateCol} onChange={setDateCol} />
            </Field>
            <Field label="Date format" htmlFor="m-fmt">
              <Dropdown id="m-fmt" options={DATE_FORMATS} value={dateFormat} onChange={(v) => setDateFormat(v as StatementDateFormat)} searchThreshold={0} />
            </Field>
            <Field label="Description column" htmlFor="m-desc">
              <Dropdown id="m-desc" options={columnOptions} value={descCol} onChange={setDescCol} />
            </Field>
            <div className="space-y-1.5">
              <span className="block text-[calc(13px*var(--text-scale,1))] font-medium text-muted">Amounts</span>
              <Segmented options={AMOUNT_MODES} value={mode} onChange={setMode} label="Amount layout" size="sm" />
            </div>
            {mode === "single" ? (
              <Field label="Amount column (+ in, − out)" htmlFor="m-amt">
                <Dropdown id="m-amt" options={columnOptions} value={amountCol} onChange={setAmountCol} />
              </Field>
            ) : (
              <>
                <Field label="Debit column (money out)" htmlFor="m-deb">
                  <Dropdown id="m-deb" options={columnOptions} value={debitCol} onChange={setDebitCol} />
                </Field>
                <Field label="Credit column (money in)" htmlFor="m-cred">
                  <Dropdown id="m-cred" options={columnOptions} value={creditCol} onChange={setCreditCol} />
                </Field>
              </>
            )}
          </div>
        </Panel>
      )}

      {parsed && mapping && (
        <Panel>
          <PanelHeader
            title="3. Preview"
            summary={
              <span className="tabular-nums">
                {ok.length} new · {dup} duplicates · {bad} unreadable
              </span>
            }
            action={
              <Button variant="outline" size="sm" onClick={check} disabled={checking}>
                {checking && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
                Check for duplicates
              </Button>
            }
          />
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
            {classified.slice(0, 300).map((l) => (
              <li key={l.rowIndex} className={cn("flex items-center gap-3 px-4 py-2 text-sm", l.status !== "ok" && "opacity-60")}>
                <span className="w-[5.25rem] shrink-0 tabular-nums text-muted">{l.date ? formatDateTR(l.date) : "—"}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{l.error ?? (l.description || "—")}</span>
                {l.status === "duplicate" && <span className="shrink-0 text-xs text-amber">Duplicate</span>}
                {l.status === "error" && <span className="shrink-0 text-xs text-danger">Skipped</span>}
                <span className="shrink-0 text-right">
                  <Money minor={l.amountMinor} currency={account?.currency ?? "TRY"} tone="auto" signed />
                </span>
              </li>
            ))}
          </ul>
          {classified.length > 300 && (
            <p className="border-t border-line px-4 py-2 text-xs text-faint">
              Showing the first 300 of {classified.length} rows. All of them are imported.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <Button variant="primary" disabled={importing || ok.length === 0 || !account} onClick={runImport}>
              {importing && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              Import {ok.length} {ok.length === 1 ? "transaction" : "transactions"}
            </Button>
            <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
              Duplicates are matched on date, amount, description and account. Run the duplicate check first.
            </p>
          </div>
        </Panel>
      )}
    </div>
  );
}
