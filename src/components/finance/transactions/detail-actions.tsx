"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ConfirmSheet } from "@/components/ui/sheet";
import { SignedFileLink } from "@/components/ui/signed-file-link";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/lib/use-action";
import { useConfirm } from "@/lib/use-confirm";
import { createClient } from "@/lib/supabase/client";
import { usePendingPush } from "@/components/shell/route-progress";
import {
  CategoryDropdown,
  CounterpartyDropdown,
  ProjectDropdown,
  type CategoryOption,
  type CounterpartyOption,
  type ProjectOption,
} from "@/components/finance/shell";
import {
  reverseTransactionAction,
  setTransactionAttachment,
  updateTransactionDetails,
  voidTransactionAction,
} from "@/lib/fin/actions/transactions";
import type { CategoryKind, Direction, TransactionStatus } from "@/lib/fin/types";

const KINDS: Record<Direction, CategoryKind[] | undefined> = {
  in: ["income", "equity"],
  out: ["expense", "equity"],
  transfer: undefined,
};

/** Reverse (posted) or void (pending). Both confirm first; reverse also asks why. */
export function StatusActions({
  id,
  status,
  alreadyReversed,
  isReversal,
  today,
}: {
  id: string;
  status: TransactionStatus;
  alreadyReversed: boolean;
  isReversal: boolean;
  today: string;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState(false);
  const voidConfirm = useConfirm(
    () => run(() => voidTransactionAction(id), { success: "Voided.", onSuccess: () => router.refresh() }),
    3000,
    { title: "Void this pending entry?", confirmLabel: "Void", message: "It will never be posted." }
  );

  if (status === "void") return null;

  if (status === "pending") {
    return (
      <>
        <Button variant="danger" onClick={voidConfirm.trigger} disabled={pending}>
          {voidConfirm.armed ? "Click again to void" : "Void"}
        </Button>
        <ConfirmSheet {...voidConfirm.sheetProps} />
      </>
    );
  }

  if (alreadyReversed) return <span className="text-sm text-faint">Already reversed</span>;
  if (isReversal) return <span className="text-sm text-faint">This entry is a reversal</span>;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        Reverse…
      </Button>
      {open && (
        <div className="mt-3 w-full space-y-3 rounded-md border border-line bg-surface p-3 sm:max-w-md">
          <p className="text-[calc(13px*var(--text-scale,1))] text-muted">
            Posts a new entry that offsets this one. The original stays in the ledger.
          </p>
          <Field label="Reason (required)" htmlFor="rev-reason">
            <Input id="rev-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          </Field>
          <Field label="Date of the reversal" htmlFor="rev-date">
            <DatePicker id="rev-date" name="rev_date" value={date} onChange={(v) => setDate(v || today)} />
          </Field>
          <Button
            variant="danger"
            disabled={pending || !reason.trim()}
            onClick={() =>
              run(() => reverseTransactionAction({ transactionId: id, reason, occurredOn: date }), {
                onSuccess: () => {
                  setOpen(false);
                  router.refresh();
                },
                success: "Reversed.",
              })
            }
          >
            {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            Post reversal
          </Button>
        </div>
      )}
    </>
  );
}

/** Descriptive fields stay editable after posting; money fields never do. */
export function DetailsEditor({
  id,
  direction,
  description,
  categoryId,
  counterpartyId,
  projectId,
  categories,
  counterparties,
  projects,
}: {
  id: string;
  direction: Direction;
  description: string;
  categoryId: string;
  counterpartyId: string;
  projectId: string;
  categories: CategoryOption[];
  counterparties: CounterpartyOption[];
  projects: ProjectOption[];
}) {
  const { pending, run } = useAction();
  const [desc, setDesc] = useState(description);
  const [cat, setCat] = useState(categoryId);
  const [cp, setCp] = useState(counterpartyId);
  const [proj, setProj] = useState(projectId);
  const dirty = desc !== description || cat !== categoryId || cp !== counterpartyId || proj !== projectId;
  return (
    <Panel>
      <PanelHeader title="Details" summary="Amounts are locked once posted" />
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        <Field label="Description" htmlFor="d-desc" className="sm:col-span-2">
          <Input id="d-desc" value={desc} maxLength={1000} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        <Field label="Category" htmlFor="d-cat">
          <CategoryDropdown id="d-cat" categories={categories} kinds={KINDS[direction]} value={cat} onChange={setCat} />
        </Field>
        <Field label="Counterparty" htmlFor="d-cp">
          <CounterpartyDropdown id="d-cp" counterparties={counterparties} value={cp} onChange={setCp} />
        </Field>
        <Field label="Project" htmlFor="d-proj">
          <ProjectDropdown id="d-proj" projects={projects} value={proj} onChange={setProj} />
        </Field>
        <div className="flex items-end">
          <Button
            variant="primary"
            disabled={!dirty || pending}
            onClick={() =>
              run(
                () =>
                  updateTransactionDetails({
                    id,
                    description: desc,
                    category_id: cat,
                    counterparty_id: cp,
                    fin_project_id: proj,
                  }),
                { success: "Saved." }
              )
            }
          >
            {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            Save details
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export const RECEIPT_ACCEPT = "application/pdf,image/*,.heic,.heif,.pdf";
export const RECEIPT_MAX_BYTES = 15 * 1024 * 1024;

/**
 * Upload receipts for one transaction, browser → private `finance` bucket under
 * transactions/<id>/. Shared by the detail page and the create form, so both
 * paths name, size-check and store files identically. Returns the newest path
 * (to save as the row's primary attachment) and any per-file errors.
 */
export async function uploadTransactionFiles(
  id: string,
  list: File[]
): Promise<{ last: string | null; errors: string[] }> {
  let last: string | null = null;
  const errors: string[] = [];
  for (const file of list) {
    if (file.size > RECEIPT_MAX_BYTES) {
      errors.push(`${file.name} is over 15 MB.`);
      continue;
    }
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    const objectPath = `transactions/${id}/${Date.now()}-${safe}`;
    const { error } = await createClient()
      .storage.from("finance")
      .upload(objectPath, file, { contentType: file.type || undefined });
    if (error) errors.push(`Upload failed: ${error.message}`);
    else last = objectPath;
  }
  return { last, errors };
}

/**
 * Receipts, PDFs and screenshots. Files go browser → private `finance` bucket
 * under transactions/<id>/ (several per transaction); the folder IS the list,
 * and the newest upload is also saved as the row's primary attachment_path.
 * Downloads sign at click (SignedFileLink). The bucket has no delete policy, so
 * files are never removed, only replaced as primary.
 */
export function Attachment({ id, path }: { id: string; path: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const { run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<string[] | null>(null);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    let live = true;
    createClient()
      .storage.from("finance")
      .list(`transactions/${id}`, { limit: 100, sortBy: { column: "created_at", order: "desc" } })
      .then(({ data }) => {
        if (!live) return;
        const names = (data ?? []).filter((f) => f.name && !f.name.startsWith(".")).map((f) => `transactions/${id}/${f.name}`);
        // A legacy single path outside the folder still shows.
        if (path && !names.includes(path)) names.push(path);
        setFiles(names);
      });
    return () => {
      live = false;
    };
  }, [id, path, bump]);

  async function upload(list: File[]) {
    setUploading(true);
    const { last, errors } = await uploadTransactionFiles(id, list);
    errors.forEach((e) => toast.error(e));
    setUploading(false);
    if (last) {
      setBump((n) => n + 1);
      run(() => setTransactionAttachment(id, last), { success: list.length > 1 ? "Files attached." : "Attached.", onSuccess: () => router.refresh() });
    }
  }

  const label = (p: string) => p.split("/").pop()?.replace(/^\d+-/, "") ?? "Open file";

  return (
    <Panel>
      <PanelHeader title="Receipts and files" summary="PDFs, photos and screenshots, kept private" />
      <div className="space-y-3 p-4">
        <input
          ref={input}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          accept={RECEIPT_ACCEPT}
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length) void upload(picked);
            e.target.value = "";
          }}
        />
        {files === null ? (
          <p className="text-sm text-faint">Loading files…</p>
        ) : files.length === 0 ? (
          <p className="text-sm text-faint">No files yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {files.map((p) => (
              <li key={p}>
                <SignedFileLink
                  bucket="finance"
                  path={p}
                  className="chrome pressable inline-flex max-w-full items-center gap-1.5 rounded-md border border-line-strong px-3 py-1.5 text-sm text-ink hover:bg-raised"
                >
                  <Paperclip className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{label(p)}</span>
                </SignedFileLink>
              </li>
            ))}
          </ul>
        )}
        <Button variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()}>
          {uploading && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          Add files
        </Button>
      </div>
    </Panel>
  );
}

export function BackToList() {
  const push = usePendingPush();
  return (
    <Button variant="ghost" size="sm" onClick={() => push("/finance/transactions")}>
      ← All transactions
    </Button>
  );
}
