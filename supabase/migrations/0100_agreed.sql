-- 0100: Agreed. What the team decided, and what each person owes.
--
-- Private to the people in public.team_members (Parsa, Majed, Kemal, Saeed,
-- Ameen), the same shape as fin_members in 0091: not a section, so neither an
-- admin outside the list, a client nor a showcase viewer can read a row.
--
-- Three ideas carry the whole thing:
--   * team_items holds to-dos AND project goals. Both are "one person promised
--     one thing by one date", so saying yes, asking for another date and being
--     late work the same way for both.
--   * Nothing is deleted. A mistake is hidden (removed_at), a changed mind is a
--     NEW decision pointing at the one it replaces.
--   * Who may do what is decided here, in functions, not in the app: only the
--     owner confirms or finishes, only the giver settles a date.
--
-- A project's owner and goals live in side tables, never as columns on
-- `projects`: a client account can read its own `projects` row.

begin;

-- ---------------------------------------------------------------------------
-- 1. Who
-- ---------------------------------------------------------------------------
create table public.team_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  position smallint not null default 0,
  created_at timestamptz not null default now()
);

create or replace function private.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.is_client() and not private.in_showcase()
     and exists (select 1 from public.team_members m where m.user_id = (select auth.uid()))
$$;
revoke all on function private.is_team_member() from public, anon;
grant execute on function private.is_team_member() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table public.team_meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  held_on date not null,
  attendees uuid[] not null default '{}',
  notes text check (notes is null or char_length(notes) <= 20000),
  closed_at timestamptz,
  -- Set on the meetings copied from Comms, so the copy can never run twice.
  comms_meeting_id uuid unique references public.comms_meetings (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_polls (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid references public.team_meetings (id) on delete set null,
  question text not null check (char_length(question) between 1 and 300),
  closed_at timestamptz,
  removed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.team_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.team_polls (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 200),
  position smallint not null default 0,
  unique (poll_id, id)
);

create table public.team_poll_votes (
  poll_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  option_id uuid not null,
  voted_at timestamptz not null default now(),
  -- One pick per person, and the option has to belong to this vote.
  primary key (poll_id, user_id),
  foreign key (poll_id, option_id)
    references public.team_poll_options (poll_id, id) on delete cascade
);

create table public.team_decisions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid references public.team_meetings (id) on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  reason text check (reason is null or char_length(reason) <= 300),
  decided_on date not null,
  -- The decision this one takes the place of. Unique: a decision is replaced
  -- once; changing our mind again replaces the replacement.
  replaces_id uuid unique references public.team_decisions (id) on delete set null,
  poll_id uuid unique references public.team_polls (id) on delete set null,
  removed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (replaces_id is distinct from id)
);

