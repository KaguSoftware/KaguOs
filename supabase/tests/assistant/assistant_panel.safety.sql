-- Safety tests for 20261206084520_assistant_panel.sql.
-- Run with: npm run test:assistant-db   (scripts/test-assistant-db.sh)
--
-- Each test runs in its own transaction and rolls back, so pg_net never sends
-- anything: queued requests are only visible inside the transaction.
-- A failing test raises an exception naming what broke.

\set ON_ERROR_STOP 1
\set owner   '''3083a007-dfd5-40f0-b260-6f3d1f93eb01'''
\set parsa   '''08282e94-5b20-4d81-8561-8679ea08427f'''
\set member  '''11111111-1111-1111-1111-111111111111'''
\set client  '''22222222-2222-2222-2222-222222222222'''

-- Every token any queued request is addressed to.
create or replace function pg_temp.queued_tokens() returns text[] language sql as $$
  select coalesce(array_agg(m ->> 'to' order by m ->> 'to'), '{}')
  from net.http_request_queue q, jsonb_array_elements(convert_from(q.body, 'utf8')::jsonb) m
$$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

create or replace function pg_temp.act_as(uid text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  -- Older auth.uid() reads this one instead.
  perform set_config('request.jwt.claim.sub', uid, true);
end $$;

-- 1. A coworker's urgent alert goes to the owner's devices and no one else's.
begin;
select pg_temp.act_as(:member);
select public.assistant_send_urgent('Server is down', '/debug');
reset role;
select pg_temp.check(
  pg_temp.queued_tokens() = array['ExponentPushToken[OWNER-IPAD]', 'ExponentPushToken[OWNER-PHONE]'],
  'urgent alerts: a coworker alert is sent only to the owner''s tokens');
select pg_temp.check(
  (select bool_and(url = 'https://exp.host/--/api/v2/push/send') from net.http_request_queue),
  'urgent alerts: pushes only go to the Expo push API');
select pg_temp.check(
  (select title = 'Urgent from Sam' and body = 'Server is down' and devices = 2 from assistant.urgent_alerts),
  'urgent alerts: the alert names the sender and records the device count');
rollback;

-- 2. Clients and anonymous callers can't send urgent alerts.
begin;
select pg_temp.act_as(:client);
do $$ begin
  perform public.assistant_send_urgent('hi');
  raise exception 'FAILED: urgent alerts: a client account was allowed to send one';
exception when insufficient_privilege then raise notice 'ok: urgent alerts: a client account is refused';
end $$;
rollback;

begin;
set local role anon;
do $$ begin
  perform public.assistant_send_urgent('hi');
  raise exception 'FAILED: urgent alerts: an anonymous caller was allowed to send one';
exception when insufficient_privilege then raise notice 'ok: urgent alerts: an anonymous caller is refused';
end $$;
rollback;

-- 3. At most 5 alerts per sender in 10 minutes.
begin;
select pg_temp.act_as(:member);
select public.assistant_send_urgent('one'), public.assistant_send_urgent('two'), public.assistant_send_urgent('three'),
       public.assistant_send_urgent('four'), public.assistant_send_urgent('five');
do $$ begin
  perform public.assistant_send_urgent('six');
  raise exception 'FAILED: urgent alerts: the sixth alert in 10 minutes was allowed';
exception when check_violation then raise notice 'ok: urgent alerts: the sixth alert in 10 minutes is refused';
end $$;
rollback;

-- 4. A link in an alert can only point inside Kagu OS.
begin;
select pg_temp.act_as(:member);
select public.assistant_send_urgent('look', 'https://evil.example/phish');
reset role;
select pg_temp.check(
  (select url = '/' from assistant.urgent_alerts)
  and (select bool_and(convert_from(body, 'utf8')::jsonb -> 0 -> 'data' ->> 'url' = '/') from net.http_request_queue),
  'urgent alerts: an outside link is replaced with the home page');
rollback;

-- 5. A change to something the owner marked urgent pushes to the owner only.
begin;
select pg_temp.act_as(:owner);
select public.assistant_mark_urgent('debug_task', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.act_as(:parsa);
update public.debug_tasks set state = 'done' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select pg_temp.check(
  pg_temp.queued_tokens() = array['ExponentPushToken[OWNER-IPAD]', 'ExponentPushToken[OWNER-PHONE]'],
  'urgent marks: a coworker''s change pushes only to the owner''s tokens');
select pg_temp.check(
  (select source = 'mark' and title = 'Booking time bug' and body = 'Parsa changed state: open → done' and url = '/debug'
   from assistant.urgent_alerts),
  'urgent marks: the push names the item, who changed it and what changed');
rollback;

-- 6. The owner's own changes, unmarked items and unwatched columns don't push.
begin;
select pg_temp.act_as(:owner);
select public.assistant_mark_urgent('debug_task', 'aaaaaaaa-0000-0000-0000-000000000001');
update public.debug_tasks set state = 'in_progress' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.act_as(:parsa);
update public.debug_tasks set state = 'done' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update public.debug_tasks set title = 'Renamed' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select count(*) = 0 from net.http_request_queue),
  'urgent marks: own changes, unmarked items and unwatched columns send nothing');
