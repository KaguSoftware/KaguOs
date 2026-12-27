"use server";

import { revalidatePath } from "next/cache";
import { blockIfReadOnly, requireSection } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";

/** Column → its name on the form and the longest value it takes. */
const FIELDS = {
  label: ["Label", 120],
  username: ["Email / username", 300],
  secret: ["Password / key", 20_000],
  url: ["URL", 2000],
  note: ["Note", 2000],
} as const;

/**
 * Too long is refused, never cut: half a key saved as if it were whole is only
 * found out when somebody needs it.
 */
function secretFields(
  formData: FormData
):
  | { row: { label: string } & Record<keyof typeof FIELDS, string | null>; stop?: undefined }
  | { row?: undefined; stop: { ok: false; message: string } } {
  const row = {} as Record<keyof typeof FIELDS, string | null>;
  for (const key of Object.keys(FIELDS) as (keyof typeof FIELDS)[]) {
    const [name, max] = FIELDS[key];
    // Form encoding turns every line break into CRLF, which a pasted key never had.
    const value = String(formData.get(key) ?? "").replace(/\r\n/g, "\n").trim();
    if (value.length > max) {
      return {
        stop: { ok: false, message: `${name} is too long: the limit is ${max} characters.` },
      };
    }
    row[key] = value || null;
  }
  const { label } = row;
  if (!label) return { stop: { ok: false, message: "A credential needs a label." } };
  return { row: { ...row, label } };
}

export async function addSecret(
  projectId: string,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const fields = secretFields(formData);
  if (fields.stop) return fields.stop;

  const { error } = await ctx.supabase.from("project_secrets").insert({
    project_id: projectId,
    ...fields.row,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Credential saved." };
}

export async function updateSecret(
  secretId: string,
  projectId: string,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const fields = secretFields(formData);
  if (fields.stop) return fields.stop;

  const { data, error } = await ctx.supabase
    .from("project_secrets")
    .update(fields.row)
    .eq("id", secretId)
    .eq("project_id", projectId)
    .select("id");
  if (error) return { ok: false, message: error.message };
  if (data.length === 0) return { ok: false, message: "That credential is gone." };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Credential saved." };
}

export async function deleteSecret(
  secretId: string,
  projectId: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const { error } = await ctx.supabase
    .from("project_secrets")
    .delete()
    .eq("id", secretId);
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Credential deleted." };
}
