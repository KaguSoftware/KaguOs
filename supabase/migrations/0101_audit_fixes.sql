-- 0101: Audit fixes. Access rules that let the wrong login read or change
-- things, plus three trigger gaps. No data is rewritten or deleted.
--
--   1. Who counts as "the team": a deleted login, a new sign-up and the App
--      Store review login no longer do.
--   2. Rules that only said "not a client", or nothing at all.
--   3. Files: a storage SELECT policy also governs list(), so "the path is
--      only discoverable through the protected row" was never true.
--   4. Test accounts: view-only Work members could write (0053's rule).
--   5. Column grants on messages (0049 forgot 0045).
--   6. created_by cannot be changed by an editor.
--   7. Finance: reversals checked on update, FX edits audited.
--   8. Client plan: hidden phases hide their steps; reopened phases reopen.
--   9. Access helpers run once per query instead of once per row.
--  10. Realtime: Comms meetings and notes, and who may join team presence.
--  11. Ideas: a vote can be switched, and only people who can vote count.
--      Chat: a view-only member can mark the group as read.
--
-- Safe to run twice.

begin;

-- ---------------------------------------------------------------------------
-- 1. Who
-- ---------------------------------------------------------------------------

-- Anyone without a live member profile is treated as a client. It used to
-- answer false for a missing profile, so a deleted login passed every
-- "not a client" rule until its token expired.
create or replace function private.is_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.kind = 'member'
  );
$$;

-- A colleague. The store review login (scripts/create-review-account.ts) is a
-- member with no grants that lives in showcase mode, so that is exactly what is
-- left out. A real member with no sections yet still counts.
create or replace function private.is_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.kind = 'member'
      and (
        not p.showcase_mode
        or p.is_admin
        or exists (select 1 from public.section_memberships m where m.user_id = p.id)
        or exists (select 1 from public.fin_members f where f.user_id = p.id)
        or exists (select 1 from public.team_members t where t.user_id = p.id)
      )
  );
$$;
revoke all on function private.is_team() from public, anon;
grant execute on function private.is_team() to authenticated, service_role;

-- showcase_mode is user-updatable (0015), so without this the review login
-- could switch it off through the API and become a colleague. The app's own
-- exit checks the password and then writes with the service role.
create or replace function private.showcase_exit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and old.showcase_mode and not new.showcase_mode
     and not private.is_team() then
    raise exception 'This account can only show demo data.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function private.showcase_exit_guard() from public, anon, authenticated;
drop trigger if exists profiles_showcase_exit on public.profiles;
create trigger profiles_showcase_exit before update of showcase_mode on public.profiles
  for each row execute function private.showcase_exit_guard();

-- A new login starts as a client with no projects, which can see nothing.
-- createUser and the scripts set the real kind straight after. Existing
-- accounts are not touched.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, kind)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', null), 'client');
  return new;
end;
$$;

-- A member turned client keeps no finance access, even if the row stays.
create or replace function private.is_fin_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.is_client()
     and exists (select 1 from public.fin_members m where m.user_id = (select auth.uid()))
$$;

-- ---------------------------------------------------------------------------
-- 2. Rules that only said "not a client", or nothing
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_team()));

drop policy if exists memberships_select on public.section_memberships;
create policy memberships_select on public.section_memberships
  for select to authenticated
  using ((select private.is_team()));

-- actor_id is always the sender in the app (notify.ts). Notifications written
-- by triggers and the service role do not pass through this policy.
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert to authenticated
  with check (
    (select private.is_team())
    and actor_id = (select auth.uid())
    and (href is null or href ~ '^/([^/\\]|$)')
  );

drop policy if exists reminders_select on public.reminders;
create policy reminders_select on public.reminders
  for select to authenticated
  using ((select private.is_team()) and (scope = 'team' or owner_id = (select auth.uid())));
drop policy if exists reminders_insert on public.reminders;
create policy reminders_insert on public.reminders
  for insert to authenticated
  with check (
    (select private.is_team())
    and created_by = (select auth.uid())
    and (
      (scope = 'personal' and owner_id = (select auth.uid()))
      or (scope = 'team' and owner_id is null)
    )
  );
