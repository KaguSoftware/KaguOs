"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext, type SessionContext } from "@/lib/data/session";
import { isTeamMember } from "@/lib/agreed/access";
import { notifyUser } from "@/lib/actions/notify";
import { formatDate, todayInIstanbul } from "@/lib/utils";
import type { ActionResult } from "@/lib/actions/account";

/*
 * Every rule (who may confirm, settle, finish, replace) lives in the database
 * functions of 0100. These actions shape the input, call one function, and
 * send the bell. A refusal comes back as the sentence the function raised.
 */

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const NO = { ok: false as const, message: "Agreed is limited to its members." };

export type IdResult = { ok: true; message: string; id: string } | { ok: false; message: string };

async function team(): Promise<SessionContext | null> {
  const ctx = await getSessionContext();
  return (await isTeamMember(ctx)) ? ctx : null;
}

function refresh() {
  revalidatePath("/agreed", "layout");
  revalidatePath("/");
}

function firstName(ctx: SessionContext) {
  return (ctx.profile.full_name || ctx.profile.email).split(" ")[0];
}

async function rpc(
  fn: string,
  args: Record<string, unknown>
): Promise<{ ok: true; data: unknown; ctx: SessionContext } | { ok: false; message: string }> {
  const ctx = await team();
  if (!ctx) return NO;
  const { data, error } = await ctx.supabase.rpc(fn, args);
  if (error) {
    // Constraint names are not for people.
    const message = /violates|invalid input|duplicate key/.test(error.message)
      ? error.message.includes("team_items_one_open_goal")
        ? "This project already has a next goal. Finish or remove it first."
        : "That couldn't be saved. Check the text and try again."
      : error.message;
    return { ok: false, message };
  }
  refresh();
  return { ok: true, data, ctx };
}

// ---- Meetings ---------------------------------------------------------------

