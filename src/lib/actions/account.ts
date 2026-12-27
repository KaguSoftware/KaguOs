"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient as createIsolatedClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  blockIfShowcase,
  canAccess,
  getSessionContext,
  getUserId,
  type SessionContext,
} from "@/lib/data/session";
import { notifyChatTeam } from "@/lib/actions/notify";
import { forgetThisDevice } from "@/lib/actions/push";
import { isValidColorKey } from "@/lib/colors";
import { dict } from "@/lib/i18n";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";
import { INTRO_COOKIE } from "@/lib/intro-pref";
import { STATUS_KINDS, STATUS_PRESETS, type StatusKind } from "@/lib/types";

/**
 * Bounds for a status expiry, in ms. The picker offers chips (30m/1h/2h/12h)
 * AND a custom "3h 30m" entry, so this can no longer be a whitelist of the
 * chip values — it's a RANGE plus a granularity rule instead.
 *
 * Still validated server-side, and still the server that turns the relative
 * duration into an absolute `status_until`: the client never sends a wall
 * clock, so a skewed or tampered clock can't plant an expiry years out.
 * 0 = open-ended (clears any expiry).
 */
const STATUS_DURATION_MIN_MS = 60 * 1000; // 1m — below this the status is noise
const STATUS_DURATION_MAX_MS = 7 * 24 * 60 * 60 * 1000; // 7d — "off today" tops out well under this

function isValidDurationMs(ms: number): boolean {
  return (
    Number.isInteger(ms) &&
    ms >= STATUS_DURATION_MIN_MS &&
    ms <= STATUS_DURATION_MAX_MS &&
    ms % STATUS_DURATION_MIN_MS === 0 // whole minutes only
  );
}

export type ActionResult = {
  ok: boolean;
  message: string;
  /**
   * Id of the row a create action just inserted. Optional, and only set by the
   * actions whose forms need to do something with the new row before
   * navigating away — the debug create form attaches staged screenshots, which
   * can't be uploaded earlier because they need a task_id to belong to.
   */
  id?: string;
} | null;

export async function signOut() {
  // Native app: stop pushing this user's notifications to this device. Runs
  // before the sign-out; it keys off a cookie, not the session.
  await forgetThisDevice();
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Coming back in is a threshold too — the next login plays the intro again.
  (await cookies()).delete(INTRO_COOKIE);
  redirect("/login");
}

/**
 * Rename yourself. Rendered by ResultNote on BOTH /account and the client
 * portal's /portal/account, which is why the messages are resolved from the
 * dictionary against the request's own locale cookie: only the portal ever
 * WRITES `kagu-locale` (lib/locale.ts), so a teammate has no cookie,
 * parseLocale answers "en", and the team-side page is unchanged to the byte.
 */
export async function updateName(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const t = dict(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (fullName.length < 1 || fullName.length > 80) {
    return { ok: false, message: t.accountNameLength };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: t.accountNotSignedIn };

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", userId);
  // Postgres/PostgREST wording names the table and the constraint that refused
  // the write, which is not something an outside client account should be
  // shown. The real message stays in the server log; the caller gets a sentence.
  if (error) {
    console.error("updateName", error);
    return { ok: false, message: t.actionSaveFailed };
  }

  revalidatePath("/", "layout");
  return { ok: true, message: t.accountNameSaved };
}

export async function updateMyColor(colorKey: string): Promise<ActionResult> {
  if (!isValidColorKey(colorKey)) return { ok: false, message: "Pick a color from the set." };

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "Not signed in." };

  const { error } = await supabase
    .from("profiles")
    .update({ color: colorKey })
    .eq("id", userId);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/", "layout");
  return { ok: true, message: "Color updated." };
}

/**
 * Set your own presence status. The status is emoji + optional note that any
 * kind can carry; `durationMs` is a relative expiry the SERVER turns into an
 * absolute timestamp (client sends a choice, not a wall-clock time — no drift,
 * nothing to tamper with). available_to_call is the one availability signal.
 */
