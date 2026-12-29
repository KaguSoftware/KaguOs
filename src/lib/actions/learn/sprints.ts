"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { addDays, todayInIstanbul } from "@/lib/utils";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionAdmin } from "@/lib/actions/guards";
import { text } from "@/lib/form-data";
import { cleanUrl } from "@/lib/clean-url";

function normalizeSprintFields(raw: {
  title?: string | null;
  description?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  join_mode?: string | null;
}) {
  // No required fields (create-flow rule): sensible defaults keep dates valid.
  const today = todayInIstanbul();
  const starts = (raw.starts_on ?? "") || today;
  let ends = (raw.ends_on ?? "") || starts;
  if (ends < starts) ends = starts;
  return {
    title: (raw.title ?? "").trim().slice(0, 120) || "Untitled sprint",
    description: (raw.description ?? "").trim() || null,
    starts_on: starts,
    ends_on: ends,
    // Assigned stays the default: a sprint only becomes browsable-and-joinable
    // when someone says so.
    join_mode: raw.join_mode === "open" ? ("open" as const) : ("assigned" as const),
  };
}

function sprintFields(formData: FormData) {
  return normalizeSprintFields({
    title: text(formData, "title"),
    description: text(formData, "description"),
    starts_on: text(formData, "starts_on"),
    ends_on: text(formData, "ends_on"),
    // The checkbox rides alongside a hidden 'assigned' input (an unchecked box
    // submits nothing), so the field arrives twice when it's ticked. `get`
    // would only ever see the hidden one — the tick has to win on presence,
    // not on order.
    join_mode: formData.getAll("join_mode").includes("open") ? "open" : "assigned",
  });
}

export type SprintDraft = {
  title: string;
  description: string;
  starts_on: string;
  ends_on: string;
  join_mode: "assigned" | "open";
  participantIds: string[];
  goalTitles: string[];
  linkResources: { title: string; url: string }[];
};

export type SprintResult = ActionResult & { id?: string };

/**
 * The composer saves a whole sprint in one go: basics, participants, goals,
 * and link resources. Returns the id (no redirect) so the client can upload
 * staged files under `${id}/…` before navigating. This replaced the old
 * two-step createSprint → configure-on-the-detail-page flow.
 */
export async function createSprintFull(draft: SprintDraft): Promise<SprintResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  const fields = normalizeSprintFields(draft);

  const { data: sprint, error } = await ctx.supabase
    .from("sprints")
    .insert({ ...fields, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !sprint) return fail(error?.message ?? "Failed.");

  const goalRows = draft.goalTitles
    .map((t) => t.trim().slice(0, 200))
    .filter(Boolean)
    .map((title, i) => ({ sprint_id: sprint.id, title, sort_order: i }));
  const participantRows = [...new Set(draft.participantIds)].map((user_id) => ({
    sprint_id: sprint.id,
    user_id,
  }));
  const resourceRows = draft.linkResources
    .map((r) => ({
      sprint_id: sprint.id,
      title: r.title.trim().slice(0, 200) || "Untitled resource",
      url: cleanUrl(r.url),
    }))
    .filter((r) => r.url || r.title !== "Untitled resource");

  // One wave for everything the sprint contains.
  const results = await Promise.all([
    goalRows.length
      ? ctx.supabase.from("sprint_goals").insert(goalRows)
      : Promise.resolve({ error: null }),
    participantRows.length
      ? ctx.supabase.from("sprint_participants").insert(participantRows)
      : Promise.resolve({ error: null }),
    resourceRows.length
      ? ctx.supabase.from("sprint_resources").insert(resourceRows)
      : Promise.resolve({ error: null }),
  ]);
  const failed = results.find((r) => r.error);

  revalidatePath("/learn");
  revalidatePath(`/learn/${sprint.id}`);
  if (failed?.error) {
    // The sprint exists — hand back the id so the client still lands on it.
    return {
      ok: false,
      id: sprint.id,
      message: `Sprint created, but part of it failed: ${failed.error.message}`,
    };
  }
  return { ok: true, id: sprint.id, message: "Sprint created." };
}

export async function updateSprint(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  const id = text(formData, "id");
  const fields = sprintFields(formData);

  if (!id) return fail("Missing sprint id.");

  const { error } = await ctx.supabase.from("sprints").update(fields).eq("id", id);
  if (error) return fail(error);

  revalidatePath("/learn");
  revalidatePath(`/learn/${id}`);
  return { ok: true, message: "Sprint saved." };
}

