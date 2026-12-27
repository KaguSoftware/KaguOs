-- Safety tests for 0100_agreed.sql. Runs in one transaction and rolls back.
-- Expects a database with every migration applied and nobody real in it; it
-- makes its own accounts. See scripts/test-agreed-db.sh.
begin;

create function pg_temp.uid(n int) returns uuid language sql immutable as
  $$ select ('dddddddd-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- 1 to 3: in the team. 4: an admin who isn't. 5: a client. 6: a member demoing.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(n), 'authenticated', 'authenticated',
       'agreed' || n || '@test.local', '{}'::jsonb
from generate_series(1, 6) n;
update public.profiles set kind = 'member' where id in (select pg_temp.uid(n) from unnest(array[1, 2, 3, 4, 6]) n);
update public.profiles set is_admin = true where id = pg_temp.uid(4);
update public.profiles set kind = 'client' where id = pg_temp.uid(5);
insert into public.team_members (user_id, position)
select pg_temp.uid(n), 100 + n from unnest(array[1, 2, 3, 5, 6]) n;
update public.profiles set showcase_mode = true where id = pg_temp.uid(6);
insert into public.projects (id, name, status) values (pg_temp.uid(50), 'Test project', 'active');

create function pg_temp.be(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;

-- The statement must fail, and for the stated reason.
create function pg_temp.refused(what text, stmt text, like_ text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm not like like_ then
      raise exception 'FAILED: % (wrong refusal: %)', what, sqlerrm;
    end if;
    raise notice 'ok: %', what;
    return;
  end;
  raise exception 'FAILED: % (it was allowed)', what;
end $$;
create function pg_temp.is(what text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAILED: % (got %, want %)', what, got, want; end if;
  raise notice 'ok: %', what;
end $$;
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;

-- ---- A meeting with one of everything ----
select pg_temp.be(1);
with m as (insert into public.team_meetings (title, held_on, created_by)
           values ('Call', current_date, pg_temp.uid(1)) returning id)
insert into ids select 'meeting', id from m;
insert into ids select 'todo', public.team_give('Ship', pg_temp.uid(2), current_date + 7, null, (select id from ids where k = 'meeting'));
insert into ids select 'decision', public.team_decide('One list', 'simpler', (select id from ids where k = 'meeting'));
insert into ids select 'poll', public.team_ask('Lunch?', array['Yes', 'No', ' Yes '], (select id from ids where k = 'meeting'));
select pg_temp.is('duplicate options are merged',
  (select count(*)::text from public.team_poll_options where poll_id = (select id from ids where k = 'poll')), '2');

-- ---- Nobody else gets in ----
do $$
declare n int; t text; c int; who text;
begin
  foreach n in array array[4, 5, 6] loop
    who := case n when 4 then 'an admin outside the team' when 5 then 'a client' else 'demo mode' end;
    perform pg_temp.be(n);
    foreach t in array array['team_members','team_meetings','team_decisions','team_polls','team_poll_options',
                             'team_poll_votes','team_items','team_item_events','team_projects','team_seen'] loop
      execute format('select count(*) from public.%I', t) into c;
      if c > 0 then raise exception 'FAILED: % can read %', who, t; end if;
    end loop;
    raise notice 'ok: % reads nothing', who;
    perform pg_temp.refused(who || ' cannot give a to-do',
      format('select public.team_give(%L, %L, current_date)', 'x', pg_temp.uid(1)), '%limited to its members%');
    perform pg_temp.refused(who || ' cannot open a meeting',
      format('insert into public.team_meetings (title, held_on, created_by) values (%L, current_date, %L)', 'x', pg_temp.uid(n)),
      '%row-level security%');
  end loop;
end $$;

-- ---- No way around the rules ----
select pg_temp.be(2);
select pg_temp.refused('nobody writes a to-do directly',
  'update public.team_items set done_at = now()', '%permission denied%');
select pg_temp.refused('nobody deletes a decision', 'delete from public.team_decisions', '%permission denied%');
select pg_temp.refused('nobody deletes a meeting', 'delete from public.team_meetings', '%permission denied%');
select pg_temp.refused('nobody adds themselves to the team',
  format('insert into public.team_members (user_id, position) values (%L, 9)', pg_temp.uid(4)), '%permission denied%');
select pg_temp.refused('nobody opens a meeting in someone else''s name',
  format('insert into public.team_meetings (title, held_on, created_by) values (%L, current_date, %L)', 'x', pg_temp.uid(1)),
  '%row-level security%');

-- ---- Saying yes ----
select pg_temp.be(1);
select pg_temp.refused('the giver cannot say yes for the owner',
  format('select public.team_reply(%L)', (select id from ids where k = 'todo')), '%Only the person who owes%');
select pg_temp.refused('the giver cannot finish it',
  format('select public.team_finish(%L)', (select id from ids where k = 'todo')), '%Only the person who owes%');
select pg_temp.be(2);
select public.team_reply((select id from ids where k = 'todo'), current_date + 10, 'busy');
select pg_temp.is('the first date counts until it is settled',
  (select due_on::text || ' ' || reply from public.team_items where id = (select id from ids where k = 'todo')),
  (current_date + 7)::text || ' suggested');
select pg_temp.refused('the owner cannot settle their own date',
  format('select public.team_settle(%L, true)', (select id from ids where k = 'todo')), '%Only the person who gave%');
select pg_temp.refused('the owner cannot move the date by editing',
  format('select public.team_edit_item(%L, %L, null, current_date + 30)', (select id from ids where k = 'todo'), 'Ship'), '%Suggest another date%');
select pg_temp.be(3);
select pg_temp.refused('a third person cannot settle it',
  format('select public.team_settle(%L, true)', (select id from ids where k = 'todo')), '%Only the person who gave%');
select pg_temp.be(1);
select public.team_settle((select id from ids where k = 'todo'), true);
select pg_temp.is('accepting moves the date and confirms it',
  (select due_on::text || ' ' || reply from public.team_items where id = (select id from ids where k = 'todo')),
  (current_date + 10)::text || ' confirmed');
select public.team_edit_item((select id from ids where k = 'todo'), 'Ship', 'it is live', current_date + 12);
select pg_temp.is('moving the date asks for a new yes',
  (select reply from public.team_items where id = (select id from ids where k = 'todo')), 'waiting');
select pg_temp.be(2);
select public.team_finish((select id from ids where k = 'todo'));
select pg_temp.is('every step is on record',
  (select string_agg(kind, ',' order by id) from public.team_item_events where item_id = (select id from ids where k = 'todo')),
  'given,suggested,accepted,moved,done');

-- ---- Votes ----
select public.team_vote(id) from public.team_poll_options where poll_id = (select id from ids where k = 'poll') and label = 'Yes';
select public.team_vote(id) from public.team_poll_options where poll_id = (select id from ids where k = 'poll') and label = 'No';
select pg_temp.is('one vote each, and it can change',
  (select string_agg(o.label, ',') from public.team_poll_votes v join public.team_poll_options o on o.id = v.option_id
    where v.poll_id = (select id from ids where k = 'poll')), 'No');
insert into ids select 'saved', public.team_close_poll((select id from ids where k = 'poll'),
  (select id from public.team_poll_options where poll_id = (select id from ids where k = 'poll') and label = 'No'));
select pg_temp.is('the result becomes a decision',
  (select body from public.team_decisions where id = (select id from ids where k = 'saved')), 'Lunch? → No');
select pg_temp.refused('a result is saved once',
  format('select public.team_close_poll(%L, %L)', (select id from ids where k = 'poll'),
    (select id from public.team_poll_options where poll_id = (select id from ids where k = 'poll') and label = 'No')), '%already saved%');
select pg_temp.refused('no voting after it closed',
  format('select public.team_vote(%L)', (select id from public.team_poll_options where poll_id = (select id from ids where k = 'poll') limit 1)), '%closed%');

-- ---- Decisions ----
insert into ids select 'newer', public.team_decide('Two lists', null, null, (select id from ids where k = 'decision'));
select pg_temp.is('the old decision is still there',
  (select body from public.team_decisions where id = (select id from ids where k = 'decision')), 'One list');
select pg_temp.refused('a decision is replaced once',
  format('select public.team_decide(%L, null, null, %L)', 'Three', (select id from ids where k = 'decision')), '%already replaced%');
select pg_temp.be(1);
update public.team_meetings set closed_at = now() where id = (select id from ids where k = 'meeting');
select pg_temp.refused('no rewording after the meeting closed',
  format('select public.team_edit_decision(%L, %L, null)', (select id from ids where k = 'decision'), 'x'), '%meeting is closed%');
select pg_temp.refused('no removing after the meeting closed',
  format('select public.team_remove(%L, %L)', 'decision', (select id from ids where k = 'decision')), '%only while its meeting is open%');

-- ---- Projects ----
select public.team_set_project(pg_temp.uid(50), pg_temp.uid(2));
insert into ids select 'goal', public.team_give('Launch', pg_temp.uid(2), current_date + 20, 'users in', null, pg_temp.uid(50), 'goal');
select pg_temp.refused('one open goal per project',
  format('select public.team_give(%L, %L, current_date, null, null, %L, %L)', 'Again', pg_temp.uid(2), pg_temp.uid(50), 'goal'), '%team_items_one_open_goal%');
select public.team_set_project_status(pg_temp.uid(50), 'paused');
select public.team_set_project_status(pg_temp.uid(50), 'active');
select pg_temp.is('pausing and resuming keeps the goal and its date',
  (select title || due_on || (select status from public.projects where id = pg_temp.uid(50))
     from public.team_items where id = (select id from ids where k = 'goal')), 'Launch' || (current_date + 20) || 'active');

reset role;
select 'agreed safety tests passed';
rollback;
