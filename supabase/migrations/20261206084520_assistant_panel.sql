-- The assistant panel's urgent alerts.
--
-- Applied to the hosted project on 2026-12-06 with Majed's OK.
--
-- What it adds:
--   * assistant.owner: the one person the assistant belongs to. Urgent pushes
--     only ever go to this user's devices.
--   * assistant.urgent_marks: things the owner marked as urgent (a debug task,
--     a milestone, a project, a test case, a reminder, an idea). When anyone
--     else changes one, the owner's phone buzzes.
--   * assistant.urgent_alerts: a record of every urgent push.
--   * public.assistant_send_urgent: a coworker sends the owner an urgent push.
--   * public.assistant_push_to_owner: the owner's own processes (the brain on
--     his Mac, signed in as him) push to his devices. Stores no text.
--
-- Why the database sends the push: a coworker's session can't read the
-- owner's push tokens (RLS on push_tokens), and the panel must not use the
-- service role key. So assistant.deliver(), a SECURITY DEFINER function,
-- reads the owner's tokens and hands the request to pg_net. It reads no one
-- else's tokens, and nothing outside the database ever sees a token.
--
-- Optional: if Expo's "enhanced push security" is on, store the access token
-- in Vault under the name 'expo_access_token'.

create extension if not exists pg_net with schema extensions;

-- ── Owner ───────────────────────────────────────────────────────────────────

create table assistant.owner (
  singleton boolean primary key default true check (singleton),
  user_id   uuid not null references public.profiles (id) on delete restrict
);

-- Majed.
insert into assistant.owner (user_id) values ('3083a007-dfd5-40f0-b260-6f3d1f93eb01');

alter table assistant.owner enable row level security;
-- No policies and no grants: only the functions below read it.
revoke all on assistant.owner from anon, authenticated, public;

create function assistant.owner_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$ select user_id from assistant.owner where singleton $$;

create function public.assistant_is_owner()
returns boolean
language sql stable
set search_path = ''
as $$ select (select auth.uid()) is not distinct from assistant.owner_id() and (select auth.uid()) is not null $$;

revoke all on function assistant.owner_id() from public, anon;
grant execute on function assistant.owner_id() to authenticated;
revoke all on function public.assistant_is_owner() from public, anon;
grant execute on function public.assistant_is_owner() to authenticated;

-- ── Urgent marks ────────────────────────────────────────────────────────────

