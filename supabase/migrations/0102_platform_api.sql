-- 0102_platform_api.sql: one API for the whole platform.
--
-- Until now an API key opened Finance only. A key can now also hold:
--   platform:read    read everything its owner can read
--   platform:write   create, change and delete what its owner can
--   secrets:read     stored passwords and credentials (never implied by the others)
--
-- HOW A CALL IS CHECKED. public.api_run() takes a key id, looks up its owner and
-- scopes itself, and then runs the statement AS THAT PERSON: role `authenticated`
-- with their id in the JWT claims, so every row policy, column grant and trigger
-- the app relies on applies to the API unchanged. The function is SECURITY
-- INVOKER on purpose: a definer function may not switch role. Only service_role
-- may call it, and only the server route holds that key.
--
-- Platform scopes work only while the owner is an admin. Finance scopes work only
-- while they are in fin_members. Agreed tables answer only to team_members.
-- All of that is re-checked on every call.
begin;

alter table public.fin_api_keys drop constraint fin_api_keys_scopes_check;
alter table public.fin_api_keys add constraint fin_api_keys_scopes_check
  check (scopes <@ array['finance:read','finance:write','platform:read','platform:write','secrets:read']::text[]);

-- Keys moved to Admin: an admin manages their own, in Finance or not.
drop policy fin_member_select on public.fin_api_keys;
create policy fin_api_keys_select on public.fin_api_keys for select to authenticated
  using (private.is_fin_member() or ((select private.is_admin()) and user_id = (select auth.uid())));
drop policy fin_member_insert on public.fin_api_keys;
create policy fin_api_keys_insert on public.fin_api_keys for insert to authenticated
  with check ((private.is_fin_member() or (select private.is_admin())) and user_id = (select auth.uid()));
drop policy fin_member_update on public.fin_api_keys;
create policy fin_api_keys_update on public.fin_api_keys for update to authenticated
  using ((private.is_fin_member() or (select private.is_admin())) and user_id = (select auth.uid()))
  with check ((private.is_fin_member() or (select private.is_admin())) and user_id = (select auth.uid()));
-- A key can be revoked, not given more power after the fact.
revoke update on public.fin_api_keys from authenticated;
grant update (revoked_at) on public.fin_api_keys to authenticated;

-- Every change made through the API: which key, whose, what.
create table public.api_writes (
  id bigint generated always as identity primary key,
  key_id uuid references public.fin_api_keys (id) on delete set null,
  user_id uuid,
  op text not null,
  target text not null,
  row_key jsonb,
  created_at timestamptz not null default now()
);
create index api_writes_created_idx on public.api_writes (created_at desc);
alter table public.api_writes enable row level security;
revoke all on public.api_writes from public, anon, authenticated;
grant select on public.api_writes to authenticated;
grant select, insert on public.api_writes to service_role;
create policy api_writes_select on public.api_writes for select to authenticated
  using ((select private.is_admin()));

-- What the API may touch. A table that isn't listed doesn't exist to it, so a new
-- table is closed until someone adds it here.
--   rw: read and write · ro: read only (its rules live in app code or functions)
create or replace function private.api_tables()
returns table (name text, mode text, scope text)
language sql
immutable
set search_path = ''
as $$
  select t, 'rw', 'platform' from unnest(array[
    'announcements','clients','comms_meetings','comms_notes','contact_interactions','contact_links','contacts',
    'debug_focus','debug_task_notes','debug_tasks','idea_comments','idea_votes','ideas',
    'marketing_campaigns','marketing_links','marketing_posts','pinboard_notes','project_links',
    'project_milestones','projects','reminders','sprint_goals','sprint_practices','sprint_proof_criteria',
    'sprint_question_replies','sprint_questions','sprint_resources','sprint_stages','sprints',
    'test_cases','test_results']) t
  union all
  select t, 'ro', 'platform' from unnest(array[
    'client_projects','contracts','debug_task_images','message_images','message_mentions','message_reads','messages',
    'notifications','profiles','project_intake','project_intake_answers','project_intake_rows','project_invoices',
    'project_payment_installments','project_payment_plans','section_memberships','sprint_goal_progress',
    'sprint_participants','sprint_proof_submissions','sprint_resource_progress','test_result_images',
    'team_decisions','team_item_events','team_items','team_meetings','team_members','team_poll_options',
    'team_poll_votes','team_polls','team_projects']) t
  union all
  select t, 'ro', 'secrets' from unnest(array[
    'project_secrets','project_test_accounts','project_test_account_categories','project_test_account_images']) t
  union all
  -- Finance is written through its own tools, which preview, convert and balance.
  select t, 'ro', 'finance' from unnest(array[
    'fin_accounts','fin_categories','fin_counterparties','fin_deals','fin_fx_rates','fin_invoice_payments',
    'fin_invoices','fin_milestones','fin_partner_ledger','fin_partners','fin_project_shares','fin_projects',
    'fin_recurring_rules','fin_review_flags','fin_settings','fin_tax_reserve_ledger','fin_transactions']) t