export async function deleteSprint(sprintId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { error } = await ctx.supabase.from("sprints").delete().eq("id", sprintId);
  if (error) return fail(error);

  // Best effort: sweep what the row cascade can't reach — the sprint's uploads
  // in storage, and everyone's notifications that deep-link to this sprint
  // (question/reply fan-outs); left alone they'd 404 from the bell. The
  // notification sweep needs the service client: other users' rows are outside
  // this admin's RLS. Both run in one wave; failures never block the delete.
  const [{ data: files }, { data: proofOwners }] = await Promise.all([
    ctx.supabase.storage.from("learn").list(sprintId),
    // Proof files live under "proof/<uid>/<sprintId>/…" (the prefix the storage
    // policy gates on), so they're outside the sprint's own folder and the list
    // above never sees them. One extra listing per person who handed anything
    // in — deleting a sprint is rare, and the alternative is files nobody can
    // find still sitting in the bucket.
    ctx.supabase.storage.from("learn").list("proof"),
    createServiceClient()
      .from("notifications")
      .delete()
      .eq("href", `/learn/${sprintId}`),
  ]);
  if (files && files.length > 0) {
    await ctx.supabase.storage
      .from("learn")
      .remove(files.map((f) => `${sprintId}/${f.name}`));
  }
  if (proofOwners && proofOwners.length > 0) {
    const listings = await Promise.all(
      proofOwners.map((owner) =>
        ctx.supabase.storage.from("learn").list(`proof/${owner.name}/${sprintId}`)
      )
    );
    const paths = listings.flatMap((listing, index) =>
      (listing.data ?? []).map(
        (file) => `proof/${proofOwners[index].name}/${sprintId}/${file.name}`
      )
    );
    if (paths.length > 0) await ctx.supabase.storage.from("learn").remove(paths);
  }

  revalidatePath("/learn");
  redirect("/learn");
}

/**
 * Starts today, keeps the duration, copies the whole program and its
 * participants. Uploaded files stay behind: two rows sharing one stored file
 * would lose it for both when either is removed.
 */
