"use client";

import { useMemo, useRef, useState } from "react";
import { Download, Loader2, Upload } from "lucide-react";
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
import {
  importHash,
  isKaguFormat,
  kaguRowsFromParsed,
  mapStatementRows,
  parseStatement,
  planKaguImport,
} from "@/lib/fin/csv";
import type { KaguRefs, KaguRowPlan, KaguStatus, StatementDateFormat, StatementMapping } from "@/lib/fin/csv";
import { formatDateTR } from "@/lib/fin/format";
import {
  findExistingImportHashes,
  importKaguRows,
  importTransactions,
  loadKaguImportRefs,
} from "@/lib/fin/actions/transactions";
import { buttonClasses, cn } from "@/lib/utils";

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

const KAGU_LABEL: Record<KaguStatus, { text: string; tone: string }> = {
  ready: { text: "Ready", tone: "text-muted" },
  warning: { text: "Warning", tone: "text-amber" },
  duplicate_existing: { text: "Duplicate (in KaguOS)", tone: "text-amber" },
  duplicate_file: { text: "Duplicate (earlier in file)", tone: "text-amber" },
  error: { text: "Error", tone: "text-danger" },
};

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
  const [accountId, setAccountId] = useState(
    (accounts.find((a) => !a.archived_at && a.currency === "TRY") ?? accounts.find((a) => !a.archived_at))?.id ?? "",
  );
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
  const [kagu, setKagu] = useState<{ rows: string[][]; refs: KaguRefs } | null>(null);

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
    if (isKaguFormat(p.headers)) {
      const refs = await loadKaguImportRefs();
      if (!refs) {
        toast.error("Could not load accounts and categories. Try again.");
        return;
      }
      const rows = kaguRowsFromParsed(p.headers, p.rows);
      const hashes = planKaguImport(rows, refs, new Set()).flatMap((r) => (r.mapped ? [r.mapped.hash] : []));
      const found = await findExistingImportHashes(hashes);
      setFileName(file.name);
      setParsed(p);
      setKagu({ rows, refs });
      setExisting(new Set(found));
      return;
    }
    setKagu(null);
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

  const kaguPlan: KaguRowPlan[] = useMemo(
    () => (kagu ? planKaguImport(kagu.rows, kagu.refs, existing) : []),
    [kagu, existing]
  );
  const kaguReady = kaguPlan.filter((r) => r.status === "ready" || r.status === "warning");
  const kaguCount = (st: KaguStatus) => kaguPlan.filter((r) => r.status === st).length;

  async function runKaguImport() {
    if (!kagu) return;
    setImporting(true);
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    let rules = 0;
    for (let i = 0; i < kaguReady.length; i += 100) {
      const chunk = kaguReady.slice(i, i + 100);
      const res = await importKaguRows(chunk.map((r) => kagu.rows[r.rowIndex]));
      if (!res.ok) {
        toast.error(res.message);
        break;
      }
      imported += res.imported;
      skipped += res.skipped;
      failed += res.failed;
      rules += res.rulesCreated;
    }
    setImporting(false);
    if (imported > 0) {
      toast.success(
        `Imported ${imported} ${imported === 1 ? "transaction" : "transactions"}${rules ? `, ${rules} recurring ${rules === 1 ? "rule" : "rules"}` : ""}${skipped ? `, skipped ${skipped} duplicates` : ""}${failed ? `, ${failed} failed` : ""}.`
      );
      push("/finance/transactions");
    } else {
      toast.error(failed ? `Nothing imported: ${failed} rows failed.` : "Nothing new to import.");
    }
  }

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
        <PanelHeader title="1. Pick the file" summary="Bank CSV or KaguOS format" />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 *:min-w-0">
          <Field label="Account" htmlFor="imp-account" hint={kagu ? "Not used: each KaguOS row names its own account." : "Imported rows use this account and its currency."}>
            <AccountDropdown id="imp-account" accounts={accounts} value={accountId} onChange={setAccountId} allowNone={false} disabled={!!kagu} />
          </Field>
          <Field label="Category for every row" htmlFor="imp-cat" hint={kagu ? "Not used: each KaguOS row names its own category." : "Optional. You can recategorise later."}>
            <CategoryDropdown id="imp-cat" categories={categories} value={categoryId} onChange={setCategoryId} disabled={!!kagu} />
          </Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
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
            <a
              href="/finance-import-template.csv"
              download
              className={buttonClasses("ghost", "sm", "shrink-0")}
            >
              <Download className="size-3.5" aria-hidden />
              Download template
            </a>
            {fileName && (
              <span className="w-full min-w-0 truncate text-sm text-muted">
                {`${fileName} · ${parsed?.rows.length ?? 0} rows${kagu ? " · KaguOS format" : ""}`}
              </span>
            )}
          </div>
        </div>
      </Panel>

      {parsed && !kagu && (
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

      {kagu && (
        <Panel>
          <PanelHeader
            title="2. Preview"
            summary={
              <span className="tabular-nums">
                {kaguCount("ready")} ready · {kaguCount("warning")} warnings · {kaguCount("duplicate_existing")} in KaguOS ·{" "}
                {kaguCount("duplicate_file")} repeated · {kaguCount("error")} errors
              </span>
            }
          />
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
            {kaguPlan.slice(0, 300).map((r) => {
              const m = r.mapped;
              const label = KAGU_LABEL[r.status];
              const importable = r.status === "ready" || r.status === "warning";
              const notes = [
                r.error,
                ...(m?.warnings ?? []),
                m?.newVendor ? "new vendor" : null,
                r.ruleExists ? "recurring rule exists" : m?.recurring ? "adds recurring rule" : null,
              ].filter((x): x is string => !!x);
              return (
                <li key={r.rowIndex} className={cn("flex items-start gap-3 px-4 py-2 text-sm", !importable && "opacity-60")}>
                  <span className="w-[5.25rem] shrink-0 tabular-nums text-muted">{m ? formatDateTR(m.date) : "—"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">{m ? m.description || m.vendor || "—" : (kagu.rows[r.rowIndex][1] || kagu.rows[r.rowIndex][2] || "—")}</span>
                    {notes.length > 0 && <span className="block truncate text-xs text-faint">{notes.join(" · ")}</span>}
                  </span>
                  <span className={cn("shrink-0 text-xs", label.tone)}>{label.text}</span>
                  <span className="shrink-0 text-right">
                    {m && (
                      <Money minor={m.direction === "in" ? m.amountMinor : -m.amountMinor} currency={m.currency} tone="auto" signed />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {kaguPlan.length > 300 && (
            <p className="border-t border-line px-4 py-2 text-xs text-faint">
              Showing the first 300 of {kaguPlan.length} rows. All ready rows are imported.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <Button variant="primary" disabled={importing || kaguReady.length === 0} onClick={runKaguImport}>
              {importing && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              Import {kaguReady.length} {kaguReady.length === 1 ? "transaction" : "transactions"}
            </Button>
            <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
              Rows with a receipt number are matched on it; others on date, vendor, amount and currency.
            </p>
          </div>
        </Panel>
      )}

      {parsed && !kagu && mapping && (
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