$$;

-- Actions with rules of their own (see 0100).
create or replace function private.api_functions()
returns setof text
language sql
immutable
set search_path = ''
as $$
  select unnest(array['team_give','team_reply','team_settle','team_edit_item','team_finish','team_remove','team_decide',
    'team_edit_decision','team_ask','team_vote','team_close_poll','team_set_project','team_set_project_status'])
$$;

create or replace function private.api_key_columns(p_table text)
returns text[]
language sql
stable
set search_path = ''
as $$
  select array_agg(a.attname::text order by a.attnum)
    from pg_catalog.pg_index i
    join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
   where i.indrelid = format('public.%I', p_table)::regclass and i.indisprimary
$$;

create or replace function private.api_has_column(p_table text, p_column text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_attribute
    where attrelid = format('public.%I', p_table)::regclass and attname = p_column and attnum > 0 and not attisdropped)
$$;

-- p_op: catalog | list | create | update | delete | call
create or replace function public.api_run(p_key uuid, p_op text, p_target text default null, p_args jsonb default '{}')
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid; v_scopes text[]; v_mode text; v_scope text;
  v_admin boolean; v_fin boolean;
  v_cols text := '*'; v_where text := 'true'; v_order text; v_sql text; v_out jsonb; v_pk text[];
  v_limit int; v_offset int; v_match jsonb; v_row jsonb; v_sig text;
  f jsonb; k text; c_ops constant jsonb := '{"eq":"=","neq":"<>","gt":">","gte":">=","lt":"<","lte":"<="}';