export async function updateMyStatus(fields: {
  kind: StatusKind;
  emoji?: string | null;
  text?: string | null;
  availableToCall: boolean;
  /** Relative expiry in ms from now; 0/absent = open-ended. */
  durationMs?: number | null;
}): Promise<ActionResult> {
  const stop = await blockIfShowcase();
  if (stop) return stop;

  let kind: StatusKind = STATUS_KINDS.includes(fields.kind) ? fields.kind : "none";
  const text = (fields.text ?? "").trim().slice(0, 80);
  const emojiRaw = (fields.emoji ?? "").trim().slice(0, 16);
  // A custom status with neither emoji nor note written is no status at all.
  if (kind === "custom" && !text && !emojiRaw) kind = "none";

  // Clearing the status clears everything hanging off it.
  const emoji = kind === "none" ? null : emojiRaw || STATUS_PRESETS[kind].emoji || null;

  // Turn the relative duration into an absolute expiry. Only a value from the
  // known set counts, and only while a status is set.
  let until: string | null = null;
  if (kind !== "none" && fields.durationMs && isValidDurationMs(fields.durationMs)) {
    until = new Date(Date.now() + fields.durationMs).toISOString();
  }

  // getSessionContext gives us the previous status (no extra query) for the
  // change comparison, plus a SessionContext for the notification fan-out.
  const ctx = await getSessionContext();

  // The status system is its own section (0052). The status columns sit on
  // profiles, which every signed-in user can update for their own row, so RLS
  // can't express this — the gate has to live here, on the only write path.
  if (!canAccess(ctx, "status"))
    return { ok: false, message: "You don't have access to team status." };

  const prev = ctx.profile;

  const availableToCall = Boolean(fields.availableToCall);
  const { error } = await ctx.supabase
    .from("profiles")
    .update({
      status_kind: kind,
      status_emoji: emoji,
      status_text: kind === "none" ? null : text || null,
      available_to_call: availableToCall,
      status_until: until,
    })
    .eq("id", ctx.userId);
  if (error) return { ok: false, message: error.message };

  // Notify the work team only on a MEANINGFUL change — a different status kind,
  // or newly opening up to calls. Editing the note, clearing a status, or just
  // changing the expiry stays quiet (avoids pinging the team on churn).
  const kindChanged = kind !== "none" && kind !== prev.status_kind;
  const nowCallable = availableToCall && !prev.available_to_call;
  if (kindChanged || nowCallable) {
    const base =
      text || (kind !== "none" ? STATUS_PRESETS[kind].label : "available to call");
    const label = emoji ? `${emoji} ${base}` : base;
    const name = prev.full_name || "A teammate";
    const tail = until
      ? ` — till ${new Date(until).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          // The server runs in UTC; the team reads Istanbul time.
          timeZone: "Europe/Istanbul",
        })}`
      : "";
    notifyChatTeam(ctx, {
      kind: "status_change",
      title: `${name} is now ${label}${tail}`,
      href: "/",
    });
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Status updated." };
}

/**
 * Is this the signed-in user's password? Asked on a throwaway, non-persisting
 * client, so the check can't touch the real session cookies.
 */
async function isMyPassword(ctx: SessionContext, password: string): Promise<boolean> {
  const verifier = createIsolatedClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data, error } = await verifier.auth.signInWithPassword({
    email: ctx.profile.email,
    password,
  });
  if (error || data.user?.id !== ctx.userId) return false;
  // The throwaway session has done its job; don't leave a live refresh token.
  await verifier.auth.signOut({ scope: "local" }).catch(() => {});
  return true;
}

/**
 * Change your own password. Shared with /portal/account exactly as updateName
 * is, and localised the same way and for the same reason.
 *
 * Refused in showcase and asks for the current password: the password is what
 * unlocks showcase, so whoever is holding a demo must not be able to set it.
 */
