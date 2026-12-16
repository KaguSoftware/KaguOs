import { revalidatePath } from "next/cache";
import type { ZodError } from "zod";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";

/** Plain helpers for the D1 finance actions (no "use server": not an action file). */

export const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
export const opt = (fd: FormData, key: string) => text(fd, key) || undefined;

/** "" / junk → undefined, else a safe integer. */
export function intField(fd: FormData, key: string): number | undefined {
  const v = text(fd, key);
  if (!v) return undefined;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : undefined;
}

export function firstIssue(error: ZodError): string {
  const i = error.issues[0];
  if (!i) return "Check the form and try again.";
  const where = i.path.length ? `${i.path.join(".")}: ` : "";
  return `${where}${i.message}`;
}

/** Every finance action starts here: membership gate, then the session. */
export async function guard() {
  const stop = await blockIfNotFinance();
  if (stop) return { stop: { ok: false, message: stop.error } as ActionResult, ctx: null };
  return { stop: null, ctx: await getSessionContext() };
}

export const refresh = () => revalidatePath("/finance", "layout");
