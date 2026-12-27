"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { NumberInput } from "@/components/ui/number-input";
import { usePendingPush } from "@/components/shell/route-progress";
import { isTouchDevice } from "@/lib/use-touch";
import {
  AccountDropdown,
  AmountInput,
  CategoryDropdown,
  CounterpartyDropdown,
  CurrencyDropdown,
  FxBadge,
  Money,
  ProjectDropdown,
  type AccountOption,
  type CategoryOption,
  type CounterpartyOption,
  type ProjectOption,
} from "@/components/finance/shell";
import {
  createTransaction,
  previewTransaction,
  setTransactionAttachment,
  type FxPreview,
} from "@/lib/fin/actions/transactions";
import type { ActionResult } from "@/lib/actions/account";
import { RECEIPT_ACCEPT, uploadTransactionFiles } from "@/components/finance/transactions/detail-actions";
import { Button } from "@/components/ui/button";
import { Paperclip, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CategoryKind, Direction, FxSource } from "@/lib/fin/types";

const DIRECTIONS = [
  { key: "out", label: "Money out" },
  { key: "in", label: "Money in" },
  { key: "transfer", label: "Transfer" },
] as const;

const STATUSES = [
  { key: "posted", label: "Posted" },
  { key: "pending", label: "Pending" },
] as const;

const KDV_OPTIONS = [
  { value: "", label: "No KDV", hint: "No split is stored" },
  { value: "0", label: "0%" },
  { value: "100", label: "1%" },
  { value: "1000", label: "10%" },
  { value: "2000", label: "20%" },
];

const KINDS: Record<Direction, CategoryKind[]> = {
  in: ["income", "equity"],
  out: ["expense", "equity"],
  transfer: [],
};

export type TransactionFormRef = {
  accounts: AccountOption[];
  categories: CategoryOption[];
  counterparties: CounterpartyOption[];
  projects: ProjectOption[];
  currencies: string[];
};

/**
 * Fast entry. Enter in any text field submits; the date is today, the account
 * is the first one, the currency follows the account, and for a foreign
 * currency the TRY side previews live through the write service (confirm:false)
 * so what you see is exactly what will be stored. A manual rate is possible but
 * only with a reason.
 */
