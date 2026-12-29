-- Failure alerts and the weekly digest.
--
-- system_checks holds one row per thing that runs without anyone watching: did
-- it work the last time, and when. report_check() decides, in one step, whether
-- a result is news, so ten failed emails make one alert, not ten.
-- weekly_digests makes sure a week's digest goes out once.
begin;

create table public.system_checks (
  name text primary key check (char_length(name) between 1 and 40),
  -- null = nothing has reported yet.
  ok boolean,
  detail text check (detail is null or char_length(detail) <= 300),
  -- Where to look, on github.com. Never a place inside KaguOS.
  url text check (url is null or url like 'https://github.com/%'),
  checked_at timestamptz not null default now(),
  last_ok_at timestamptz,
  alerted_at timestamptz
);
alter table public.system_checks enable row level security;
revoke all on public.system_checks from public, anon, authenticated;
grant select on public.system_checks to authenticated;
grant all on public.system_checks to service_role;
create policy system_checks_select on public.system_checks for select to authenticated
  using ((select private.is_admin()));

-- Listed from day one, so one that never reports at all is noticed too.
insert into public.system_checks (name) values ('backup'), ('deploy'), ('email'), ('finance'), ('daily'), ('digest');

-- Returns 'failed' (tell people), 'recovered' (tell people) or null (nothing new).
-- Something still broken is said again after a week.
create or replace function public.report_check(p_name text, p_ok boolean, p_detail text default null, p_url text default null)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare c public.system_checks%rowtype; v_news text;
begin
  insert into public.system_checks (name) values (p_name) on conflict (name) do nothing;
  select * into c from public.system_checks where name = p_name for update;
  if p_ok and c.ok is false then
    v_news := 'recovered';
  elsif not p_ok and (c.ok is distinct from false or c.alerted_at is null or c.alerted_at < now() - interval '7 days') then
    v_news := 'failed';
  end if;
  update public.system_checks
     set ok = p_ok,
         detail = case when p_ok then null else left(p_detail, 300) end,
         url = p_url,
         checked_at = now(),
         last_ok_at = case when p_ok then now() else c.last_ok_at end,
         alerted_at = case when v_news = 'failed' then now() when p_ok then null else c.alerted_at end
   where name = p_name;
  return v_news;
end;
$$;
revoke all on function public.report_check(text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.report_check(text, boolean, text, text) to service_role;

create table public.weekly_digests (
  week_start date primary key,
  created_at timestamptz not null default now()
);
alter table public.weekly_digests enable row level security;
revoke all on public.weekly_digests from public, anon, authenticated;
grant all on public.weekly_digests to service_role;

-- Two new kinds, added to whatever the list holds now: a fixed list here would
-- drop a kind that another migration added in the meantime.
do $$
declare v_kinds text[];
begin
  select array_agg(distinct m[1]) into v_kinds
    from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
   where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_kind_check';
  if coalesce(cardinality(v_kinds), 0) < 20 then
    raise exception 'Could not read the notification kinds (found %)', coalesce(cardinality(v_kinds), 0);
  end if;
  v_kinds := v_kinds || array['weekly_digest', 'system_alert'];
  alter table public.notifications drop constraint notifications_kind_check;
  execute 'alter table public.notifications add constraint notifications_kind_check check (kind in ('
    || (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) k) || '))';
end $$;

commit;
notify pgrst, 'reload schema';
