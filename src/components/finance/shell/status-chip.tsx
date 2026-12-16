import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { InvoiceStatus, TransactionStatus } from "@/lib/fin/types";

const TX_TONE: Record<TransactionStatus, BadgeTone> = {
  posted: "green",
  pending: "amber",
  void: "faint",
};
const TX_LABEL: Record<TransactionStatus, string> = {
  posted: "Posted",
  pending: "Pending",
  void: "Void",
};

export function TransactionStatusChip({ status }: { status: TransactionStatus }) {
  return <Badge tone={TX_TONE[status]}>{TX_LABEL[status]}</Badge>;
}

const INV_TONE: Record<InvoiceStatus, BadgeTone> = {
  draft: "faint",
  sent: "info",
  partially_paid: "amber",
  paid: "green",
  overdue: "danger",
  void: "faint",
};
const INV_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

export function InvoiceStatusChip({ status }: { status: InvoiceStatus }) {
  return <Badge tone={INV_TONE[status]}>{INV_LABEL[status]}</Badge>;
}

/** A generic chip for anything else (milestone, deal stage, project status). */
export function StatusChip({ tone = "neutral", children }: { tone?: BadgeTone; children: React.ReactNode }) {
  return <Badge tone={tone}>{children}</Badge>;
}
