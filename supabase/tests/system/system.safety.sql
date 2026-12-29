-- Safety tests for 20261229100000_system_checks.sql. One transaction, rolled back.
begin;
create function pg_temp.is(what text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAILED: % (got %, want %)', what, got, want; end if;
  raise notice 'ok: %', what;
end $$;
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', ('dddddddd-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated', 'sys' || n || '@test.local', '{}'::jsonb
from generate_series(1, 2) n;
update public.profiles set kind = 'member', is_admin = (id::text like '%1') where id::text like 'dddddddd%';

set local role service_role;
select pg_temp.is('a first success is not news', public.report_check('email', true), null);
select pg_temp.is('a failure is news', public.report_check('email', false, 'no'), 'failed');
select pg_temp.is('the same failure again is not', public.report_check('email', false, 'no'), null);
update public.system_checks set alerted_at = now() - interval '8 days' where name = 'email';
select pg_temp.is('still broken a week later is said again', public.report_check('email', false, 'no'), 'failed');
select pg_temp.is('working again is news', public.report_check('email', true), 'recovered');
select pg_temp.is('and only once', public.report_check('email', true), null);
select pg_temp.is('the reason is cleared', (select detail from public.system_checks where name = 'email'), null);
select pg_temp.is('something that fails the first time it reports is news', public.report_check('backup', false, repeat('x', 900)), 'failed');
insert into public.notifications (recipient_id, kind, title) values
  ('dddddddd-0000-4000-8000-000000000001', 'system_alert', 'x'), ('dddddddd-0000-4000-8000-000000000001', 'weekly_digest', 'x'),
  ('dddddddd-0000-4000-8000-000000000001', 'team_vote', 'x'), ('dddddddd-0000-4000-8000-000000000001', 'debug_task_new', 'x');
insert into public.weekly_digests values ('2026-12-28');
do $$ begin
  insert into public.weekly_digests values ('2026-12-28');
  raise exception 'FAILED: a week was claimed twice';
exception when unique_violation then raise notice 'ok: a week is claimed once'; end $$;
do $$ begin
  insert into public.notifications (recipient_id, kind, title) values ('dddddddd-0000-4000-8000-000000000001', 'made_up', 'x');
  raise exception 'FAILED: an unknown notification kind was accepted';
exception when check_violation then raise notice 'ok: unknown notification kinds are still refused'; end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000001","role":"authenticated"}', true) \g /dev/null
select pg_temp.is('an admin sees the checks', (select (count(*) >= 6)::text from public.system_checks), 'true');
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000002","role":"authenticated"}', true) \g /dev/null
select pg_temp.is('a member does not', (select count(*)::text from public.system_checks), '0');
do $$ begin
  perform public.report_check('email', true);
  raise exception 'FAILED: a signed-in person could report a check';
exception when insufficient_privilege then raise notice 'ok: only the server can report a check'; end $$;
do $$ begin
  perform 1 from public.weekly_digests;
  raise exception 'FAILED: a signed-in person could read weekly_digests';
exception when insufficient_privilege then raise notice 'ok: weekly_digests is closed'; end $$;
rollback;
\echo passed