create table public.team_projects (
  project_id uuid primary key references public.projects (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'todo' check (kind in ('todo', 'goal')),
  title text not null check (char_length(title) between 1 and 300),
  done_when text check (done_when is null or char_length(done_when) <= 500),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  given_by uuid references public.profiles (id) on delete set null,
  due_on date not null,
  reply text not null default 'waiting' check (reply in ('waiting', 'confirmed', 'suggested')),
  suggested_on date,
  suggested_note text check (suggested_note is null or char_length(suggested_note) <= 300),
  project_id uuid references public.projects (id) on delete cascade,
  meeting_id uuid references public.team_meetings (id) on delete set null,
  done_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((reply = 'suggested') = (suggested_on is not null)),
  check (kind = 'todo' or project_id is not null)
);

-- One NEXT goal per project.
create unique index team_items_one_open_goal
  on public.team_items (project_id)
  where kind = 'goal' and done_at is null and removed_at is null;

-- What happened to a promise, and who did it. This is the "nobody can say they
-- didn't know" record, so it is written by the functions below and by nothing else.
create table public.team_item_events (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.team_items (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in
    ('given', 'confirmed', 'suggested', 'accepted', 'kept', 'moved', 'done', 'reopened', 'removed')),
  from_on date,
  to_on date,
  created_at timestamptz not null default now()
);

create table public.team_seen (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);

create index team_meetings_held_idx on public.team_meetings (held_on desc);
create index team_decisions_meeting_idx on public.team_decisions (meeting_id);
create index team_decisions_created_idx on public.team_decisions (created_at desc);
create index team_polls_meeting_idx on public.team_polls (meeting_id);
create index team_items_owner_idx on public.team_items (owner_id, due_on) where done_at is null and removed_at is null;
create index team_items_meeting_idx on public.team_items (meeting_id);
create index team_items_project_idx on public.team_items (project_id);
create index team_item_events_item_idx on public.team_item_events (item_id, id);
create index team_projects_owner_idx on public.team_projects (owner_id);

create trigger team_meetings_updated_at before update on public.team_meetings
  for each row execute function private.set_updated_at();
create trigger team_decisions_updated_at before update on public.team_decisions
  for each row execute function private.set_updated_at();
create trigger team_projects_updated_at before update on public.team_projects
  for each row execute function private.set_updated_at();
create trigger team_items_updated_at before update on public.team_items
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Reading: the five see everything. Writing goes through section 4, except
--    the two things with no rule to enforce (a meeting's own text, your pick).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['team_members','team_meetings','team_polls','team_poll_options',
    'team_poll_votes','team_decisions','team_projects','team_items','team_item_events','team_seen'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I replica identity full', t);
    if t <> 'team_seen' then
      execute format('create policy team_select on public.%I for select to authenticated using (private.is_team_member())', t);
    end if;
  end loop;
  -- What the screens watch live. Not team_seen: opening the page is not news.
  foreach t in array array['team_meetings','team_polls','team_poll_votes','team_decisions','team_projects','team_items'] loop
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

create policy team_seen_select on public.team_seen
  for select to authenticated using (private.is_team_member() and user_id = (select auth.uid()));

grant insert (title, held_on, attendees, notes, created_by) on public.team_meetings to authenticated;
grant update (title, held_on, attendees, notes, closed_at) on public.team_meetings to authenticated;
create policy team_meetings_insert on public.team_meetings
  for insert to authenticated with check (private.is_team_member() and created_by = (select auth.uid()));
create policy team_meetings_update on public.team_meetings
  for update to authenticated using (private.is_team_member()) with check (private.is_team_member());

-- The five need project NAMES even without Work (same widening 0085 gave Testing).
drop policy projects_select on public.projects;
create policy projects_select on public.projects
  for select to authenticated
  using (
    private.is_member('work') or private.is_member('debug')
    or private.is_member('testing') or private.is_team_member()
    or (is_demo and private.in_showcase())
  );

-- ---------------------------------------------------------------------------
-- 4. The rules
-- ---------------------------------------------------------------------------
create or replace function private.team_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_team_member() then
    raise exception 'Agreed is limited to its members.' using errcode = 'insufficient_privilege';
  end if;
  return auth.uid();
end;
$$;

create or replace function private.team_log(p_item uuid, p_kind text, p_from date default null, p_to date default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.team_item_events (item_id, actor_id, kind, from_on, to_on)
  values (p_item, auth.uid(), p_kind, p_from, p_to);
$$;

create or replace function private.team_open_item(p_id uuid)
returns public.team_items
language plpgsql
security definer
set search_path = ''
as $$
declare i public.team_items%rowtype;
begin
  select * into i from public.team_items where id = p_id and removed_at is null for update;
  if not found then raise exception 'That no longer exists.' using errcode = 'no_data_found'; end if;
  if i.done_at is not null then
    raise exception 'That is already done.' using errcode = 'check_violation';
  end if;
  return i;
end;
$$;

-- ---- Giving someone something ----
create or replace function public.team_give(
  p_title text, p_owner uuid, p_due date,
  p_done_when text default null, p_meeting uuid default null,
  p_project uuid default null, p_kind text default 'todo'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); v_id uuid;
begin
  if not exists (select 1 from public.team_members where user_id = p_owner) then
    raise exception 'Pick one of the team.' using errcode = 'check_violation';
  end if;
  if p_project is not null and not exists
     (select 1 from public.projects where id = p_project and not is_demo) then
    raise exception 'That project no longer exists.' using errcode = 'no_data_found';
  end if;
  insert into public.team_items (kind, title, done_when, owner_id, given_by, due_on, meeting_id, project_id, reply)
  values (p_kind, btrim(p_title), nullif(btrim(coalesce(p_done_when, '')), ''), p_owner, me, p_due,
          p_meeting, p_project, case when p_owner = me then 'confirmed' else 'waiting' end)
  returning id into v_id;
  perform private.team_log(v_id, 'given', null, p_due);
  return v_id;
end;
$$;

-- ---- The owner answers: yes, or another date ----
create or replace function public.team_reply(p_item uuid, p_suggest date default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); i public.team_items%rowtype;
begin
  i := private.team_open_item(p_item);
  if i.owner_id <> me then
    raise exception 'Only the person who owes this can answer.' using errcode = 'insufficient_privilege';
  end if;
  if p_suggest is null or p_suggest = i.due_on then
    if i.reply = 'confirmed' then return; end if;
    update public.team_items
       set reply = 'confirmed', suggested_on = null, suggested_note = null where id = i.id;
    perform private.team_log(i.id, 'confirmed', null, i.due_on);
  elsif i.given_by is null or i.given_by = me then
    -- Nobody else to ask: you gave it to yourself, or the giver has left.
    update public.team_items
       set due_on = p_suggest, reply = 'confirmed', suggested_on = null, suggested_note = null where id = i.id;
    perform private.team_log(i.id, 'moved', i.due_on, p_suggest);
  else
    update public.team_items
       set reply = 'suggested', suggested_on = p_suggest,
           suggested_note = nullif(btrim(coalesce(p_note, '')), '') where id = i.id;
    perform private.team_log(i.id, 'suggested', i.due_on, p_suggest);
  end if;
end;
$$;

-- ---- The giver settles it. Until then due_on, the original date, counts. ----
create or replace function public.team_settle(p_item uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); i public.team_items%rowtype;
begin
  i := private.team_open_item(p_item);
  if i.given_by is distinct from me then
    raise exception 'Only the person who gave this can settle the date.' using errcode = 'insufficient_privilege';
  end if;
  if i.reply <> 'suggested' then
    raise exception 'There is no suggested date to settle.' using errcode = 'check_violation';
  end if;
  if p_accept then
    update public.team_items
       set due_on = i.suggested_on, reply = 'confirmed', suggested_on = null, suggested_note = null where id = i.id;
    perform private.team_log(i.id, 'accepted', i.due_on, i.suggested_on);
  else
    -- The original date stands, and needs the owner's yes again.
    update public.team_items
       set reply = 'waiting', suggested_on = null, suggested_note = null where id = i.id;
    perform private.team_log(i.id, 'kept', i.suggested_on, i.due_on);
  end if;
end;
$$;

-- ---- The giver (or the owner, for the wording) edits it ----
create or replace function public.team_edit_item(p_item uuid, p_title text, p_done_when text, p_due date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); i public.team_items%rowtype;
begin
  i := private.team_open_item(p_item);
  if me <> i.owner_id and i.given_by is distinct from me then
    raise exception 'Only the giver or the owner can change this.' using errcode = 'insufficient_privilege';
  end if;
  if p_due <> i.due_on and i.given_by is distinct from me and i.given_by is not null then
    raise exception 'Suggest another date instead; the giver settles it.' using errcode = 'insufficient_privilege';
  end if;
  update public.team_items
     set title = btrim(p_title),
         done_when = nullif(btrim(coalesce(p_done_when, '')), ''),
         due_on = p_due,
         -- A new date from someone else needs a new yes.
         reply = case when p_due = i.due_on then i.reply when i.owner_id = me then 'confirmed' else 'waiting' end,
         suggested_on = case when p_due = i.due_on then i.suggested_on end,
         suggested_note = case when p_due = i.due_on then i.suggested_note end
   where id = i.id;
  if p_due <> i.due_on then perform private.team_log(i.id, 'moved', i.due_on, p_due); end if;
end;
$$;

create or replace function public.team_finish(p_item uuid, p_done boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); i public.team_items%rowtype;
begin
  select * into i from public.team_items where id = p_item and removed_at is null for update;
  if not found then raise exception 'That no longer exists.' using errcode = 'no_data_found'; end if;
  if i.owner_id <> me then
    raise exception 'Only the person who owes this can mark it done.' using errcode = 'insufficient_privilege';
  end if;
  if p_done = (i.done_at is not null) then return; end if;
  if not p_done and i.kind = 'goal' and exists (
    select 1 from public.team_items g where g.project_id = i.project_id and g.kind = 'goal'
      and g.done_at is null and g.removed_at is null) then
    raise exception 'This project already has a newer goal.' using errcode = 'check_violation';
  end if;
  -- Finishing also settles any open question about the date.
  update public.team_items
     set done_at = case when p_done then now() end,
         reply = 'confirmed', suggested_on = null, suggested_note = null
   where id = i.id;
  perform private.team_log(i.id, case when p_done then 'done' else 'reopened' end);
end;
$$;

create or replace function public.team_remove(p_what text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); n int; m uuid;
begin
  if p_what = 'item' then
    update public.team_items set removed_at = now()
     where id = p_id and removed_at is null and (given_by = me or (given_by is null and owner_id = me));
    get diagnostics n = row_count;
    if n = 1 then perform private.team_log(p_id, 'removed'); end if;
  elsif p_what = 'decision' then
    -- Only a slip of the tongue during the call. Once the meeting is closed a
    -- decision is on record and can only be replaced.
    update public.team_decisions d set removed_at = now()
     where d.id = p_id and d.removed_at is null and d.created_by = me
       and exists (select 1 from public.team_meetings t where t.id = d.meeting_id and t.closed_at is null)
       and not exists (select 1 from public.team_decisions r where r.replaces_id = d.id and r.removed_at is null);
    get diagnostics n = row_count;
    -- Free what it pointed at, so the old decision stands again and the vote can be saved again.
    if n = 1 then update public.team_decisions set replaces_id = null, poll_id = null where id = p_id; end if;
  elsif p_what = 'poll' then
    update public.team_polls set removed_at = now()
     where id = p_id and removed_at is null and created_by = me
       and not exists (select 1 from public.team_decisions d where d.poll_id = p_id);
    get diagnostics n = row_count;
  end if;
  if coalesce(n, 0) = 0 then
    raise exception 'Only the person who added this can remove it, and a decision only while its meeting is open.'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- ---- Decisions ----
create or replace function public.team_decide(
  p_body text, p_reason text default null, p_meeting uuid default null,
  p_replaces uuid default null, p_decided_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); v_id uuid;
begin
  if p_replaces is not null then
    perform 1 from public.team_decisions where id = p_replaces and removed_at is null for update;
    if not found then raise exception 'That decision no longer exists.' using errcode = 'no_data_found'; end if;
    if exists (select 1 from public.team_decisions where replaces_id = p_replaces) then
      raise exception 'That decision was already replaced. Replace the newer one.' using errcode = 'check_violation';
    end if;
  end if;
  insert into public.team_decisions (meeting_id, body, reason, decided_on, replaces_id, created_by)
  values (p_meeting, btrim(p_body), nullif(btrim(coalesce(p_reason, '')), ''),
          coalesce(p_decided_on, (now() at time zone 'Europe/Istanbul')::date), p_replaces, me)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.team_edit_decision(p_id uuid, p_body text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  perform private.team_guard();
  update public.team_decisions d
     set body = btrim(p_body), reason = nullif(btrim(coalesce(p_reason, '')), '')
   where d.id = p_id and d.removed_at is null
     and exists (select 1 from public.team_meetings t where t.id = d.meeting_id and t.closed_at is null);
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'The meeting is closed. Replace the decision instead.' using errcode = 'check_violation';
  end if;
end;
$$;

-- ---- Votes ----
create or replace function public.team_ask(p_question text, p_options text[], p_meeting uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); v_id uuid; v_opts text[];
begin
  select array_agg(o order by n) into v_opts from (
    select btrim(o) as o, min(n) as n from unnest(p_options) with ordinality as x(o, n)
    where btrim(o) <> '' group by btrim(o)) s;
  if coalesce(cardinality(v_opts), 0) not between 2 and 8 then
    raise exception 'A vote needs 2 to 8 different options.' using errcode = 'check_violation';
  end if;
  insert into public.team_polls (question, meeting_id, created_by)
  values (btrim(p_question), p_meeting, me) returning id into v_id;
  insert into public.team_poll_options (poll_id, label, position)
  select v_id, o, n from unnest(v_opts) with ordinality as x(o, n);
  return v_id;
end;
$$;

create or replace function public.team_vote(p_option uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); v_poll uuid;
begin
  select p.id into v_poll from public.team_polls p
    join public.team_poll_options o on o.poll_id = p.id
   where o.id = p_option and p.closed_at is null and p.removed_at is null
   for share of p;
  if not found then raise exception 'This vote is closed.' using errcode = 'check_violation'; end if;
  insert into public.team_poll_votes (poll_id, user_id, option_id) values (v_poll, me, p_option)
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id, voted_at = now();
end;
$$;

-- Close a vote; with an option, also save that result as a decision.
create or replace function public.team_close_poll(p_poll uuid, p_option uuid default null, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard(); p public.team_polls%rowtype; v_label text; v_id uuid;
begin
  select * into p from public.team_polls where id = p_poll and removed_at is null for update;
  if not found then raise exception 'That vote no longer exists.' using errcode = 'no_data_found'; end if;
  update public.team_polls set closed_at = coalesce(closed_at, now()) where id = p.id;
  if p_option is null then return null; end if;
  if exists (select 1 from public.team_decisions where poll_id = p.id) then
    raise exception 'This result is already saved as a decision.' using errcode = 'check_violation';
  end if;
  select label into v_label from public.team_poll_options where id = p_option and poll_id = p.id;
  if not found then raise exception 'That option is not part of this vote.' using errcode = 'check_violation'; end if;
  insert into public.team_decisions (meeting_id, body, reason, decided_on, poll_id, created_by)
  values (p.meeting_id, p.question || ' → ' || v_label, nullif(btrim(coalesce(p_reason, '')), ''),
          (now() at time zone 'Europe/Istanbul')::date, p.id, me)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---- Projects ----
create or replace function public.team_set_project(p_project uuid, p_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.team_guard();
  if not exists (select 1 from public.projects where id = p_project and not is_demo) then
    raise exception 'That project no longer exists.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.team_members where user_id = p_owner) then
    raise exception 'Pick one of the team.' using errcode = 'check_violation';
  end if;
  insert into public.team_projects (project_id, owner_id) values (p_project, p_owner)
  on conflict (project_id) do update set owner_id = excluded.owner_id;
  -- The open goal goes with the project, and the new owner has to say yes to it.
  update public.team_items
     set owner_id = p_owner, suggested_on = null, suggested_note = null,
         reply = case when p_owner = auth.uid() then 'confirmed' else 'waiting' end
   where project_id = p_project and kind = 'goal' and done_at is null and removed_at is null
     and owner_id <> p_owner;
end;
$$;

-- Status only: pausing must not touch the goal, its date or its history.
create or replace function public.team_set_project_status(p_project uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.team_guard();
  if p_status not in ('active', 'paused', 'done') then
    raise exception 'Invalid status.' using errcode = 'check_violation';
  end if;
  update public.projects p set status = p_status
   where p.id = p_project and exists (select 1 from public.team_projects t where t.project_id = p.id);
  if not found then raise exception 'That project has no owner yet.' using errcode = 'no_data_found'; end if;
end;
$$;

create or replace function public.team_mark_seen()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.team_guard();
begin
  insert into public.team_seen (user_id, seen_at) values (me, now())
  on conflict (user_id) do update set seen_at = now();
end;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.proname like 'team\_%' and n.nspname in ('public', 'private') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    -- The private helpers are only ever called from inside the public ones.
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Notifications
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'debug_task_new', 'debug_suggested', 'idea_new', 'idea_promoted',
    'idea_comment', 'reminder_shared', 'learn_question', 'learn_answer',
    'status_change', 'message', 'debug_note', 'learn_proof', 'learn_review',
    'creative_assigned', 'creative_status', 'creative_review',
    'client_intake', 'test_retest',
    'team_given', 'team_date', 'team_vote'
  ));

-- ---------------------------------------------------------------------------
-- 6. The five, and the meetings already written down in Comms
-- ---------------------------------------------------------------------------
do $$
declare
  c_parsa constant uuid := '08282e94-5b20-4d81-8561-8679ea08427f';
  c_majed constant uuid := '3083a007-dfd5-40f0-b260-6f3d1f93eb01';
  c_saeed constant uuid := '78c7c437-37c5-4fea-9095-3751834c070d';
  c_kemal constant uuid := '3b6f86f3-4fa0-4fb2-8952-f8d173996648';
  v_ameen uuid;
  n int;
begin
  -- Only on the database these people live in (as 0094).
  if (select count(*) from public.profiles where id in (c_parsa, c_majed, c_saeed, c_kemal)) = 4 then
    select count(*) into n from public.profiles where kind = 'member' and full_name ~* '^\s*ameen\M';
    if n <> 1 then
      raise exception 'Expected exactly one team account called Ameen, found %', n;
    end if;
    select id into v_ameen from public.profiles where kind = 'member' and full_name ~* '^\s*ameen\M';
    insert into public.team_members (user_id, position)
    values (c_parsa, 1), (c_majed, 2), (c_kemal, 3), (c_saeed, 4), (v_ameen, 5);
  end if;

  insert into public.team_meetings (title, held_on, attendees, notes, closed_at, comms_meeting_id, created_by, created_at)
  select m.title, m.held_on, m.attendees,
         nullif(left(concat_ws(E'\n\n', nullif(btrim(m.summary), ''), nullif(btrim(m.notes), '')), 20000), ''),
         m.updated_at, m.id, m.created_by, m.created_at
    from public.comms_meetings m where not m.is_demo;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Fail the migration if the access model is not what this file claims
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from pg_tables t join pg_class c
    on c.relname = t.tablename and c.relnamespace = 'public'::regnamespace
   where t.schemaname = 'public' and t.tablename like 'team\_%' and not c.relrowsecurity;
  if n > 0 then raise exception 'agreed: % table(s) without row security', n; end if;

  select count(*) into n from information_schema.role_table_grants
   where table_schema = 'public' and table_name like 'team\_%'
     and (grantee in ('anon', 'PUBLIC')
          or (grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')));
  if n > 0 then raise exception 'agreed: % grant(s) too many', n; end if;

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename like 'team\_%'
     and coalesce(qual, '') || coalesce(with_check, '') not like '%is_team_member%';
  if n > 0 then raise exception 'agreed: % policy(ies) not limited to the team', n; end if;
end $$;

commit;
