-- Safety tests for 0102_platform_api.sql. One transaction, rolled back.
-- See scripts/test-api-db.sh.
begin;
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $$ select ('eeeeeeee-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- 1: an admin. 2: a member who was handed a key anyway. 3: an admin in Finance.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(n), 'authenticated', 'authenticated', 'api' || n || '@test.local', '{}'::jsonb
from generate_series(1, 3) n;
update public.profiles set kind = 'member' where id in (select pg_temp.uid(n) from generate_series(1, 3) n);
update public.profiles set is_admin = true where id in (pg_temp.uid(1), pg_temp.uid(3));
insert into public.fin_members (user_id) values (pg_temp.uid(3));
-- Keys: 11 read, 12 read+write, 13 everything on a non-admin, 14 secrets, 15 finance without membership, 16 revoked, 17 finance member.
insert into public.fin_api_keys (id, user_id, name, key_prefix, key_hash, scopes, revoked_at) values
  (pg_temp.uid(11), pg_temp.uid(1), 'r', 'x', 'h11', '{platform:read}', null),
  (pg_temp.uid(12), pg_temp.uid(1), 'w', 'x', 'h12', '{platform:read,platform:write}', null),
  (pg_temp.uid(13), pg_temp.uid(2), 'm', 'x', 'h13', '{platform:read,platform:write,secrets:read,finance:read}', null),
  (pg_temp.uid(14), pg_temp.uid(1), 's', 'x', 'h14', '{platform:read,secrets:read}', null),
  (pg_temp.uid(15), pg_temp.uid(1), 'f', 'x', 'h15', '{finance:read}', null),
  (pg_temp.uid(16), pg_temp.uid(1), 'z', 'x', 'h16', '{platform:read}', now()),
  (pg_temp.uid(17), pg_temp.uid(3), 'g', 'x', 'h17', '{finance:read}', null);
insert into public.reminders (scope, owner_id, text, created_by) values ('personal', pg_temp.uid(3), 'private to three', pg_temp.uid(3));

create function pg_temp.refused(what text, k int, op text, target text, args text, like_ text) returns void language plpgsql as $$
begin
  begin
    perform public.api_run(pg_temp.uid(k), op, target, args::jsonb);
  exception when others then
    if sqlerrm not like like_ then raise exception 'FAILED: % (wrong refusal: %)', what, sqlerrm; end if;
    raise notice 'ok: %', what; return;
  end;
  raise exception 'FAILED: % (it was allowed)', what;
end $$;
create function pg_temp.is(what text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAILED: % (got %, want %)', what, got, want; end if;
  raise notice 'ok: %', what;
end $$;

set local role service_role;
select pg_temp.refused('a revoked key is dead', 16, 'list', 'projects', '{}', '%revoked%');
select pg_temp.refused('an unknown key is dead', 99, 'list', 'projects', '{}', '%revoked%');
select pg_temp.refused('platform scopes die with admin rights', 13, 'list', 'projects', '{}', '%may not read%');
select pg_temp.refused('secrets scope dies with admin rights', 13, 'list', 'project_secrets', '{}', '%may not read%');
select pg_temp.refused('finance scope needs Finance membership', 15, 'list', 'fin_transactions', '{}', '%may not read%');
select pg_temp.refused('passwords need their own scope', 12, 'list', 'project_secrets', '{}', '%may not read%');
select pg_temp.refused('money needs a finance scope', 12, 'list', 'fin_transactions', '{}', '%may not read%');
select pg_temp.refused('keys are not in the API', 12, 'list', 'fin_api_keys', '{}', '%no table%');
select pg_temp.refused('device tokens are not in the API', 12, 'list', 'push_tokens', '{}', '%no table%');
select pg_temp.refused('a read key cannot write', 11, 'create', 'projects', '{"values":{"name":"x"}}', '%may not change%');
select pg_temp.refused('finance is not written here', 17, 'create', 'fin_accounts', '{"values":{"name":"x"}}', '%may not change%');
select pg_temp.refused('nobody becomes admin through it', 12, 'update', 'profiles', '{"key":{"id":"eeeeeeee-0000-4000-8000-000000000002"},"values":{"is_admin":true}}', '%may not change%');
select pg_temp.refused('a delete names one whole row', 12, 'delete', 'projects', '{"key":{}}', '%by its key%');
select pg_temp.refused('a delete cannot match by another column', 12, 'delete', 'projects', '{"key":{"status":"active"}}', '%by its key%');
select pg_temp.refused('column names are checked', 11, 'list', 'projects', '{"order":"name; drop table x"}', '%no column%');
select pg_temp.refused('filter columns are checked', 11, 'list', 'projects', '{"filters":[{"column":"1=1 or name","op":"eq","value":"x"}]}', '%no column%');
select pg_temp.refused('only listed actions run', 12, 'call', 'pg_sleep', '{}', '%no action%');
select pg_temp.refused('Agreed stays with its team', 12, 'call', 'team_mark_seen', '{}', '%no action%');
select pg_temp.refused('an admin outside the team cannot use Agreed', 12, 'call', 'team_decide', '{"p_body":"x"}', '%limited to its members%');
select pg_temp.is('it reads as its owner, not as the server',
  (public.api_run(pg_temp.uid(12), 'list', 'reminders', '{"filters":[{"column":"text","op":"eq","value":"private to three"}]}') ->> 'total'), '0');
select pg_temp.is('quotes in a value are only a value',
  (public.api_run(pg_temp.uid(11), 'list', 'projects', '{"filters":[{"column":"name","op":"eq","value":"x'' or ''1''=''1"}]}') ->> 'total'), '0');
select pg_temp.is('the finance key reads finance',
  (public.api_run(pg_temp.uid(17), 'list', 'fin_accounts', '{}') ? 'rows')::text, 'true');
create temp table t as select public.api_run(pg_temp.uid(12), 'create', 'projects', jsonb_build_object('values', jsonb_build_object('name', 'Api project', 'status', 'active', 'created_by', pg_temp.uid(1)))) r;
select pg_temp.is('a write key creates', (select r ->> 'name' from t), 'Api project');
select pg_temp.is('and changes', (public.api_run(pg_temp.uid(12), 'update', 'projects',
  jsonb_build_object('key', jsonb_build_object('id', (select r ->> 'id' from t)), 'values', '{"status":"paused"}'::jsonb)) ->> 'status'), 'paused');
select pg_temp.is('reads back with a filter and chosen columns', (public.api_run(pg_temp.uid(11), 'list', 'projects',
  '{"columns":["name","status"],"filters":[{"column":"name","op":"contains","value":"API PROJ"}],"order":"created_at","descending":true}') -> 'rows')::text, '[{"name": "Api project", "status": "paused"}]');
select pg_temp.is('and deletes', (public.api_run(pg_temp.uid(12), 'delete', 'projects',
  jsonb_build_object('key', jsonb_build_object('id', (select r ->> 'id' from t)))) ->> 'name'), 'Api project');
select pg_temp.refused('a missing row is said to be missing', 12, 'delete', 'projects', '{"key":{"id":"eeeeeeee-0000-4000-8000-000000000077"}}', '%Nothing changed%');
select pg_temp.is('every change is on record', (select string_agg(op, ',' order by id) from public.api_writes where user_id = pg_temp.uid(1)), 'create,update,delete');
select pg_temp.is('the catalog hides what the key cannot open',
  (select count(*)::text from jsonb_array_elements(public.api_run(pg_temp.uid(11), 'catalog') -> 'tables') x where x ->> 'name' like 'fin\_%' or x ->> 'name' like '%secret%'), '0');
-- Meetings and test results. 3 is now in Agreed; 1 stays outside it.
reset role;
insert into public.team_members (user_id) values (pg_temp.uid(3));
insert into public.fin_api_keys (id, user_id, name, key_prefix, key_hash, scopes) values
  (pg_temp.uid(18), pg_temp.uid(3), 't', 'x', 'h18', '{platform:read,platform:write}');
set local role service_role;
create temp table m as select public.api_run(pg_temp.uid(18), 'create', 'team_meetings',
  jsonb_build_object('values', jsonb_build_object('title', 'Api call', 'held_on', '2027-01-01', 'created_by', pg_temp.uid(3)))) r;
select pg_temp.is('a team member opens a meeting', (select r ->> 'title' from m), 'Api call');
select pg_temp.is('and writes its notes', (public.api_run(pg_temp.uid(18), 'update', 'team_meetings',
  jsonb_build_object('key', jsonb_build_object('id', (select r ->> 'id' from m)), 'values', '{"notes":"what was said"}'::jsonb)) ->> 'notes'), 'what was said');
select pg_temp.refused('an admin outside the team cannot open one', 12, 'create', 'team_meetings',
  '{"values":{"title":"x","held_on":"2027-01-01","created_by":"eeeeeeee-0000-4000-8000-000000000001"}}', '%row-level security%');
create temp table c as select public.api_run(pg_temp.uid(12), 'create', 'test_cases',
  jsonb_build_object('values', jsonb_build_object('title', 'Api check', 'area', 'Api', 'project_id',
    public.api_run(pg_temp.uid(12), 'create', 'projects', jsonb_build_object('values', jsonb_build_object('name', 'Tested', 'created_by', pg_temp.uid(1)))) ->> 'id',
    'created_by', pg_temp.uid(1)))) r;
select public.api_run(pg_temp.uid(12), 'call', 'record_test_result',
  jsonb_build_object('p_case_id', (select r ->> 'id' from c), 'p_status', 'pass', 'p_environment', 'local'));
select pg_temp.is('a test result is recorded as its owner',
  (public.api_run(pg_temp.uid(12), 'list', 'test_results', jsonb_build_object('filters', jsonb_build_array(
    jsonb_build_object('column', 'case_id', 'op', 'eq', 'value', (select r ->> 'id' from c))))) -> 'rows' -> 0 ->> 'tester_id'), pg_temp.uid(1)::text);
select pg_temp.refused('a read key records nothing', 11, 'call', 'record_test_result', '{}', '%may not make changes%');
reset role;
select 'platform api safety tests passed';
rollback;