export async function duplicateSprint(sprintId: string): Promise<SprintResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const reads = await Promise.all([
    ctx.supabase.from("sprints").select("*").eq("id", sprintId).maybeSingle(),
    ctx.supabase
      .from("sprint_goals")
      .select("id, title, detail, stage_id, is_proof")
      .eq("sprint_id", sprintId)
      .order("sort_order")
      .order("created_at"),
    ctx.supabase
      .from("sprint_participants")
      .select("user_id")
      .eq("sprint_id", sprintId),
    ctx.supabase
      .from("sprint_stages")
      .select("*, sprint_proof_criteria(body, sort_order)")
      .eq("sprint_id", sprintId)
      .order("sort_order")
      .order("created_at"),
    ctx.supabase
      .from("sprint_practices")
      .select("kind, label, title, body, minutes, sort_order")
      .eq("sprint_id", sprintId),
    ctx.supabase
      .from("sprint_resources")
      .select("title, url, file_path, kind, source, sort_order, stage_id, goal_id")
      .eq("sprint_id", sprintId)
      .order("sort_order")
      .order("created_at"),
  ]);
  const unread = reads.find((r) => r.error);
  if (unread?.error) return fail(unread.error.message);
  const [
    { data: sprint },
    { data: goals },
    { data: participants },
    { data: stages },
    { data: practices },
    { data: resources },
  ] = reads;
  if (!sprint) return fail("Sprint not found.");

  const dayMs = 24 * 60 * 60 * 1000;
  const durationDays = Math.max(
    0,
    Math.round(
      (Date.parse(sprint.ends_on) - Date.parse(sprint.starts_on)) / dayMs
    )
  );
  const today = todayInIstanbul();
  const ends = addDays(today, durationDays);

  const { data: copy, error } = await ctx.supabase
    .from("sprints")
    .insert({
      title: `${sprint.title} (copy)`.slice(0, 120),
      description: sprint.description,
      tagline: sprint.tagline,
      outro: sprint.outro,
      starts_on: today,
      ends_on: ends,
      join_mode: sprint.join_mode,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error || !copy) return fail(error?.message ?? "Failed.");

  // Stages first: the goals carry stage_id, so the copy needs old id → new id
  // before it can be written.
  const stageIdMap = new Map<string, string>();
  if (stages && stages.length > 0) {
    const { data: newStages, error: stageError } = await ctx.supabase
      .from("sprint_stages")
      .insert(
        stages.map((s, i) => ({
          sprint_id: copy.id,
          title: s.title,
          summary: s.summary,
          detail: s.detail,
          proof: s.proof,
          proof_brief: s.proof_brief,
          proof_submit: s.proof_submit,
          kind: s.kind,
          day_from: s.day_from,
          day_to: s.day_to,
          hours_low: s.hours_low,
          hours_high: s.hours_high,
          sort_order: i,
        }))
      )
      .select("id, sort_order");
    if (stageError) {
      return {
        ok: false,
        id: copy.id,
        message: `Duplicated, but the stages failed: ${stageError.message}`,
      };
    }
    // Insert returns rows in input order, but pair on sort_order rather than
    // trust that — the index is what we just wrote and controlled.
    for (const created of newStages ?? []) {
      const source = stages[created.sort_order];
      if (source) stageIdMap.set(source.id, created.id);
    }
  }

  const newStageId = (id: string | null) => (id ? (stageIdMap.get(id) ?? null) : null);
  const criteriaRows = (stages ?? []).flatMap((s) =>
    (s.sprint_proof_criteria as { body: string; sort_order: number }[]).map((c) => ({
      // Every stage was copied above, or we returned.
      stage_id: stageIdMap.get(s.id)!,
      body: c.body,
      sort_order: c.sort_order,
    }))
  );

  const [goalsCopied, ...results] = await Promise.all([
    goals && goals.length > 0
      ? ctx.supabase
          .from("sprint_goals")
          .insert(
            goals.map((g, i) => ({
              sprint_id: copy.id,
              title: g.title,
              detail: g.detail,
              sort_order: i,
              stage_id: newStageId(g.stage_id),
              is_proof: g.is_proof,
            }))
          )
          .select("id, sort_order")
      : Promise.resolve({ data: [], error: null }),
    criteriaRows.length > 0
      ? ctx.supabase.from("sprint_proof_criteria").insert(criteriaRows)
      : Promise.resolve({ error: null }),
    practices && practices.length > 0
      ? ctx.supabase
          .from("sprint_practices")
          .insert(practices.map((p) => ({ ...p, sprint_id: copy.id })))
      : Promise.resolve({ error: null }),
    participants && participants.length > 0
      ? ctx.supabase.from("sprint_participants").insert(
          participants.map((p) => ({ sprint_id: copy.id, user_id: p.user_id }))
        )
      : Promise.resolve({ error: null }),
  ]);

  // Resources last: a technique points at the copy of the goal it teaches.
  const goalIdMap = new Map<string, string>();
  for (const created of goalsCopied.data ?? []) {
    const source = goals?.[created.sort_order];
    if (source) goalIdMap.set(source.id, created.id);
  }
  const resourceRows = (resources ?? [])
    .filter((r) => r.url || !r.file_path)
    .map((r) => ({
      sprint_id: copy.id,
      title: r.title,
      url: r.url,
      kind: r.kind,
      source: r.source,
      sort_order: r.sort_order,
      stage_id: newStageId(r.stage_id),
      goal_id: r.goal_id ? (goalIdMap.get(r.goal_id) ?? null) : null,
    }));
  const resourcesCopied =
    resourceRows.length > 0
      ? await ctx.supabase.from("sprint_resources").insert(resourceRows)
      : { error: null };
  const failed = [goalsCopied, ...results, resourcesCopied].find((r) => r.error);

  revalidatePath("/learn");
  if (failed?.error) {
    return {
      ok: false,
      id: copy.id,
      message: `Duplicated, but part of it failed: ${failed.error.message}`,
    };
  }
  return {
    ok: true,
    id: copy.id,
    message: resources?.some((r) => r.file_path)
      ? "Duplicated without its uploaded files. Add those again, then set the dates."
      : "Duplicated. Set the dates and go.",
  };
}

export async function setParticipants(
  sprintId: string,
  userIds: string[]
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { data: current, error: readError } = await ctx.supabase
    .from("sprint_participants")
    .select("user_id")
    .eq("sprint_id", sprintId);
  if (readError) return fail(readError);

  const have = new Set((current ?? []).map((r) => r.user_id));
  const want = new Set(userIds);
  const toAdd = [...want].filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !want.has(id));

  if (toRemove.length > 0) {
    const { error } = await ctx.supabase
      .from("sprint_participants")
      .delete()
      .eq("sprint_id", sprintId)
      .in("user_id", toRemove);
    if (error) return fail(error);
  }
  if (toAdd.length > 0) {
    const { error } = await ctx.supabase
      .from("sprint_participants")
      .upsert(toAdd.map((user_id) => ({ sprint_id: sprintId, user_id })));
    if (error) return fail(error);
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Participants updated." };
}