export function NewTransactionForm({
  refData,
  today,
  defaultKdvBp,
  carry,
}: {
  refData: TransactionFormRef;
  today: string;
  defaultKdvBp: number;
  /** Set when "Add another after saving" brought you here: keep date, direction and account. */
  carry?: { date?: string; direction?: Direction; accountId?: string };
}) {
  const router = useRouter();
  const push = usePendingPush();
  const amountRef = useRef<HTMLDivElement>(null);

  // Default to a lira account: almost everything the company records is in TRY,
  // and "first account" was whichever row the database returned first (the EUR
  // legacy ledger, in practice), which made every fresh form start in euros.
  const firstAccount =
    refData.accounts.find((a) => !a.archived_at && a.id === carry?.accountId) ??
    refData.accounts.find((a) => !a.archived_at && a.currency === "TRY") ??
    refData.accounts.find((a) => !a.archived_at);
  const [direction, setDirection] = useState<Direction>(carry?.direction ?? "out");
  // Batch entry (a backlog of receipts): after each save, a fresh form that keeps
  // the date, direction and account. Stays on while you keep adding.
  const [addAnother, setAddAnother] = useState(Boolean(carry));
  const [status, setStatus] = useState<"posted" | "pending">("posted");
  const [accountId, setAccountId] = useState(firstAccount?.id ?? "");
  const [counterId, setCounterId] = useState("");
  const [currency, setCurrency] = useState(firstAccount?.currency ?? refData.currencies[0] ?? "TRY");
  const [date, setDate] = useState(carry?.date ?? today);
  const [amountMinor, setAmountMinor] = useState<number | null>(null);
  const [kdv, setKdv] = useState("");
  const [manual, setManual] = useState(false);
  const [rate, setRate] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{ key: string; result: FxPreview } | null>(null);
  const [receipts, setReceipts] = useState<File[]>([]);

  // A new entry starts in the amount, on desktop only (a phone's keyboard would
  // cover the form before anyone asked to type).
  useEffect(() => {
    if (!isTouchDevice()) amountRef.current?.querySelector("input")?.focus();
  }, []);

  const foreign = currency !== "TRY";
  const key = `${date}|${currency}|${amountMinor}|${manual ? rate : ""}|${manual ? reason : ""}`;

  useEffect(() => {
    if (!foreign || !amountMinor || !date) return;
    const timer = setTimeout(async () => {
      const result = await previewTransaction({
        occurred_on: date,
        currency,
        amount_minor: amountMinor,
        fx_rate_override: manual && rate ? rate : undefined,
        fx_override_reason: manual && reason ? reason : undefined,
      });
      setPreview({ key, result });
    }, 350);
    return () => clearTimeout(timer);
  }, [foreign, amountMinor, date, currency, manual, rate, reason, key]);

  const shown = foreign && preview?.key === key ? preview.result : null;
  const accountOptions = refData.accounts;
  const counterOptions = useMemo(
    () => accountOptions.filter((a) => a.id !== accountId),
    [accountOptions, accountId]
  );

  /** Receipts go up inside the action, once the row exists, so the form stays pending until they are stored. */
  async function recordWithReceipts(prev: ActionResult, formData: FormData): Promise<ActionResult> {
    const result = await createTransaction(prev, formData);
    if (!result?.ok || !result.id || receipts.length === 0) return result;
    // The entry is saved whatever happens here: never throw, or it gets recorded twice.
    const problems: string[] = [];
    try {
      const { last, errors } = await uploadTransactionFiles(result.id, receipts);
      problems.push(...errors);
      if (last) {
        const saved = await setTransactionAttachment(result.id, last);
        if (saved && !saved.ok) problems.push(saved.message);
      }
    } catch {
      problems.push("The receipts could not be uploaded.");
    }
    if (problems.length === 0) return result;
    return { ...result, message: `${result.message} Not every receipt was attached: ${problems.join(" ")} Add them on the entry's page.` };
  }

  return (
    <CreateForm
      action={recordWithReceipts}
      fieldLabels={{ amount_minor: "Amount", description: "Description" }}
      submitLabel="Record transaction"
      onCancel={() => router.back()}
      onDone={(result) => {
        if (addAnother) {
          // A fresh form (new key) that keeps date, direction and account.
          const q = new URLSearchParams({ again: String(Date.now()), d: date, dir: direction, acct: accountId });
          push(`/finance/transactions/new?${q}`);
          return;
        }
        // With receipts you land ON the row to see them attached; otherwise the list.
        push(receipts.length && result.id ? `/finance/transactions/${result.id}` : "/finance/transactions");
      }}
    >
      <input type="hidden" name="direction" value={direction} />
      <input type="hidden" name="status" value={status} />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented options={DIRECTIONS} value={direction} onChange={setDirection} label="Direction" />
        <Segmented options={STATUSES} value={status} onChange={setStatus} label="Status" size="sm" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" htmlFor="tx-amount">
          <div ref={amountRef}>
            <AmountInput id="tx-amount" name="amount_minor" currency={currency} onMinorChange={setAmountMinor} />
          </div>
        </Field>
        <Field label="Currency" htmlFor="tx-currency">
          <CurrencyDropdown id="tx-currency" name="currency" currencies={refData.currencies} value={currency} onChange={setCurrency} />
        </Field>
      </div>

      {foreign && (
        <div className="min-h-[1.5rem] space-y-3 rounded-md border border-line bg-surface p-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-muted">TRY equivalent</span>
            {shown?.ok ? (
              <>
                <Money minor={shown.amountTryMinor} currency="TRY" className="font-medium text-ink" />
                <FxBadge
                  rate={shown.fxRate}
                  rateDate={shown.fxRateDate}
                  source={shown.fxSource as FxSource | null}
                  currency={currency}
                />
              </>
            ) : shown && !shown.ok ? (
              <span className="text-danger">{shown.error}</span>
            ) : (
              <span className="text-faint">{amountMinor ? "Looking up the rate…" : "Enter an amount"}</span>
            )}
          </div>
          {shown?.ok && shown.warnings.map((w) => (
            <p key={w} className="text-[calc(13px*var(--text-scale,1))] text-amber">{w}</p>
          ))}
          <Checkbox
            label="Use a manual rate (e.g. agreed in the contract)"
            checked={manual}
            onChange={(e) => setManual(e.target.checked)}
          />
          {manual && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`Rate (TRY per 1 ${currency})`} htmlFor="tx-rate">
                <NumberInput id="tx-rate" name="fx_rate_override" decimals={4} onValueChange={setRate} suffix="₺" />
              </Field>
              <Field label="Reason (required)" htmlFor="tx-reason">
                <Input id="tx-reason" name="fx_override_reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
              </Field>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" htmlFor="tx-date">
          <DatePicker id="tx-date" name="occurred_on" value={date} onChange={(v) => setDate(v || today)} />
        </Field>
        <Field label={direction === "transfer" ? "From account" : "Account"} htmlFor="tx-account">
          <AccountDropdown
            id="tx-account"
            name="account_id"
            accounts={accountOptions}
            value={accountId}
            allowNone={direction !== "transfer"}
            onChange={(id) => {
              setAccountId(id);
              const acc = accountOptions.find((a) => a.id === id);
              if (acc) setCurrency(acc.currency);
              if (id === counterId) setCounterId("");
            }}
          />
        </Field>
      </div>

      {direction === "transfer" ? (
        <Field label="To account" htmlFor="tx-counter">
          <AccountDropdown
            id="tx-counter"
            name="counter_account_id"
            accounts={counterOptions}
            value={counterId}
            onChange={setCounterId}
            allowNone={false}
          />
        </Field>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="tx-category">
              <CategoryDropdown id="tx-category" name="category_id" categories={refData.categories} kinds={KINDS[direction]} />
            </Field>
            <Field label={direction === "in" ? "Client" : "Vendor"} htmlFor="tx-counterparty">
              <CounterpartyDropdown id="tx-counterparty" name="counterparty_id" counterparties={refData.counterparties} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project" htmlFor="tx-project">
              <ProjectDropdown id="tx-project" name="fin_project_id" projects={refData.projects} />
            </Field>
            <Field
              label="KDV"
              htmlFor="tx-kdv"
              hint={`Default rate is ${defaultKdvBp / 100}%. Pick one to store the net / KDV split.`}
            >
              <Dropdown id="tx-kdv" name="kdv_bp" options={KDV_OPTIONS} value={kdv} onChange={setKdv} searchThreshold={0} />
            </Field>
          </div>
          {kdv !== "" && (
            <Checkbox name="amount_includes_kdv" defaultChecked label="The amount already includes KDV (gross)" />
          )}
        </>
      )}

      <Field label="Description" htmlFor="tx-description">
        <Textarea id="tx-description" name="description" rows={2} maxLength={1000} placeholder="What was this for?" />
      </Field>

      <ReceiptPicker files={receipts} onChange={setReceipts} />

      <Checkbox
        label="Add another after saving (keeps the date, direction and account)"
        checked={addAnother}
        onChange={(e) => setAddAnother(e.target.checked)}
      />
    </CreateForm>
  );
}

/**
 * Receipts staged on the create form: pick, drop, or paste a screenshot.
 * Nothing uploads here — there is no transaction id to file them under yet.
 * They go up in recordWithReceipts, once the row exists.
 */
function ReceiptPicker({ files, onChange }: { files: File[]; onChange: (next: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: File[]) => {
    const ok = list.filter((f) => f.type === "application/pdf" || f.type.startsWith("image/") || /\.(pdf|heic|heif)$/i.test(f.name));
    if (ok.length) onChange([...files, ...ok]);
  };
  // Ctrl+V a screenshot anywhere on the page while the form is open. Text
  // pastes (no files on the clipboard) pass through to the focused field.
  const addRef = useRef(add);
  useEffect(() => {
    addRef.current = add;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (!pasted.length) return;
      e.preventDefault();
      addRef.current(pasted);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  return (
    <Field label="Receipts" htmlFor="tx-receipts" hint="PDFs, photos or screenshots. Paste a screenshot with Ctrl+V. Kept private.">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "rounded-md border border-dashed p-3 transition-colors duration-150",
          over ? "border-primary bg-primary/5" : "border-line-strong"
        )}
      >
        <input
          ref={input}
          id="tx-receipts"
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          accept={RECEIPT_ACCEPT}
          onChange={(e) => {
            add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <span
              key={`${f.name}-${i}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-raised px-2.5 py-1 text-[calc(13px*var(--text-scale,1))] text-ink"
            >
              <Paperclip className="size-3.5 shrink-0 text-faint" aria-hidden />
              <span className="max-w-48 truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="relative rounded p-0.5 text-faint after:absolute after:-inset-3 after:content-[''] hover:text-ink"
              >
                <X className="size-3" aria-hidden />
              </button>
            </span>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
            <Paperclip className="size-3.5" aria-hidden />
            {files.length ? "Add more" : "Attach a receipt"}
          </Button>
        </div>
      </div>
    </Field>
  );
}