drop policy if exists reminders_update on public.reminders;
create policy reminders_update on public.reminders
  for update to authenticated
  using ((select private.is_team()) and (scope = 'team' or owner_id = (select auth.uid())))
  with check ((select private.is_team()) and (scope = 'team' or owner_id = (select auth.uid())));
drop policy if exists reminders_delete on public.reminders;
create policy reminders_delete on public.reminders
  for delete to authenticated
  using (
    (select private.is_team())
    and (scope = 'team' or owner_id = (select auth.uid()) or (select private.is_admin()))
  );

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select to authenticated
  using ((select private.is_team()));

drop policy if exists debug_focus_select on public.debug_focus;
create policy debug_focus_select on public.debug_focus
  for select to authenticated
  using ((select private.is_member('debug')));

-- 0067's body with is_team() in front.
create or replace function private.sees_pinboard(aud text, ids uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_team() and (
    aud = 'everyone'
    or (aud = 'admins' and private.is_admin())
    or (aud = 'people' and (select auth.uid()) = any (ids))
    or (
      aud = 'work'
      and exists (
        select 1 from public.section_memberships m
        where m.user_id = (select auth.uid()) and m.section = 'work'
      )
    )
    or (
      aud = 'learn_only'
      and exists (
        select 1 from public.section_memberships m
        where m.user_id = (select auth.uid()) and m.section = 'learn'
      )
      and not exists (
        select 1 from public.section_memberships w
        where w.user_id = (select auth.uid()) and w.section = 'work'
      )
    )
  );
$$;

-- The assistant migrations carry timestamp names, so on a database replayed in
-- name order this function does not exist yet and there is nothing to replace.
-- 20261206084520's body with the is_team() check added.
do $do$
begin
  if to_regprocedure('public.assistant_send_urgent(text, text)') is null then return; end if;
  execute $fn$
create or replace function public.assistant_send_urgent(p_message text, p_url text default '/')
returns uuid
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_me    uuid := (select auth.uid());
  v_name  text;
  v_msg   text := btrim(coalesce(p_message, ''));
  v_url   text := coalesce(nullif(btrim(p_url), ''), '/');
  v_id    uuid;
begin
  -- Members only: no clients, no store review login, no anonymous callers.
  select coalesce(nullif(btrim(p.full_name), ''), 'A coworker') into v_name
  from public.profiles p
  where p.id = v_me and private.is_team();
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
$body$
  $fn$;
end $do$;

-- Typing follows chat, which left Work in 0052.
create or replace function private.can_use_typing_topic(t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when t = 'typing:team' then private.is_member('chat')
    -- split_part returns '' for a missing segment, and '' never casts to a
    -- uuid, so a malformed topic fails the comparison rather than erroring.
    when t like 'typing:dm:%' then
      private.is_member('chat')
      and (select auth.uid())::text in (split_part(t, ':', 3), split_part(t, ':', 4))
    else false
  end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Files
-- ---------------------------------------------------------------------------
-- The subqueries below run under the caller's own row policies.

create index if not exists message_images_file_path_idx on public.message_images (file_path);

drop policy if exists chat_images_storage_select on storage.objects;
create policy chat_images_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-images'
    and exists (select 1 from public.message_images i where i.file_path = storage.objects.name)
  );
drop policy if exists chat_images_storage_insert on storage.objects;
create policy chat_images_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-images'
    and (select private.can_write('chat'))
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- A row now opens a file, so a row may only name the sender's own file.
drop policy if exists message_images_insert on public.message_images;
create policy message_images_insert on public.message_images
  for insert to authenticated
  with check (
    (select private.can_write('chat'))
    and split_part(file_path, '/', 1) = (select auth.uid())::text
    and exists (
      select 1 from public.messages m
      where m.id = message_images.message_id and m.sender_id = (select auth.uid())
    )
  );

drop policy if exists learn_storage_select on storage.objects;
create policy learn_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'learn'
    and (select private.is_member('learn'))
    and (
      (storage.foldername(name))[1] is distinct from 'proof'
      or (storage.foldername(name))[2] = (select auth.uid())::text
      or (select private.is_admin())
    )
  );