rollback;

-- 7. Only the owner can mark things or see marks; nobody writes alerts directly.
begin;
select pg_temp.act_as(:parsa);
do $$ begin
  perform public.assistant_mark_urgent('debug_task', 'aaaaaaaa-0000-0000-0000-000000000001');
  raise exception 'FAILED: urgent marks: a non-owner admin was allowed to mark something';
exception when insufficient_privilege then raise notice 'ok: urgent marks: a non-owner admin can''t mark anything';
end $$;
do $$ begin
  insert into assistant.urgent_alerts (source, url) values ('coworker', '/');
  raise exception 'FAILED: urgent alerts: a direct insert was allowed';
exception when insufficient_privilege then raise notice 'ok: urgent alerts: direct inserts are refused';
end $$;
do $$ begin
  perform * from assistant.owner;
  raise exception 'FAILED: owner: a non-owner could read assistant.owner';
exception when insufficient_privilege then raise notice 'ok: owner: the owner table is unreadable';
end $$;
do $$ begin
  perform assistant.deliver(gen_random_uuid(), 't', 'b', '/');
  raise exception 'FAILED: delivery: deliver() was callable directly';
exception when insufficient_privilege then raise notice 'ok: delivery: deliver() is not callable directly';
end $$;
rollback;

begin;
select pg_temp.act_as(:owner);
select public.assistant_mark_urgent('debug_task', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.act_as(:parsa);
select pg_temp.check((select count(*) = 0 from assistant.urgent_marks), 'urgent marks: a non-owner sees no marks');
rollback;

-- 8. Coworkers see only the alerts they sent; the owner sees all.
begin;
select pg_temp.act_as(:member);
select public.assistant_send_urgent('from Sam');
select pg_temp.act_as(:parsa);
select public.assistant_send_urgent('from Parsa');
select pg_temp.check((select count(*) = 1 and bool_and(body = 'from Parsa') from assistant.urgent_alerts),
  'urgent alerts: a coworker sees only their own alerts');
select pg_temp.act_as(:owner);
select pg_temp.check((select count(*) = 2 from assistant.urgent_alerts), 'urgent alerts: the owner sees every alert');
rollback;

-- 9. The owner's own processes can push to the owner; the text is not stored.
begin;
select pg_temp.act_as(:owner);
select public.assistant_push_to_owner('New WhatsApp from Someone', null, '/assistant');
reset role;
select pg_temp.check(
  pg_temp.queued_tokens() = array['ExponentPushToken[OWNER-IPAD]', 'ExponentPushToken[OWNER-PHONE]'],
  'push to owner: goes only to the owner''s tokens');
select pg_temp.check((select title is null and body is null and source = 'self' from assistant.urgent_alerts),
  'push to owner: the alert text is not stored in Supabase');
rollback;

begin;
select pg_temp.act_as(:parsa);
do $$ begin
  perform public.assistant_push_to_owner('spoof');
  raise exception 'FAILED: push to owner: a non-owner was allowed to use it';
exception when insufficient_privilege then raise notice 'ok: push to owner: a non-owner is refused';
end $$;
rollback;

-- 10. With no devices registered, nothing is queued and nothing fails.
begin;
delete from public.push_tokens where user_id = :owner;
select pg_temp.act_as(:member);
select public.assistant_send_urgent('anyone there?');
reset role;
select pg_temp.check((select count(*) = 0 from net.http_request_queue) and (select devices = 0 from assistant.urgent_alerts),
  'urgent alerts: an owner with no devices gets the alert recorded and nothing sent');
rollback;

-- 11. The read functions follow RLS: a coworker can't see or remove marks.
begin;
select pg_temp.act_as(:owner);
select public.assistant_mark_urgent('debug_task', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.act_as(:parsa);
select public.assistant_unmark_urgent((select id from public.assistant_urgent_marks() limit 1));
select pg_temp.check((select count(*) = 0 from public.assistant_urgent_marks()), 'read functions: a coworker sees no marks');
select pg_temp.act_as(:owner);
select pg_temp.check((select count(*) = 1 from public.assistant_urgent_marks()), 'read functions: a coworker can''t remove the owner''s marks');
select public.assistant_unmark_urgent((select id from public.assistant_urgent_marks() limit 1));
select pg_temp.check((select count(*) = 0 from public.assistant_urgent_marks()), 'read functions: the owner can unmark');
rollback;

\echo 'assistant panel safety: all passed'
