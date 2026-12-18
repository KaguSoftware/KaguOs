"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { NumberInput } from "@/components/ui/number-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import { usePendingPush } from "@/components/shell/route-progress";
import {
  AmountInput,
  CounterpartyDropdown,
  CurrencyDropdown,
  FxBadge,
  Money,
  ProjectDropdown,
} from "@/components/finance/shell";
import { createInvoice, previewInvoice, type InvoicePreview } from "@/lib/fin/actions/invoices";
import { fromNet } from "@/lib/fin/kdv";
import { formatBp } from "@/lib/fin/format";
import type { FxSource } from "@/lib/fin/types";

export type InvoiceFormMilestone = {
  id: string;
  fin_project_id: string;
  name: string;
  amount_minor: number | null;
  currency: string | null;
};

type ProjectLite = { id: string; name: string; counterparty_id: string | null; currency: string | null };

const KDV_STEPS = [0, 100, 1000, 2000];

export function NewInvoiceForm({
  counterparties,
  projects,
  milestones,
  currencies,
  defaultKdvBp,
  today,
}: {
  counterparties: { id: string; name: string; type?: "client" | "vendor" | "both"; default_currency?: string | null }[];
  projects: ProjectLite[];
  milestones: InvoiceFormMilestone[];
  currencies: string[];
  defaultKdvBp: number;
  today: string;
}) {
  const router = useRouter();
  const push = usePendingPush();

  const [counterparty, setCounterparty] = useState("");
  const [project, setProject] = useState("");
  const [currency, setCurrency] = useState(currencies[0] ?? "TRY");
  const [kdvBp, setKdvBp] = useState(String(defaultKdvBp));
  const [issueDate, setIssueDate] = useState(today);
  const [netMinor, setNetMinor] = useState<number | null>(null);
  const [netSeed, setNetSeed] = useState<{ key: number; minor: number | null }>({ key: 0, minor: null });
  const [picked, setPicked] = useState<string[]>([]);
  const [status, setStatus] = useState<"draft" | "sent">("draft");
  const [rate, setRate] = useState("");
  const [preview, setPreview] = useState<{ key: string; result: InvoicePreview } | null>(null);

  const kdvOptions = [...new Set([...KDV_STEPS, Number(kdvBp)])]
    .sort((a, b) => a - b)
    .map((bp) => ({ value: String(bp), label: formatBp(bp) }));

  const split = netMinor ? fromNet(netMinor, Number(kdvBp)) : null;
  const projectMilestones = milestones.filter((m) => m.fin_project_id === project);

  function pickProject(id: string) {
    setProject(id);
    setPicked([]);
    const p = projects.find((x) => x.id === id);
    if (p) {
      if (p.counterparty_id && !counterparty) setCounterparty(p.counterparty_id);
      if (p.currency && currencies.includes(p.currency)) setCurrency(p.currency);
    }
  }

  function toggleMilestone(id: string, on: boolean) {
    const next = on ? [...picked, id] : picked.filter((x) => x !== id);
    setPicked(next);
    const chosen = projectMilestones.filter((m) => next.includes(m.id) && m.amount_minor && m.currency);
    if (chosen.length === 0) return;
    const cur = chosen[0].currency!;
    if (chosen.every((m) => m.currency === cur)) {
      if (currencies.includes(cur)) setCurrency(cur);
      const sum = chosen.reduce((s, m) => s + (m.amount_minor ?? 0), 0);
      setNetSeed((s) => ({ key: s.key + 1, minor: sum }));
      setNetMinor(sum);
    }
  }

  // TRY preview through the same write service the save will use (confirm:false).
  const previewKey = `${currency}|${netMinor}|${kdvBp}|${issueDate}|${rate}`;
  useEffect(() => {
    if (currency === "TRY" || !netMinor || !issueDate) return;
    const timer = setTimeout(async () => {
      const result = await previewInvoice({
        currency,
        net_minor: netMinor,
        kdv_bp: Number(kdvBp),
        issue_date: issueDate,
        fx_rate_override: rate || undefined,
      });
      setPreview({ key: previewKey, result });
    }, 350);
    return () => clearTimeout(timer);
  }, [currency, netMinor, kdvBp, issueDate, rate, previewKey]);

  const livePreview = preview?.key === previewKey ? preview.result : null;

  return (
    <CreateForm
      action={createInvoice}
      fieldLabels={{
        counterparty_id: "Client",
        net: "Net amount",
        due_date: "Due date",
        official_number: "Official number",
      }}
      submitLabel={status === "sent" ? "Create and mark sent" : "Save draft"}
      onCancel={() => router.back()}
      onDone={() => push("/finance/invoices")}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client" htmlFor="inv-client">
          <CounterpartyDropdown
            id="inv-client"
            name="counterparty_id"
            counterparties={counterparties.filter((c) => c.type !== "vendor")}
            value={counterparty}
            onChange={setCounterparty}
            noneLabel="No client"
          />
        </Field>
        <Field label="Project" htmlFor="inv-project">
          <ProjectDropdown
            id="inv-project"
            name="fin_project_id"
            projects={projects}
            value={project}
            onChange={pickProject}
          />
        </Field>
      </div>

      {projectMilestones.length > 0 && (
        <Field label="Milestones to bill" hint="Ticking milestones fills in the net amount. They flip to invoiced on save.">
          <div className="space-y-1 rounded-md border border-line bg-raised/40 p-3">
            {projectMilestones.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3">
                <Checkbox
                  label={m.name}
                  checked={picked.includes(m.id)}
                  onChange={(e) => toggleMilestone(m.id, e.target.checked)}
                />
                {m.amount_minor != null && m.currency && (
                  <Money minor={m.amount_minor} currency={m.currency} className="text-sm text-muted" />
                )}
              </div>
            ))}
            {picked.map((id) => (
              <input key={id} type="hidden" name="milestone_ids" value={id} />
            ))}
          </div>
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Issue date" htmlFor="inv-issue" hint="Empty = today.">
          <DatePicker id="inv-issue" name="issue_date" value={issueDate} onChange={setIssueDate} />
        </Field>
        <Field label="Due date" htmlFor="inv-due">
          <DatePicker id="inv-due" name="due_date" placeholder="No due date" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Currency" htmlFor="inv-currency">
          <CurrencyDropdown
            id="inv-currency"
            name="currency"
            currencies={currencies}
            value={currency}
            onChange={setCurrency}
          />
        </Field>
        <Field label="Net amount" htmlFor="inv-net" hint="Before KDV.">
          <AmountInput
            key={netSeed.key}
            id="inv-net"
            name="net"
            currency={currency}
            defaultMinor={netSeed.minor}
            onMinorChange={setNetMinor}
          />
        </Field>
        <Field label="KDV rate" htmlFor="inv-kdv">
          <Dropdown
            id="inv-kdv"
            name="kdv_bp"
            options={kdvOptions}
            value={kdvBp}
            onChange={setKdvBp}
            searchThreshold={0}
          />
        </Field>
      </div>

      {/* Fixed height: the figures change, the box doesn't, so nothing jumps. */}
      <div className="min-h-[7.5rem] rounded-lg border border-line bg-surface px-4 py-3" aria-live="polite">
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-[calc(12px*var(--text-scale,1))] text-faint">Net</dt>
            <dd className="mt-0.5 tabular-nums">{split ? <Money minor={split.net} currency={currency} /> : "-"}</dd>
          </div>
          <div>
            <dt className="text-[calc(12px*var(--text-scale,1))] text-faint">KDV {formatBp(Number(kdvBp))}</dt>
            <dd className="mt-0.5 tabular-nums">{split ? <Money minor={split.kdv} currency={currency} /> : "-"}</dd>
          </div>
          <div>
            <dt className="text-[calc(12px*var(--text-scale,1))] text-faint">Gross</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">
              {split ? <Money minor={split.gross} currency={currency} /> : "-"}
            </dd>
          </div>
        </dl>
        <div className="mt-3 border-t border-line pt-3 text-sm">
          {currency === "TRY" ? (
            <span className="text-faint">Issued in TRY, no conversion.</span>
          ) : !split ? (
            <span className="text-faint">Enter an amount to see the TRY value.</span>
          ) : livePreview === null ? (
            <span className="text-faint">Looking up the TCMB rate…</span>
          ) : !livePreview.ok ? (
            <span className="text-danger">{livePreview.error}</span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-faint">In TRY</span>
              <Money minor={livePreview.gross_try_minor} currency="TRY" className="font-medium" />
              <FxBadge
                rate={livePreview.fx_rate}
                rateDate={livePreview.fx_rate_date}
                source={livePreview.fx_source as FxSource | null}
                currency={currency}
              />
            </span>
          )}
        </div>
      </div>

      {currency !== "TRY" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rate override" htmlFor="inv-rate" hint="Only for a rate agreed in the contract. Empty = TCMB.">
            <NumberInput
              id="inv-rate"
              name="fx_rate_override"
              decimals={4}
              placeholder="Use TCMB"
              onValueChange={setRate}
            />
          </Field>
          <Field label="Reason for the override" htmlFor="inv-rate-reason">
            <Input id="inv-rate-reason" name="fx_override_reason" maxLength={500} placeholder="e.g. Rate fixed in the contract" />
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Internal number" htmlFor="inv-internal" hint="Empty = numbered automatically.">
          <Input id="inv-internal" name="internal_number" maxLength={60} placeholder="Auto" />
        </Field>
        <Field label="e-Fatura / e-Arşiv number" htmlFor="inv-official" hint="Add it now or when your accountant issues it.">
          <Input id="inv-official" name="official_number" maxLength={60} placeholder="Official number" />
        </Field>
      </div>

      <Field label="Status">
        <Segmented
          label="Invoice status"
          value={status}
          onChange={setStatus}
          options={[
            { key: "draft", label: "Draft" },
            { key: "sent", label: "Sent" },
          ]}
        />
        <input type="hidden" name="status" value={status} />
      </Field>

      <Field label="Notes" htmlFor="inv-notes">
        <Textarea id="inv-notes" name="notes" rows={3} maxLength={2000} />
      </Field>
    </CreateForm>
  );
}