begin
  select a.user_id, a.scopes into v_user, v_scopes
    from public.fin_api_keys a where a.id = p_key and a.revoked_at is null;
  if not found then
    raise exception 'This key is unknown or revoked.' using errcode = 'insufficient_privilege';
  end if;
  select p.is_admin into v_admin from public.profiles p where p.id = v_user and p.kind = 'member';
  v_fin := exists (select 1 from public.fin_members m where m.user_id = v_user);
  if not coalesce(v_admin, false) then
    v_scopes := array(select s from unnest(v_scopes) s where s like 'finance:%');
  end if;
  if not v_fin or v_admin is null then
    v_scopes := array(select s from unnest(v_scopes) s where s not like 'finance:%');
  end if;

  if p_op = 'catalog' then
    select jsonb_build_object(
      'tables', coalesce((select jsonb_agg(jsonb_build_object(
          'name', t.name,
          'access', case when t.mode = 'rw' and 'platform:write' = any (v_scopes) then 'read and write' else 'read' end,
          'key', to_jsonb(private.api_key_columns(t.name)),
          'columns', (select jsonb_object_agg(a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod)
                                || case when a.attnotnull and not a.atthasdef and a.attidentity = '' then ', required' else '' end)
                        from pg_catalog.pg_attribute a
                       where a.attrelid = format('public.%I', t.name)::regclass and a.attnum > 0 and not a.attisdropped)
        ) order by t.name)
        from private.api_tables() t
        where t.scope || ':read' = any (v_scopes)
          and (p_target is null or t.name = p_target)), '[]'::jsonb),
      'actions', case when 'platform:write' = any (v_scopes) and p_target is null then coalesce((
        select jsonb_agg(jsonb_build_object('name', p.proname, 'arguments', pg_catalog.pg_get_function_arguments(p.oid)) order by p.proname)
          from pg_catalog.pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname in (select private.api_functions())), '[]'::jsonb)
        else '[]'::jsonb end)
    into v_out;
    return v_out;
  end if;

  if p_op = 'call' then
    if p_target is null or p_target not in (select private.api_functions()) then
      raise exception 'There is no action called %.', coalesce(p_target, '(none)') using errcode = 'undefined_function';
    end if;
    if not 'platform:write' = any (v_scopes) then
      raise exception 'This key may not make changes.' using errcode = 'insufficient_privilege';
    end if;
    select string_agg(format('%I => %s', e.key,
             case when jsonb_typeof(e.value) = 'array'
                  then format('array(select jsonb_array_elements_text(%L::jsonb))', e.value)
                  else format('%L', e.value #>> '{}') end), ', ')
      into v_sig from jsonb_each(p_args) e;
    v_sql := format('select to_jsonb(r) from public.%I(%s) r', p_target, coalesce(v_sig, ''));
  else
    select t.mode, t.scope into v_mode, v_scope from private.api_tables() t where t.name = p_target;
    -- The same answer for "no such table" and "not with this key".
    if v_mode is null or not (v_scope || ':read') = any (v_scopes) then
      raise exception 'There is no table called %, or this key may not read it.', coalesce(p_target, '(none)')
        using errcode = 'undefined_table';
    end if;
    if p_op <> 'list' and (v_mode <> 'rw' or not 'platform:write' = any (v_scopes)) then
      raise exception 'This key may not change %.', p_target using errcode = 'insufficient_privilege';
    end if;
    v_pk := private.api_key_columns(p_target);
  end if;

  if p_op = 'list' then
    if jsonb_typeof(p_args -> 'columns') = 'array' and jsonb_array_length(p_args -> 'columns') > 0 then
      select string_agg(format('%I', c), ', ') into v_cols from jsonb_array_elements_text(p_args -> 'columns') c;
    end if;
    for f in select * from jsonb_array_elements(coalesce(p_args -> 'filters', '[]')) loop
      if not private.api_has_column(p_target, f ->> 'column') then
        raise exception '% has no column called %.', p_target, coalesce(f ->> 'column', '(none)') using errcode = 'undefined_column';
      end if;
      v_where := v_where || ' and ' || case
        when c_ops ? (f ->> 'op') then format('%I %s %L', f ->> 'column', c_ops ->> (f ->> 'op'), f ->> 'value')
        when f ->> 'op' = 'contains' then
          format('position(lower(%L) in lower(%I::text)) > 0', f ->> 'value', f ->> 'column')
        when f ->> 'op' = 'is_null' then
          format('(%I is null) = %L::boolean', f ->> 'column', coalesce(f ->> 'value', 'true'))
        when f ->> 'op' = 'in' and jsonb_typeof(f -> 'value') = 'array' and jsonb_array_length(f -> 'value') > 0 then
          format('%I in (%s)', f ->> 'column', (select string_agg(format('%L', v), ', ') from jsonb_array_elements_text(f -> 'value') v))
        else null end;
      if v_where is null then
        raise exception 'Unknown filter. Use eq, neq, gt, gte, lt, lte, contains, in or is_null.' using errcode = 'invalid_parameter_value';
      end if;
    end loop;
    -- Made-up rows of the client demo are not company data.
    if private.api_has_column(p_target, 'is_demo') then v_where := v_where || ' and not is_demo'; end if;
    k := p_args ->> 'order';
    if k is not null and not private.api_has_column(p_target, k) then
      raise exception '% has no column called %.', p_target, k using errcode = 'undefined_column';
    end if;
    -- Always end on the key, or two pages could repeat or skip a row.
    v_order := concat_ws(', ', case when k is not null then format('%I %s nulls last', k,
                 case when coalesce((p_args ->> 'descending')::boolean, false) then 'desc' else 'asc' end) end,
                 (select string_agg(format('%I', c), ', ') from unnest(v_pk) c));
    v_limit := least(greatest(coalesce((p_args ->> 'limit')::int, 50), 1), 200);
    v_offset := greatest(coalesce((p_args ->> 'offset')::int, 0), 0);
    v_sql := format(
      'select jsonb_build_object(''rows'', coalesce((select jsonb_agg(to_jsonb(q)) from (select %s from public.%I where %s order by %s limit %s offset %s) q), ''[]''::jsonb),'
      ' ''total'', (select count(*) from public.%I where %s), ''limit'', %s, ''offset'', %s)',
      v_cols, p_target, v_where, v_order, v_limit, v_offset, p_target, v_where, v_limit, v_offset);
  elsif p_op in ('create', 'update', 'delete') then
    if p_op <> 'create' then
      -- One row, named by its whole key: no way to change a table by accident.
      v_match := p_args -> 'key';
      if jsonb_typeof(v_match) is distinct from 'object'
         or not (select bool_and(v_match ? c and v_match ->> c is not null) from unnest(v_pk) c)
         or (select count(*) from jsonb_object_keys(v_match)) <> cardinality(v_pk) then
        raise exception 'Name one row by its key: %.', array_to_string(v_pk, ', ') using errcode = 'invalid_parameter_value';
      end if;
      select string_agg(format('%I = %L', e.key, e.value), ' and ') into v_where from jsonb_each_text(v_match) e;
    end if;
    if p_op <> 'delete' then
      if jsonb_typeof(p_args -> 'values') is distinct from 'object' or p_args -> 'values' = '{}'::jsonb then
        raise exception 'Send the values to save.' using errcode = 'invalid_parameter_value';
      end if;
      for k in select jsonb_object_keys(p_args -> 'values') loop
        if not private.api_has_column(p_target, k) then
          raise exception '% has no column called %.', p_target, k using errcode = 'undefined_column';
        end if;
        if k in ('is_demo') then
          raise exception 'is_demo is set by the demo, not by the API.' using errcode = 'invalid_parameter_value';
        end if;
      end loop;
      select string_agg(format('%I', c), ', ') into v_cols from jsonb_object_keys(p_args -> 'values') c;
    end if;
    v_sql := case p_op
      when 'create' then format(
        'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, %3$L::jsonb) returning to_jsonb(%1$I.*)',
        p_target, v_cols, p_args -> 'values')
      when 'update' then format(
        'update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, %3$L::jsonb)) where %4$s returning to_jsonb(%1$I.*)',
        p_target, v_cols, p_args -> 'values', v_where)
      else format('delete from public.%1$I where %2$s returning to_jsonb(%1$I.*)', p_target, v_where) end;
  elsif p_op <> 'call' then
    raise exception 'Unknown operation.' using errcode = 'invalid_parameter_value';
  end if;

  -- From here to the switch back, the statement runs as the key's owner.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  execute v_sql into v_out;
  perform set_config('role', 'service_role', true);

  if p_op in ('create', 'update', 'delete', 'call') then
    if v_out is null and p_op in ('create', 'update', 'delete') then
      raise exception 'Nothing changed: no such row, or its owner may not change it.' using errcode = 'no_data_found';
    end if;
    if p_op <> 'call' then
      select jsonb_object_agg(c, v_out -> c) into v_row from unnest(v_pk) c;
    end if;
    insert into public.api_writes (key_id, user_id, op, target, row_key) values (p_key, v_user, p_op, p_target, v_row);
  end if;
  return v_out;
end;
$$;

revoke all on function public.api_run(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.api_run(uuid, text, text, jsonb) to service_role;
revoke all on function private.api_tables(), private.api_functions(), private.api_key_columns(text), private.api_has_column(text, text)
  from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.api_tables(), private.api_functions(), private.api_key_columns(text), private.api_has_column(text, text)
  to service_role;

do $$
declare n int; bad text;
begin
  select string_agg(t.name, ', ') into bad from private.api_tables() t
   where to_regclass('public.' || t.name) is null;
  if bad is not null then raise exception '0102: listed but missing: %', bad; end if;
  select string_agg(t.name, ', ') into bad from private.api_tables() t
    join pg_class c on c.oid = format('public.%I', t.name)::regclass where not c.relrowsecurity;
  if bad is not null then raise exception '0102: listed without row security: %', bad; end if;
  if exists (select 1 from private.api_tables() where name in ('fin_api_keys', 'push_tokens', 'fin_audit_log', 'api_writes')) then
    raise exception '0102: a private table is listed';
  end if;
  select count(*) into n from pg_proc p where p.oid = 'public.api_run(uuid,text,text,jsonb)'::regprocedure
    and (p.prosecdef or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'));
  if n > 0 then raise exception '0102: api_run is open or a definer'; end if;
end $$;

commit;
notify pgrst, 'reload schema';