-- Showcase opens the files of demo rows, never the whole bucket.
drop policy if exists debug_storage_select on storage.objects;
create policy debug_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'debug'
    and (
      (select private.is_member('debug'))
      or (
        (select private.in_showcase())
        and exists (
          select 1 from public.debug_task_images i
          where i.file_path = storage.objects.name and i.is_demo
        )
      )
    )
  );
drop policy if exists testing_storage_select on storage.objects;
create policy testing_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'debug' and name like 'testing/%'
    and (
      (select private.is_member('testing'))
      or (
        (select private.in_showcase())
        and exists (
          select 1 from public.test_result_images i
          where i.file_path = storage.objects.name and i.is_demo
        )
      )
    )
  );
drop policy if exists test_accounts_storage_select on storage.objects;
create policy test_accounts_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'test-accounts'
    and (
      (select private.is_member('work'))
      or (
        (select private.in_showcase())
        and exists (
          select 1 from public.project_test_account_images i
          where i.file_path = storage.objects.name and i.is_demo
        )
      )
    )
  );

-- A corrected receipt is a new file, so the change shows in the audit log.
drop policy if exists finance_objects_update on storage.objects;

-- ---------------------------------------------------------------------------
-- 4. Test accounts: writing needs can_write, as everywhere since 0053
-- ---------------------------------------------------------------------------
drop policy if exists test_accounts_storage_insert on storage.objects;
create policy test_accounts_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'test-accounts' and (select private.can_write('work')));
drop policy if exists test_accounts_storage_update on storage.objects;
create policy test_accounts_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'test-accounts' and (select private.can_write('work')));
drop policy if exists test_accounts_storage_delete on storage.objects;
create policy test_accounts_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'test-accounts' and (select private.can_write('work')));

drop policy if exists project_test_accounts_insert on public.project_test_accounts;
create policy project_test_accounts_insert on public.project_test_accounts
  for insert to authenticated
  with check ((select private.can_write('work')) and created_by = (select auth.uid()));
drop policy if exists project_test_accounts_update on public.project_test_accounts;
create policy project_test_accounts_update on public.project_test_accounts
  for update to authenticated
  using ((select private.can_write('work')))
  with check ((select private.can_write('work')));
drop policy if exists project_test_accounts_delete on public.project_test_accounts;
create policy project_test_accounts_delete on public.project_test_accounts
  for delete to authenticated
  using ((select private.can_write('work')));

drop policy if exists project_test_account_images_insert on public.project_test_account_images;
create policy project_test_account_images_insert on public.project_test_account_images
  for insert to authenticated
  with check ((select private.can_write('work')) and created_by = (select auth.uid()));
drop policy if exists project_test_account_images_delete on public.project_test_account_images;
create policy project_test_account_images_delete on public.project_test_account_images
  for delete to authenticated
  using ((select private.can_write('work')));

drop policy if exists project_test_account_categories_insert on public.project_test_account_categories;
create policy project_test_account_categories_insert on public.project_test_account_categories
  for insert to authenticated
  with check ((select private.can_write('work')) and created_by = (select auth.uid()));
drop policy if exists project_test_account_categories_update on public.project_test_account_categories;
create policy project_test_account_categories_update on public.project_test_account_categories
  for update to authenticated
  using ((select private.can_write('work')))
  with check ((select private.can_write('work')));
drop policy if exists project_test_account_categories_delete on public.project_test_account_categories;
create policy project_test_account_categories_delete on public.project_test_account_categories
  for delete to authenticated
  using ((select private.can_write('work')));