create table assistant.urgent_marks (
  id         uuid primary key default gen_random_uuid(),
  entity     text not null check (entity in
               ('debug_task', 'project_milestone', 'project', 'test_case', 'reminder', 'idea')),
  entity_id  uuid not null,
  label      text not null check (char_length(label) between 1 and 200),
  -- Path inside Kagu OS the push opens.
  url        text not null check (url ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  created_at timestamptz not null default now(),
  unique (entity, entity_id)
);

alter table assistant.urgent_marks enable row level security;

create policy urgent_marks_owner_select on assistant.urgent_marks
  for select to authenticated using ((select public.assistant_is_owner()));
create policy urgent_marks_owner_insert on assistant.urgent_marks
  for insert to authenticated with check ((select public.assistant_is_owner()));
create policy urgent_marks_owner_delete on assistant.urgent_marks
  for delete to authenticated using ((select public.assistant_is_owner()));

revoke all on assistant.urgent_marks from anon, public;
grant select, insert, delete on assistant.urgent_marks to authenticated;

-- ── Alerts ──────────────────────────────────────────────────────────────────

create table assistant.urgent_alerts (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source     text not null check (source in ('coworker', 'mark', 'self')),
  sender_id  uuid references public.profiles (id) on delete set null,
  title      text check (char_length(title) <= 160),
  body       text check (char_length(body) <= 500),
  url        text not null check (url ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  mark_id    uuid references assistant.urgent_marks (id) on delete set null,
  -- How many of the owner's devices it was sent to.
  devices    int not null default 0,
  request_id bigint,
  -- Pushes from the owner's own processes may carry a private sender name
  -- ("New WhatsApp from ..."), so their text is never stored.
  constraint self_alerts_store_no_text check (source <> 'self' or (title is null and body is null))
);

create index urgent_alerts_by_time on assistant.urgent_alerts (created_at desc);
create index urgent_alerts_by_sender on assistant.urgent_alerts (sender_id, created_at desc);

alter table assistant.urgent_alerts enable row level security;

-- The owner sees every alert; a coworker sees the ones they sent.
create policy urgent_alerts_select on assistant.urgent_alerts
  for select to authenticated
  using ((select public.assistant_is_owner()) or sender_id = (select auth.uid()));

-- No insert, update or delete for anyone: rows only come from the functions below.
revoke all on assistant.urgent_alerts from anon, public;
grant select on assistant.urgent_alerts to authenticated;

-- ── Delivery ────────────────────────────────────────────────────────────────

-- Sends one push to every device of the owner, and only the owner.
-- pg_net sends it after the transaction commits.
create function assistant.deliver(p_alert_id uuid, p_title text, p_body text, p_url text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tokens   text[];
  v_messages jsonb;
  v_headers  jsonb := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json');
  v_access   text;
  v_request  bigint;
begin
  select array_agg(t.token order by t.token) into v_tokens
  from public.push_tokens t
  where t.user_id = assistant.owner_id();

  if v_tokens is null then
    return;
  end if;

  select jsonb_agg(jsonb_build_object(
           'to', token,
           'title', p_title,
           'body', p_body,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'default',
           'data', jsonb_build_object('url', p_url, 'urgent', true)))
    into v_messages
  from unnest(v_tokens) as token;

  begin
    select decrypted_secret into v_access from vault.decrypted_secrets where name = 'expo_access_token' limit 1;
  exception when others then
    v_access := null;
  end;
  if v_access is not null then
    v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_access);
  end if;

  select net.http_post(
           url := 'https://exp.host/--/api/v2/push/send',
           body := v_messages,
           headers := v_headers,
           timeout_milliseconds := 5000)
    into v_request;

  update assistant.urgent_alerts
     set devices = coalesce(array_length(v_tokens, 1), 0), request_id = v_request
   where id = p_alert_id;
end;
$$;

revoke all on function assistant.deliver(uuid, text, text, text) from public, anon, authenticated;

-- ── A coworker sends the owner an urgent push ───────────────────────────────

create function public.assistant_send_urgent(p_message text, p_url text default '/')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_name  text;
  v_msg   text := btrim(coalesce(p_message, ''));
  v_url   text := coalesce(nullif(btrim(p_url), ''), '/');
  v_id    uuid;
begin
  -- Members only: no clients, no anonymous callers.
  select coalesce(nullif(btrim(p.full_name), ''), 'A coworker') into v_name
  from public.profiles p
  where p.id = v_me and p.kind = 'member';
  if not found then
    raise exception 'Only Kagu team members can send urgent alerts.' using errcode = 'insufficient_privilege';
  end if;

  if char_length(v_msg) < 1 or char_length(v_msg) > 500 then
    raise exception 'Write a message of 1 to 500 characters.' using errcode = 'check_violation';
  end if;
  if v_url !~ '^/[A-Za-z0-9/_?=&.-]*$' then
    v_url := '/';
  end if;

  -- At most 5 urgent alerts per sender in 10 minutes.
  if (select count(*) from assistant.urgent_alerts a
      where a.sender_id = v_me and a.source = 'coworker'
        and a.created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Too many urgent alerts. Try again in a few minutes.' using errcode = 'check_violation';
  end if;

  insert into assistant.urgent_alerts (source, sender_id, title, body, url)
  values ('coworker', v_me, 'Urgent from ' || left(v_name, 60), v_msg, v_url)
  returning id into v_id;

  perform assistant.deliver(v_id, 'Urgent from ' || left(v_name, 60), v_msg, v_url);
  return v_id;
end;
$$;

revoke all on function public.assistant_send_urgent(text, text) from public, anon;
grant execute on function public.assistant_send_urgent(text, text) to authenticated;

-- ── The owner's own processes push to the owner ─────────────────────────────

-- For the brain on Majed's Mac (signed in as him): the WhatsApp watcher, the
-- health check, finished Claude Code tasks. The text goes to Expo and is
-- not stored.
create function public.assistant_push_to_owner(p_title text, p_body text default null, p_url text default '/assistant')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_url text := coalesce(nullif(btrim(p_url), ''), '/assistant');
  v_id  uuid;
begin
  if not public.assistant_is_owner() then
    raise exception 'Only the owner can push to the owner''s devices.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 160 or char_length(coalesce(p_body, '')) > 500 then
    raise exception 'Title 1 to 160 characters, body at most 500.' using errcode = 'check_violation';
  end if;
  if v_url !~ '^/[A-Za-z0-9/_?=&.-]*$' then
    v_url := '/assistant';
  end if;

  insert into assistant.urgent_alerts (source, sender_id, url)
  values ('self', (select auth.uid()), v_url)
  returning id into v_id;

  perform assistant.deliver(v_id, btrim(p_title), p_body, v_url);
  return v_id;
end;
$$;

revoke all on function public.assistant_push_to_owner(text, text, text) from public, anon;
grant execute on function public.assistant_push_to_owner(text, text, text) to authenticated;

-- ── Marking something urgent ────────────────────────────────────────────────

-- SECURITY INVOKER: the owner can only mark what his own login can see, and
-- the insert goes through the owner-only policy.
create function public.assistant_mark_urgent(p_entity text, p_entity_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_label text;
  v_url   text;
  v_id    uuid;
begin
  if not public.assistant_is_owner() then
    raise exception 'Only the owner can mark things as urgent.' using errcode = 'insufficient_privilege';
  end if;

  case p_entity
    when 'debug_task' then
      select t.title, '/debug' into v_label, v_url from public.debug_tasks t where t.id = p_entity_id;
    when 'project_milestone' then
      select m.title, '/work/projects/' || m.project_id || '/client' into v_label, v_url
      from public.project_milestones m where m.id = p_entity_id;
    when 'project' then
      select p.name, '/work/projects/' || p.id into v_label, v_url from public.projects p where p.id = p_entity_id;
    when 'test_case' then
      select c.title, '/testing' into v_label, v_url from public.test_cases c where c.id = p_entity_id;
    when 'reminder' then
      select r.text, '/' into v_label, v_url from public.reminders r where r.id = p_entity_id;
    when 'idea' then
      select i.title, '/work/ideas/' || i.id into v_label, v_url from public.ideas i where i.id = p_entity_id;
    else
      raise exception 'That can''t be marked as urgent.' using errcode = 'check_violation';
  end case;

  if v_label is null then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;

  insert into assistant.urgent_marks (entity, entity_id, label, url)
  values (p_entity, p_entity_id, left(coalesce(nullif(btrim(v_label), ''), 'Untitled'), 200), v_url)
  on conflict (entity, entity_id) do nothing
  returning id into v_id;
  if v_id is null then
    select m.id into v_id from assistant.urgent_marks m where m.entity = p_entity and m.entity_id = p_entity_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.assistant_mark_urgent(text, uuid) from public, anon;
grant execute on function public.assistant_mark_urgent(text, uuid) to authenticated;

-- ── When a marked thing changes ─────────────────────────────────────────────

-- AFTER UPDATE trigger. tg_argv[0] is the entity name, the rest are the
-- columns to watch. The owner's own changes don't buzz his phone.
create function assistant.on_marked_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me      uuid := (select auth.uid());
  v_mark    assistant.urgent_marks%rowtype;
  v_old     jsonb := to_jsonb(old);
  v_new     jsonb := to_jsonb(new);
  v_changes text[] := '{}';
  v_col     text;
  v_who     text;
  v_body    text;
  v_id      uuid;
  i         int;
begin
  if v_me is not null and v_me = assistant.owner_id() then
    return null;
  end if;

  select * into v_mark from assistant.urgent_marks m
  where m.entity = tg_argv[0] and m.entity_id = (v_new ->> 'id')::uuid;
  if not found then
    return null;
  end if;

  for i in 1 .. tg_nargs - 1 loop
    v_col := tg_argv[i];
    if (v_old -> v_col) is distinct from (v_new -> v_col) then
      v_changes := v_changes || (replace(v_col, '_', ' ') || ': '
        || coalesce(v_old ->> v_col, 'none') || ' → ' || coalesce(v_new ->> v_col, 'none'));
    end if;
  end loop;
  if cardinality(v_changes) = 0 then
    return null;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'Someone') into v_who from public.profiles p where p.id = v_me;
  v_body := left(coalesce(v_who, 'Kagu OS') || ' changed ' || array_to_string(v_changes, ', '), 500);

  insert into assistant.urgent_alerts (source, sender_id, title, body, url, mark_id)
  values ('mark', v_me, left(v_mark.label, 160), v_body, v_mark.url, v_mark.id)
  returning id into v_id;

  perform assistant.deliver(v_id, left(v_mark.label, 160), v_body, v_mark.url);
  return null;
end;
$$;

revoke all on function assistant.on_marked_change() from public, anon, authenticated;

create trigger assistant_urgent_debug_tasks
  after update on public.debug_tasks
  for each row execute function assistant.on_marked_change('debug_task', 'state', 'assignee_id', 'priority', 'due_on');
create trigger assistant_urgent_project_milestones
  after update on public.project_milestones
  for each row execute function assistant.on_marked_change('project_milestone', 'status', 'target_on');
create trigger assistant_urgent_projects
  after update on public.projects
  for each row execute function assistant.on_marked_change('project', 'status', 'due_on');
create trigger assistant_urgent_test_cases
  after update on public.test_cases
  for each row execute function assistant.on_marked_change('test_case', 'status');
create trigger assistant_urgent_reminders
  after update on public.reminders
  for each row execute function assistant.on_marked_change('reminder', 'done', 'due_on');
create trigger assistant_urgent_ideas
  after update on public.ideas
  for each row execute function assistant.on_marked_change('idea', 'status', 'stage');

-- ── Reading and unmarking, for the panel ────────────────────────────────────
-- SECURITY INVOKER, so RLS decides: the owner sees all, a coworker sees only
-- the alerts they sent and no marks. They live in public so the panel doesn't
-- depend on the assistant schema being exposed through the API.

create function public.assistant_unmark_urgent(p_mark_id uuid)
returns void
language sql
set search_path = ''
as $$ delete from assistant.urgent_marks where id = p_mark_id $$;

create function public.assistant_urgent_marks()
returns table (id uuid, entity text, entity_id uuid, label text, url text, created_at timestamptz)
language sql stable
set search_path = ''
as $$ select m.id, m.entity, m.entity_id, m.label, m.url, m.created_at from assistant.urgent_marks m order by m.created_at desc $$;

create function public.assistant_recent_alerts(p_limit int default 30)
returns table (id uuid, created_at timestamptz, source text, sender_id uuid, title text, body text, url text, devices int)
language sql stable
set search_path = ''
as $$
  select a.id, a.created_at, a.source, a.sender_id, a.title, a.body, a.url, a.devices
  from assistant.urgent_alerts a
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

revoke all on function public.assistant_unmark_urgent(uuid) from public, anon;
revoke all on function public.assistant_urgent_marks() from public, anon;
revoke all on function public.assistant_recent_alerts(int) from public, anon;
grant execute on function public.assistant_unmark_urgent(uuid) to authenticated;
grant execute on function public.assistant_urgent_marks() to authenticated;
grant execute on function public.assistant_recent_alerts(int) to authenticated;
