-- Test-only fixture for supabase/tests/assistant. Never applied anywhere real.
-- Test-only: the slice of Kagu OS the assistant panel migration touches.
create schema if not exists private;
create table public.profiles (id uuid primary key references auth.users(id), full_name text, is_admin boolean default false, kind text not null default 'member');
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
create table public.push_tokens (token text primary key, user_id uuid not null references public.profiles(id), platform text not null default 'ios');
alter table public.push_tokens enable row level security;
create policy own on public.push_tokens for all using (user_id = auth.uid());
create table public.projects (id uuid primary key default gen_random_uuid(), name text, status text, due_on date);
create table public.debug_tasks (id uuid primary key default gen_random_uuid(), title text, state text default 'open', assignee_id uuid, priority text, due_on date, project_id uuid);
create table public.project_milestones (id uuid primary key default gen_random_uuid(), project_id uuid, title text, status text, target_on date);
create table public.test_cases (id uuid primary key default gen_random_uuid(), title text, status text default 'untested');
create table public.reminders (id uuid primary key default gen_random_uuid(), text text, done boolean default false, due_on date);
create table public.ideas (id uuid primary key default gen_random_uuid(), title text, status text, stage text);
grant select, insert, update, delete on all tables in schema public to authenticated;
alter table public.debug_tasks enable row level security;
create policy members on public.debug_tasks for all to authenticated using (true) with check (true);
insert into auth.users (id, email) values
  ('3083a007-dfd5-40f0-b260-6f3d1f93eb01', 'owner@test'), ('08282e94-5b20-4d81-8561-8679ea08427f', 'admin@test'),
  ('11111111-1111-1111-1111-111111111111', 'member@test'), ('22222222-2222-2222-2222-222222222222', 'client@test');
insert into public.profiles (id, full_name, is_admin, kind) values
  ('3083a007-dfd5-40f0-b260-6f3d1f93eb01', 'Majed', true, 'member'), ('08282e94-5b20-4d81-8561-8679ea08427f', 'Parsa', true, 'member'),
  ('11111111-1111-1111-1111-111111111111', 'Sam', false, 'member'), ('22222222-2222-2222-2222-222222222222', 'Client Co', false, 'client');
insert into public.push_tokens (token, user_id) values
  ('ExponentPushToken[OWNER-PHONE]', '3083a007-dfd5-40f0-b260-6f3d1f93eb01'), ('ExponentPushToken[OWNER-IPAD]', '3083a007-dfd5-40f0-b260-6f3d1f93eb01'),
  ('ExponentPushToken[PARSA-PHONE]', '08282e94-5b20-4d81-8561-8679ea08427f'), ('ExponentPushToken[SAM-PHONE]', '11111111-1111-1111-1111-111111111111');
insert into public.debug_tasks (id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Booking time bug');
insert into public.debug_tasks (id, title) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Unmarked task');