-- ---------------------------------------------------------------------------
-- 5. messages: 0045 again, now with the two columns 0049 added
-- ---------------------------------------------------------------------------
-- A table-level revoke also clears column grants, so the result is the same
-- whatever is granted now.
revoke insert, update, delete on table public.messages from public, anon, authenticated;
grant insert (sender_id, recipient_id, body, reply_to_id, task_id) on table public.messages to authenticated;
grant update (read_at) on table public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- 6. created_by decides who may delete, so an editor may not change it
-- ---------------------------------------------------------------------------
create or replace function private.pin_created_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.created_by is distinct from old.created_by
     -- The foreign key's "set null" when the author's account is deleted.
     and not (new.created_by is null
              and not exists (select 1 from public.profiles p where p.id = old.created_by)) then
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
revoke all on function private.pin_created_by() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['projects', 'debug_tasks', 'ideas', 'contacts', 'comms_meetings',
                           'comms_notes', 'marketing_campaigns', 'test_cases'] loop
    execute format('drop trigger if exists pin_created_by on public.%I', t);
    execute format('create trigger pin_created_by before update of created_by on public.%I
                    for each row execute function private.pin_created_by()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Finance
-- ---------------------------------------------------------------------------
-- 0091's check, now also when a row is posted or its money fields change.
-- Voiding and editing descriptions skip it.
create or replace function private.fin_check_reversal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.fin_transactions%rowtype;
begin
  if new.reverses_id is null then return new; end if;
  if tg_op = 'UPDATE'
     and not (new.status = 'posted' and old.status <> 'posted')
     and (new.reverses_id, new.amount_minor, new.currency, new.direction, new.account_id, new.counter_account_id)
         is not distinct from
         (old.reverses_id, old.amount_minor, old.currency, old.direction, old.account_id, old.counter_account_id) then
    return new;
  end if;
  select * into o from public.fin_transactions where id = new.reverses_id;
  if not found then
    raise exception 'reversal target % does not exist', new.reverses_id using errcode = 'foreign_key_violation';
  end if;
  if o.reverses_id is not null then
    raise exception 'a reversal row cannot itself be reversed' using errcode = 'restrict_violation';
  end if;
  if o.status <> 'posted' then
    raise exception 'only a posted row can be reversed (target is %)', o.status using errcode = 'restrict_violation';
  end if;
  if o.amount_minor <> new.amount_minor or o.currency <> new.currency then
    raise exception 'a reversal must repeat the original amount and currency' using errcode = 'restrict_violation';
  end if;
  if o.direction = 'transfer' then
    if new.direction <> 'transfer' or new.account_id is distinct from o.counter_account_id
       or new.counter_account_id is distinct from o.account_id then
      raise exception 'a transfer reversal must swap the accounts' using errcode = 'restrict_violation';
    end if;
  elsif new.direction = o.direction or new.direction = 'transfer' then
    raise exception 'a reversal must have the opposite direction' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
drop trigger if exists fin_b_reversal_check on public.fin_transactions;
create trigger fin_b_reversal_check before insert or update on public.fin_transactions
  for each row execute function private.fin_check_reversal();

-- The daily TCMB upsert rewrites unchanged rows, so only real changes are logged.
drop trigger if exists fin_z_audit on public.fin_fx_rates;
create trigger fin_z_audit after insert or delete on public.fin_fx_rates
  for each row execute function private.fin_audit();
drop trigger if exists fin_z_audit_update on public.fin_fx_rates;
create trigger fin_z_audit_update after update on public.fin_fx_rates
  for each row
  when ((old.rate_date, old.currency, old.forex_buying, old.forex_selling, old.source)
        is distinct from
        (new.rate_date, new.currency, new.forex_buying, new.forex_selling, new.source))
  execute function private.fin_audit();

-- ---------------------------------------------------------------------------
-- 8. The client's plan
-- ---------------------------------------------------------------------------
-- Security definer because a policy on project_milestones cannot read
-- project_milestones without recursing.
create or replace function private.milestone_parent_visible(p_parent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_parent is null or exists (
    select 1 from public.project_milestones m where m.id = p_parent and m.visible_to_client
  );
$$;
revoke all on function private.milestone_parent_visible(uuid) from public, anon;
grant execute on function private.milestone_parent_visible(uuid) to authenticated, service_role;

drop policy if exists project_milestones_select on public.project_milestones;
create policy project_milestones_select on public.project_milestones
  for select to authenticated
  using (
    (select private.is_member('work'))
    or (select private.is_member('management'))
    or (
      project_id = any (private.client_project_ids())
      and visible_to_client
      and private.milestone_parent_visible(parent_id)
    )
  );

-- 0075's sync with one new branch: completion dropped below 100 while the
-- status still says done, which is what a rolled-up phase looks like after one
-- of its steps is reopened.
create or replace function private.milestone_completion_sync()
returns trigger
language plpgsql
as $$
declare
  completion_changed boolean;
  status_changed boolean;
begin
  -- Spelled out rather than folded into the declarations: on INSERT `old` is
  -- unassigned, and SQL does not promise to short-circuit an OR before
  -- touching it.
  if tg_op = 'INSERT' then
    completion_changed := true;
    status_changed := true;
  else
    completion_changed := new.completion is distinct from old.completion;
    status_changed := new.status is distinct from old.status;
  end if;

  if status_changed and new.status = 'done' then
    -- Marked done: it is finished, whatever the slider said a moment ago.
    new.completion := 100;
  elsif completion_changed and new.completion >= 100 then
    -- Dragged to the end: that IS done.
    new.status := 'done';
  elsif completion_changed and not status_changed and new.status = 'done' then
    new.status := 'in_progress';
    new.done_on := null;
  elsif completion_changed and new.completion > 0 and new.status = 'planned' then
    -- Work has started on something still labelled "planned".
    new.status := 'in_progress';
  elsif tg_op = 'UPDATE' and status_changed and old.status = 'done'
        and new.status <> 'done' and not completion_changed
        and new.completion >= 100 then
    -- Reopened by hand. Zeroed rather than guessed at: left at 100 it would
    -- bounce straight back to done on the next write.
    new.completion := 0;
  end if;

  -- Filled, never overwritten: a back-dated completion survives.
  if new.status = 'done' then
    new.done_on := coalesce(new.done_on, current_date);
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 9. Access helpers once per query
-- ---------------------------------------------------------------------------
-- Every helper call that takes no column is wrapped in (select ...), which
-- Postgres evaluates once instead of per row. The rules are read back from the
-- catalog and changed in no other way, so 0100's wider projects_select (and
-- anything else live) keeps its exact meaning. Already wrapped calls are left
-- alone.
do $$
declare
  p record;
  pat constant text :=
    '(?<!SELECT )(auth\.uid\(\)|private\.(?:is_admin|is_client|is_team|is_team_member|is_fin_member|in_showcase)\(\)|private\.(?:is_member|can_write)\(''[a-z_]+''::text\))';
  v_using text;
  v_check text;
  v_path text := current_setting('search_path');
begin
  -- Makes the catalog print every table name with its schema.
  perform set_config('search_path', '', true);
  for p in
    select tablename, policyname, qual, with_check from pg_catalog.pg_policies
    where schemaname = 'public'
      and (qual ~ pat or with_check ~ pat)
  loop
    v_using := regexp_replace(p.qual, pat, '(select \1)', 'g');
    v_check := regexp_replace(p.with_check, pat, '(select \1)', 'g');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || v_using || ')', '')
      || coalesce(' with check (' || v_check || ')', '');
  end loop;
  perform set_config('search_path', v_path, true);
