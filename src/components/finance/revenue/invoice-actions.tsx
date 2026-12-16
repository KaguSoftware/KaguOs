"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { CreateOverlay } from "@/components/ui/create";
import { LinkButton } from "@/components/ui/link-button";
import { useAction } from "@/lib/use-action";
import { markInvoiceSent, setOfficialNumber, voidInvoice } from "@/lib/fin/actions/invoices";

/** The invoice's verbs: official number, mark sent, record a payment, void. */
export function InvoiceActions({
  invoiceId,
  officialNumber,
  canSend,
  canPay,
  canVoid,
}: {
  invoiceId: string;
  officialNumber: string | null;
  canSend: boolean;
  canPay: boolean;
  canVoid: boolean;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [number, setNumber] = useState(officialNumber ?? "");
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const dirty = number.trim() !== (officialNumber ?? "");

  return (
    <div className="space-y-5">
      <Field
        label="e-Fatura / e-Arşiv number"
        htmlFor="official-number"
        hint="The number your accountant or provider issued."
      >
        <div className="flex gap-2">
          <Input
            id="official-number"
            value={number}
            maxLength={60}
            placeholder="Not issued yet"
            onChange={(e) => setNumber(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && dirty) {
                e.preventDefault();
                run(() => setOfficialNumber(invoiceId, number), { success: "Official number saved." });
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!dirty || pending}
            onClick={() => run(() => setOfficialNumber(invoiceId, number), { success: "Official number saved." })}
          >
            <Check className="size-3.5" aria-hidden />
            Save
          </Button>
        </div>
      </Field>

      <div className="flex flex-wrap gap-2">
        {canPay && <LinkButton href={`/finance/invoices/${invoiceId}/pay`}>Record payment</LinkButton>}
        {canSend && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => markInvoiceSent(invoiceId), { success: "Marked as sent." })}
          >
            Mark sent
          </Button>
        )}
        {canVoid && (
          <Button type="button" variant="danger" disabled={pending} onClick={() => setVoidOpen(true)}>
            Void invoice
          </Button>
        )}
      </div>

      <CreateOverlay
        title="Void invoice"
        hint="Voiding keeps the invoice in the books, marked void, with your reason. It can't be undone."
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
      >
        <div className="space-y-5">
          <Field label="Reason" htmlFor="void-reason">
            <Textarea
              id="void-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Issued to the wrong entity, replaced by 2026-0042"
            />
          </Field>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="danger"
              disabled={pending || !reason.trim()}
              onClick={() =>
                run(() => voidInvoice(invoiceId, reason), {
                  success: "Invoice voided.",
                  onSuccess: () => {
                    setVoidOpen(false);
                    router.refresh();
                  },
                })
              }
            >
              Void invoice
            </Button>
            <Button type="button" variant="ghost" onClick={() => setVoidOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </CreateOverlay>
    </div>
  );
}