export async function updatePassword(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const t = dict(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  const stop = await blockIfShowcase();
  if (stop) return stop;

  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) {
    return { ok: false, message: t.accountPasswordShort };
  }
  if (password !== confirm) {
    return { ok: false, message: t.accountPasswordMismatch };
  }
  if (!current || !(await isMyPassword(await getSessionContext(), current))) {
    return { ok: false, message: t.accountCurrentPasswordWrong };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  // Supabase writes these in English and in provider-internal terms ("New
  // password should be different from the old password"), so forwarding one
  // verbatim puts untranslated auth-vendor copy in front of an end customer.
  // Logged in full, answered generically. Trade-off: the specific reasons —
  // reused password, rejected as too weak — are no longer distinguishable.
  if (error) {
    console.error("updatePassword", error);
    return { ok: false, message: t.actionSaveFailed };
  }

  return { ok: true, message: t.accountPasswordSaved };
}

/**
 * Delete your own account — the App Store / Google Play self-service deletion
 * requirement. What is removed and what is kept is written up for users in
 * lib/legal.ts (/delete-account); keep the two in step.
 *
 * Deliberately NOT behind blockIfShowcase: deleting yourself writes nothing to
 * the demo set or to anyone else's section, and the App Store reviewer — whose
 * login is pinned to showcase — must be able to do it.
 *
 * Order matters:
 *   1. Re-check the password (isMyPassword).
 *   2. Refuse for the last admin — the company can't lose its only key.
 *   3. Best effort, never fatal: remove the files this user owns from storage,
 *      and the screenshot rows that pointed at them; drop their push tokens.
 *   4. auth.admin.deleteUser — cascades to profiles and on from there (every
 *      FK to profiles cascades or sets null; 0090 fixed the last one).
 *   5. Clear the session the way signOut does and land on /login?deleted=1.
 */
export async function deleteMyAccount(password: string): Promise<ActionResult> {
  const t = dict(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  if (!password) return { ok: false, message: t.accountDeletePasswordRequired };

  const ctx = await getSessionContext();
  const uid = ctx.userId;

  if (!(await isMyPassword(ctx, password))) {
    return { ok: false, message: t.accountDeleteWrongPassword };
  }

  const service = createServiceClient();

  // Read is_admin from the row, not ctx.isAdmin, which is forced false for a
  // client and in showcase — the database is the authority on who still holds the key.
  if (ctx.profile.is_admin) {
    const { count, error } = await service
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("kind", "member")
      .eq("is_admin", true)
      .neq("id", uid);
    if (error) {
      console.error("deleteMyAccount: admin count", error);
      return { ok: false, message: t.accountDeleteFailed };
    }
    if (!count) return { ok: false, message: t.accountDeleteLastAdmin };
  }

  await removeOwnedFiles(service, uid);

  // Cascades from profiles anyway (0088); explicit so a device stops getting
  // pushes even if the user delete below fails.
  const { error: tokenError } = await service.from("push_tokens").delete().eq("user_id", uid);
  if (tokenError) console.error("deleteMyAccount: push_tokens", tokenError);

  const { error: deleteError } = await service.auth.admin.deleteUser(uid);
  if (deleteError) {
    console.error("deleteMyAccount: deleteUser", deleteError);
    return { ok: false, message: t.accountDeleteFailed };
  }

  // The user no longer exists, so the server-side sign-out call may fail; the
  // local scope still clears the auth cookies, which is what matters here.
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  (await cookies()).delete(INTRO_COOKIE);
  redirect("/login?deleted=1");
}

/**
 * Best-effort removal of every storage object the user owns, across buckets.
 * Never throws: a file that can't be removed must not keep someone's account
 * alive. Lists through public.storage_objects_owned_by (0090, service role
 * only) because the storage schema isn't exposed over PostgREST; removes
 * through the Storage API so the bytes go with the rows.
 */
async function removeOwnedFiles(
  service: ReturnType<typeof createServiceClient>,
  uid: string
) {
  try {
    const { data, error } = await service.rpc("storage_objects_owned_by", { uid });
    if (error) {
      console.error("deleteMyAccount: list files", error);
      return;
    }
    const byBucket = new Map<string, string[]>();
    for (const row of (data ?? []) as { bucket_id: string; name: string }[]) {
      const list = byBucket.get(row.bucket_id) ?? [];
      list.push(row.name);
      byBucket.set(row.bucket_id, list);
    }
    for (const [bucket, names] of byBucket) {
      // The Storage API takes up to 1000 paths per call.
      for (let i = 0; i < names.length; i += 1000) {
        const { error: removeError } = await service.storage
          .from(bucket)
          .remove(names.slice(i, i + 1000));
        if (removeError) console.error(`deleteMyAccount: remove ${bucket}`, removeError);
      }
    }
    // Debug screenshots are the one upload whose row outlives its uploader
    // (0090 sets created_by null). Its file is gone now, so drop the row too
    // rather than leave a broken thumbnail on the task.
    const debugFiles = byBucket.get("debug");
    if (debugFiles?.length) {
      const { error: rowError } = await service
        .from("debug_task_images")
        .delete()
        .eq("created_by", uid)
        .in("file_path", debugFiles);
      if (rowError) console.error("deleteMyAccount: debug_task_images", rowError);
    }
  } catch (err) {
    console.error("deleteMyAccount: files", err);
  }
}