end $$;

-- ---------------------------------------------------------------------------
-- 10. Realtime
-- ---------------------------------------------------------------------------
-- 0037 never published these two, though the Comms page listens to them. Same
-- guarded add as 0029, so a table added by hand in production is fine.
do $$
declare t text;
begin
  foreach t in array array['comms_meetings', 'comms_notes'] loop
    execute format('alter table public.%I replica identity full', t);
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Who may see and announce themselves on the team presence channel. These only
-- bind a channel opened with `private: true`, as use-live-presence.ts does, so
-- this must be live before that code is. No condition on
-- realtime.messages.extension: joining a private channel also checks broadcast.
drop policy if exists team_presence_receive on realtime.messages;
create policy team_presence_receive on realtime.messages
  for select to authenticated
  using ((select realtime.topic()) = 'presence:team' and (select private.is_team()));
drop policy if exists team_presence_send on realtime.messages;
create policy team_presence_send on realtime.messages
  for insert to authenticated
  with check ((select realtime.topic()) = 'presence:team' and (select private.is_team()));

-- ---------------------------------------------------------------------------
-- 11. Votes and read markers
-- ---------------------------------------------------------------------------
-- Switching a vote is an upsert, which needs an UPDATE policy as well.
drop policy if exists idea_votes_update on public.idea_votes;
create policy idea_votes_update on public.idea_votes
  for update to authenticated
  using ((select private.can_write('work')) and user_id = (select auth.uid()))
  with check ((select private.can_write('work')) and user_id = (select auth.uid()));

