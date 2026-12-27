import type { BadgeTone } from "@/components/ui/badge";
import type { ContactStatus } from "@/lib/types";

/* No "use client" here: a server page reading a constant from a client module gets nothing. */

export const CONTACT_STATUS_LABEL: Record<ContactStatus, string> = {
  new: "New",
  contacted: "Contacted",
  negotiating: "Negotiating",
  won: "Won",
  lost: "Lost",
  active: "Active",
  dormant: "Dormant",
};

export const CONTACT_STATUS_TONE: Record<ContactStatus, BadgeTone> = {
  new: "neutral",
  contacted: "info",
  negotiating: "amber",
  won: "green",
  lost: "danger",
  active: "green",
  dormant: "faint",
};
