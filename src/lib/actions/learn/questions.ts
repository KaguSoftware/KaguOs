"use server";

import { revalidatePath } from "next/cache";
import { notifyAdmins, notifySection, notifyUser } from "@/lib/actions/notify";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite } from "@/lib/actions/guards";

/**
 * Q&A: any learn member asks; audience 'everyone' notifies the section,
 * 'admins' stays between the asker and the admins (RLS enforces visibility).
 */
export async function askQuestion(
  sprintId: string,
  body: string,
  audience: "everyone" | "admins"
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const text = body.trim().slice(0, 2000);
  if (!text) return fail("Write a question first.");
  if (!sprintId) return fail("Missing sprint id.");

  const { error } = await ctx.supabase.from("sprint_questions").insert({
    sprint_id: sprintId,
    created_by: ctx.userId,
    body: text,
    audience: audience === "admins" ? "admins" : "everyone",
  });
  if (error) return fail(error);

  const preview = text.length > 60 ? `${text.slice(0, 60)}…` : text;
  if (audience === "admins") {
    notifyAdmins(ctx, {
      kind: "learn_question",
      title: `Question for admins: “${preview}”`,
      href: `/learn/${sprintId}`,
    });
  } else {
    notifySection(ctx, "learn", {
      kind: "learn_question",
      title: `New question: “${preview}”`,
      href: `/learn/${sprintId}`,
    });
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Question posted." };
}

export async function replyToQuestion(
  questionId: string,
  sprintId: string,
  body: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const text = body.trim().slice(0, 2000);
  if (!text) return fail("Write a reply first.");

  // The asker is looked up before the insert (same wave as nothing — it's the
  // only read) so the notification can target them; RLS hides questions this
  // user may not see, which also blocks replying to them.
  const { data: question } = await ctx.supabase
    .from("sprint_questions")
    .select("created_by, body")
    .eq("id", questionId)
    .maybeSingle();
  if (!question) return fail("Question not found.");

  const { error } = await ctx.supabase.from("sprint_question_replies").insert({
    question_id: questionId,
    created_by: ctx.userId,
    body: text,
  });
  if (error) return fail(error);

  if (question.created_by) {
    const preview =
      question.body.length > 60 ? `${question.body.slice(0, 60)}…` : question.body;
    notifyUser(ctx, question.created_by, {
      kind: "learn_answer",
      title: `Reply to your question “${preview}”`,
      href: `/learn/${sprintId}`,
    });
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Reply posted." };
}

export async function deleteQuestion(
  questionId: string,
  sprintId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  // RLS: only the asker or an admin may delete (replies cascade).
  const { error } = await ctx.supabase
    .from("sprint_questions")
    .delete()
    .eq("id", questionId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Question removed." };
}

export async function deleteReply(
  replyId: string,
  sprintId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("sprint_question_replies")
    .delete()
    .eq("id", replyId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Reply removed." };
}
