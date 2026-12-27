import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** Reads for the urgent pages, as the signed-in user. RLS decides what comes back. */

const MarkSchema = z.object({
  id: z.uuid(),
  entity: z.string(),
  entity_id: z.uuid(),
  label: z.string(),
  url: z.string(),
  created_at: z.string(),
});
export type UrgentMark = z.infer<typeof MarkSchema>;

const AlertSchema = z.object({
  id: z.uuid(),
  created_at: z.string(),
  source: z.enum(["coworker", "mark", "self"]),
  sender_id: z.uuid().nullable(),
  title: z.string().nullable(),
  body: z.string().nullable(),
  url: z.string(),
  devices: z.number().int(),
});
export type UrgentAlert = z.infer<typeof AlertSchema>;

/** null until the migration is applied. */
export const isAssistantOwner = cache(async function isAssistantOwner(): Promise<boolean | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assistant_is_owner");
  if (error) return null;
  return data === true;
});

export const urgentMarks = cache(async function urgentMarks(): Promise<UrgentMark[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assistant_urgent_marks");
  if (error) return [];
  return z.array(MarkSchema).catch([]).parse(data);
});

export async function recentAlerts(limit = 30): Promise<UrgentAlert[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assistant_recent_alerts", { p_limit: limit });
  if (error) return [];
  return z.array(AlertSchema).catch([]).parse(data);
}

/** The owner's mark on one item, null when unmarked; undefined for everyone else. */
export async function markFor(entity: string, entityId: string): Promise<string | null | undefined> {
  const [owner, marks] = await Promise.all([isAssistantOwner(), urgentMarks()]);
  if (!owner) return undefined;
  return marks.find((m) => m.entity === entity && m.entity_id === entityId)?.id ?? null;
}

/** Majed's marks on one kind of item, item id → mark id; null for everyone else. */
export async function ownerMarksFor(entity: string): Promise<Record<string, string> | null> {
  const [owner, marks] = await Promise.all([isAssistantOwner(), urgentMarks()]);
  if (!owner) return null;
  return Object.fromEntries(marks.filter((m) => m.entity === entity).map((m) => [m.entity_id, m.id]));
}