export async function openMeeting(input: {
  title: string;
  heldOn?: string;
  attendees?: string[];
}): Promise<IdResult> {
  const ctx = await team();
  if (!ctx) return NO;
  const heldOn = DATE.test(input.heldOn ?? "") ? input.heldOn! : todayInIstanbul();
  const { data, error } = await ctx.supabase
    .from("team_meetings")
    .insert({
      title: input.title.trim().slice(0, 200) || `Call, ${formatDate(heldOn)}`,
      held_on: heldOn,
      attendees: input.attendees ?? [],
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: "Meeting opened.", id: data.id };
}

export async function saveMeetingDetails(
  id: string,
  fields: { title?: string; heldOn?: string; attendees?: string[]; notes?: string }
): Promise<ActionResult> {
  const ctx = await team();
  if (!ctx) return NO;
  const patch: Record<string, unknown> = {};
  if (fields.title !== undefined) {
    const title = fields.title.trim().slice(0, 200);
    if (!title) return { ok: false, message: "A meeting needs a title." };
    patch.title = title;
  }
  if (fields.heldOn !== undefined) {
    if (!DATE.test(fields.heldOn)) return { ok: false, message: "Pick the day it was held." };
    patch.held_on = fields.heldOn;
  }
  if (fields.attendees) patch.attendees = fields.attendees;
  if (fields.notes !== undefined) patch.notes = fields.notes.trim().slice(0, 20000) || null;
  const { error } = await ctx.supabase.from("team_meetings").update(patch).eq("id", id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: "" };
}

export async function setMeetingClosed(id: string, closed: boolean): Promise<ActionResult> {
  const ctx = await team();
  if (!ctx) return NO;
  const { error } = await ctx.supabase
    .from("team_meetings")
    .update({ closed_at: closed ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: closed ? "Meeting closed." : "Meeting opened again." };
}

// ---- To-dos and goals -------------------------------------------------------

export async function giveItem(input: {
  title: string;
  ownerId: string;
  dueOn: string;
  doneWhen?: string;
  meetingId?: string | null;
  projectId?: string | null;
  kind?: "todo" | "goal";
}): Promise<IdResult> {
  const title = input.title.trim().slice(0, 300);
  if (!title) return { ok: false, message: "Write what has to be done." };
  if (!DATE.test(input.dueOn)) return { ok: false, message: "Pick a date." };
  const res = await rpc("team_give", {
    p_title: title,
    p_owner: input.ownerId,
    p_due: input.dueOn,
    p_done_when: input.doneWhen?.trim().slice(0, 500) || null,
    p_meeting: input.meetingId || null,
    p_project: input.projectId || null,
    p_kind: input.kind ?? "todo",
  });
  if (!res.ok) return res;
  notifyUser(res.ctx, input.ownerId, {
    kind: "team_given",
    title: `${firstName(res.ctx)} gave you: ${title} (by ${formatDate(input.dueOn)}). Confirm the date?`,
    href: "/agreed",
  });
  return { ok: true, message: "", id: res.data as string };
}

/** The other person in an item's conversation, for the bell. */
async function party(ctx: SessionContext, itemId: string) {
  const { data } = await ctx.supabase
    .from("team_items")
    .select("title,owner_id,given_by,due_on")
    .eq("id", itemId)
    .maybeSingle();
  return data as { title: string; owner_id: string; given_by: string | null; due_on: string } | null;
}

export async function confirmItem(id: string): Promise<ActionResult> {
  const res = await rpc("team_reply", { p_item: id });
  return res.ok ? { ok: true, message: "" } : res;
}

export async function suggestDate(id: string, date: string, note?: string): Promise<ActionResult> {
  if (!DATE.test(date)) return { ok: false, message: "Pick another date." };
  const res = await rpc("team_reply", {
    p_item: id,
    p_suggest: date,
    p_note: note?.trim().slice(0, 300) || null,
  });
  if (!res.ok) return res;
  const it = await party(res.ctx, id);
  if (it?.given_by && it.due_on !== date) {
    notifyUser(res.ctx, it.given_by, {
      kind: "team_date",
      title: `${firstName(res.ctx)} asks for ${formatDate(date)} instead of ${formatDate(it.due_on)}: ${it.title}`,
      href: "/agreed",
    });
  }
  return { ok: true, message: "" };
}

export async function settleDate(id: string, accept: boolean): Promise<ActionResult> {
  const res = await rpc("team_settle", { p_item: id, p_accept: accept });
  if (!res.ok) return res;
  const it = await party(res.ctx, id);
  if (it) {
    notifyUser(res.ctx, it.owner_id, {
      kind: "team_date",
      title: accept
        ? `New date agreed, ${formatDate(it.due_on)}: ${it.title}`
        : `The date stays ${formatDate(it.due_on)}: ${it.title}. Confirm it?`,
      href: "/agreed",
    });
  }
  return { ok: true, message: "" };
}

export async function editItem(
  id: string,
  fields: { title: string; doneWhen: string; dueOn: string }
): Promise<ActionResult> {
  const title = fields.title.trim().slice(0, 300);
  if (!title) return { ok: false, message: "Write what has to be done." };
  if (!DATE.test(fields.dueOn)) return { ok: false, message: "Pick a date." };
  const ctx = await team();
  if (!ctx) return NO;
  const before = await party(ctx, id);
  const res = await rpc("team_edit_item", {
    p_item: id,
    p_title: title,
    p_done_when: fields.doneWhen.trim().slice(0, 500),
    p_due: fields.dueOn,
  });
  if (!res.ok) return res;
  if (before && before.due_on !== fields.dueOn) {
    notifyUser(res.ctx, before.owner_id, {
      kind: "team_date",
      title: `Moved to ${formatDate(fields.dueOn)}: ${title}. Confirm it?`,
      href: "/agreed",
    });
  }
  return { ok: true, message: "Saved." };
}

export async function finishItem(id: string, done: boolean): Promise<ActionResult> {
  const res = await rpc("team_finish", { p_item: id, p_done: done });
  return res.ok ? { ok: true, message: "" } : res;
}

export async function removeAgreed(
  what: "item" | "decision" | "poll",
  id: string
): Promise<ActionResult> {
  const res = await rpc("team_remove", { p_what: what, p_id: id });
  return res.ok ? { ok: true, message: "Removed." } : res;
}

// ---- Decisions --------------------------------------------------------------

export async function decide(input: {
  body: string;
  reason?: string;
  meetingId?: string | null;
  replacesId?: string | null;
}): Promise<IdResult> {
  const body = input.body.trim().slice(0, 1000);
  if (!body) return { ok: false, message: "Write what was decided." };
  const res = await rpc("team_decide", {
    p_body: body,
    p_reason: input.reason?.trim().slice(0, 300) || null,
    p_meeting: input.meetingId || null,
    p_replaces: input.replacesId || null,
  });
  return res.ok ? { ok: true, message: "", id: res.data as string } : res;
}

export async function editDecision(id: string, body: string, reason: string): Promise<ActionResult> {
  const clean = body.trim().slice(0, 1000);
  if (!clean) return { ok: false, message: "Write what was decided." };
  const res = await rpc("team_edit_decision", {
    p_id: id,
    p_body: clean,
    p_reason: reason.trim().slice(0, 300),
  });
  return res.ok ? { ok: true, message: "Saved." } : res;
}

// ---- Votes ------------------------------------------------------------------

export async function askVote(input: {
  question: string;
  options: string[];
  meetingId?: string | null;
}): Promise<IdResult> {
  const question = input.question.trim().slice(0, 300);
  if (!question) return { ok: false, message: "Write the question." };
  const res = await rpc("team_ask", {
    p_question: question,
    p_options: input.options.map((o) => o.trim().slice(0, 200)),
    p_meeting: input.meetingId || null,
  });
  if (!res.ok) return res;
  const { data } = await res.ctx.supabase.from("team_members").select("user_id");
  for (const m of data ?? []) {
    notifyUser(res.ctx, m.user_id, {
      kind: "team_vote",
      title: `${firstName(res.ctx)} asks: ${question}`,
      href: input.meetingId ? `/agreed/meetings/${input.meetingId}` : "/agreed",
    });
  }
  return { ok: true, message: "", id: res.data as string };
}

export async function castVote(optionId: string): Promise<ActionResult> {
  const res = await rpc("team_vote", { p_option: optionId });
  return res.ok ? { ok: true, message: "" } : res;
}

export async function closeVote(pollId: string, saveOptionId?: string): Promise<ActionResult> {
  const res = await rpc("team_close_poll", { p_poll: pollId, p_option: saveOptionId ?? null });
  return res.ok
    ? { ok: true, message: saveOptionId ? "Saved as a decision." : "Vote closed." }
    : res;
}

// ---- Projects ---------------------------------------------------------------

export async function setProjectOwner(projectId: string, ownerId: string): Promise<ActionResult> {
  const res = await rpc("team_set_project", { p_project: projectId, p_owner: ownerId });
  return res.ok ? { ok: true, message: "" } : res;
}

export async function setTeamProjectStatus(
  projectId: string,
  status: "active" | "paused" | "done"
): Promise<ActionResult> {
  const res = await rpc("team_set_project_status", { p_project: projectId, p_status: status });
  if (!res.ok) return res;
  revalidatePath("/work", "layout");
  return { ok: true, message: "" };
}

/**
 * Called by the browser once My page is really on screen, never during render:
 * a prefetched link renders the page too, and would mark news as seen that
 * nobody has looked at. No revalidation, so "new" stays marked for this visit.
 */
export async function markAgreedSeen(): Promise<void> {
  const ctx = await team();
  if (ctx) await ctx.supabase.rpc("team_mark_seen");
}
