/* No "use client" here: the Review page reads these on the server. */

export type ReviewFlagView = {
  id: string;
  kind: "reclassify_partner_ledger" | "possible_double_count" | "other";
  note: string;
  resolved_at: string | null;
  resolution_note: string | null;
};

export const FLAG_TITLE: Record<ReviewFlagView["kind"], string> = {
  reclassify_partner_ledger: "Needs reclassification → partner ledger",
  possible_double_count: "Possible double count",
  other: "Needs review",
};