-- 0053 added view-only Work; those people can't vote, so waiting for them would
-- keep an idea open forever. Open ideas keep the total they were posted with.
create or replace function private.work_access_count()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from (
    select p.id from public.profiles p where p.is_admin
    union
    select m.user_id from public.section_memberships m
    where m.section = 'work' and m.access = 'write'
  ) as work_people;
$$;

-- Your own read marker isn't content: reading the chat is enough to move it.
drop policy if exists message_reads_insert on public.message_reads;
create policy message_reads_insert on public.message_reads
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member('chat')));

-- ---------------------------------------------------------------------------
-- 12. Assertions: fail the migration if the access model is not what we claim
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  -- 0053's rule: is_member() reads, can_write() writes. Read markers excepted.
  select count(*) into n from pg_policies
  where schemaname in ('public', 'storage') and cmd <> 'SELECT' and tablename <> 'message_reads'
    and (coalesce(qual, '') ~ 'is_member\(' or coalesce(with_check, '') ~ 'is_member\(');
  if n > 0 then raise exception 'audit: % write policy(ies) use is_member', n; end if;

  select count(*) into n from pg_policies
  where schemaname = 'public'
    and tablename in ('reminders', 'announcements', 'section_memberships', 'debug_focus')
    and cmd = 'SELECT' and qual !~ 'is_team\(|is_member\(';
  if n > 0 then raise exception 'audit: % internal table(s) readable by a client', n; end if;

  select count(*) into n from pg_policies
  where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
    and qual ~ 'in_showcase' and qual !~ 'is_demo';
  if n > 0 then raise exception 'audit: % bucket(s) open to showcase', n; end if;

  if has_column_privilege('authenticated', 'public.messages', 'body', 'UPDATE')
     or has_column_privilege('authenticated', 'public.messages', 'sender_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.messages', 'created_at', 'INSERT') then
    raise exception 'audit: messages can still be forged';
  end if;
  if not (has_column_privilege('authenticated', 'public.messages', 'reply_to_id', 'INSERT')
          and has_column_privilege('authenticated', 'public.messages', 'task_id', 'INSERT')
          and has_column_privilege('authenticated', 'public.messages', 'read_at', 'UPDATE')) then
    raise exception 'audit: chat cannot send or mark as read';
  end if;

  -- 0100's widening must survive.
  if not exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'projects_select'
                 and qual ~ 'is_team_member\(' and qual ~ '''testing''' and qual ~ 'in_showcase') then
    raise exception 'audit: projects_select lost an arm';
  end if;

  select count(*) into n from pg_policies
  where schemaname = 'public'
    and (qual ~ '(?<!SELECT )private\.(is_member|can_write|is_admin|is_fin_member|in_showcase)\('
         or with_check ~ '(?<!SELECT )private\.(is_member|can_write|is_admin|is_fin_member|in_showcase)\(');
  if n > 0 then raise exception 'audit: % policy(ies) still check access per row', n; end if;

  select count(*) into n from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public'
    and tablename in ('comms_meetings', 'comms_notes');
  if n <> 2 then raise exception 'audit: Comms is not published to realtime'; end if;
end $$;

commit;
