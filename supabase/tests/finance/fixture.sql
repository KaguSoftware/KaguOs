-- Test-only fixture for supabase/tests/finance. Never applied anywhere real.
-- The slice of Kagu OS that migrations 0091-0093 touch, on a bare supabase/postgres image.
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.section_memberships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  section text not null check (section in ('work', 'learn', 'management', 'debug', 'marketing')),
  created_at timestamptz not null default now(),
  primary key (user_id, section)
);
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = ''
  as $$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
create or replace function private.is_member(s text) returns boolean language sql stable security definer set search_path = ''
  as $$ select private.is_admin() or exists (select 1 from public.section_memberships m where m.user_id = auth.uid() and m.section = s) $$;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_member(text) to authenticated;

create table public.projects (id uuid primary key default gen_random_uuid(), name text not null);
create table public.clients (id uuid primary key default gen_random_uuid(), name text not null);

-- Legacy finance (0001, 0002, 0003, 0014, 0055, 0069, 0081)
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income', 'expense')),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'TRY' check (currency in ('TRY', 'USD', 'EUR')),
  occurred_on date not null,
  client text,
  project_id uuid references public.projects (id) on delete set null,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  status text not null default 'paid' check (status in ('pending', 'paid')),
  category text check (category is null or category in ('marketing')),
  marketing_client_id uuid,
  campaign_id uuid
);
create table public.recurring_items (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income', 'expense')),
  name text not null,
  counterparty text,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'TRY' check (currency in ('TRY', 'USD', 'EUR')),
  cadence text not null default 'monthly' check (cadence in ('monthly', 'yearly')),
  started_on date not null,
  canceled_on date,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  billing_day smallint check (billing_day is null or billing_day between 1 and 31)
);
create table public.fx_rates (
  currency text primary key check (currency in ('USD', 'EUR')),
  rate_to_try numeric(12, 4) not null check (rate_to_try > 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- (storage stubs live in storage-stub.sql: the image's storage schema belongs to supabase_admin)

-- People: two management members, an admin who is NOT a member, a plain user.
insert into auth.users (id, email) values
  ('08282e94-5b20-4d81-8561-8679ea08427f', 'parsa@test'),
  ('3083a007-dfd5-40f0-b260-6f3d1f93eb01', 'majed@test'),
  ('99999999-9999-9999-9999-999999999999', 'admin@test'),
  ('11111111-1111-1111-1111-111111111111', 'sam@test');
insert into public.profiles (id, email, full_name, is_admin) values
  ('08282e94-5b20-4d81-8561-8679ea08427f', 'parsa@test', 'Parsa', false),
  ('3083a007-dfd5-40f0-b260-6f3d1f93eb01', 'majed@test', 'Majed', false),
  ('99999999-9999-9999-9999-999999999999', 'admin@test', 'Root Admin', true),
  ('11111111-1111-1111-1111-111111111111', 'sam@test', 'Sam', false);
insert into public.section_memberships (user_id, section, created_at) values
  ('08282e94-5b20-4d81-8561-8679ea08427f', 'management', '2026-01-01'),
  ('3083a007-dfd5-40f0-b260-6f3d1f93eb01', 'management', '2026-01-02'),
  ('11111111-1111-1111-1111-111111111111', 'work', '2026-01-03');

insert into public.projects (id, name) values ('bbbbbbbb-0000-0000-0000-000000000001', 'Touch Padel app');
insert into public.clients (id, name) values ('cccccccc-0000-0000-0000-000000000001', 'Acme Ltd');

-- Only USD has a rate: EUR rows must come through as fx_source = 'missing'.
insert into public.fx_rates (currency, rate_to_try) values ('USD', 34.1234);

insert into public.transactions (id, type, amount, currency, occurred_on, client, project_id, notes, status, category, is_demo, created_by) values
  ('a0000000-0000-0000-0000-000000000001', 'income',  10000.00, 'TRY', '2026-10-05', 'Acme Ltd',  'bbbbbbbb-0000-0000-0000-000000000001', 'Milestone 1', 'paid',    null,        false, '08282e94-5b20-4d81-8561-8679ea08427f'),
  ('a0000000-0000-0000-0000-000000000002', 'income',   2500.50, 'TRY', '2026-10-20', 'acme ltd ', null,                                   null,          'paid',    null,        false, null),
  ('a0000000-0000-0000-0000-000000000003', 'income',   1000.00, 'USD', '2026-10-25', 'Globex',    null,                                   'Invoice sent', 'pending', null,        false, null),
  ('a0000000-0000-0000-0000-000000000004', 'expense',  1200.00, 'TRY', '2026-11-02', 'Meta Ads',  null,                                   null,          'paid',    'marketing', false, null),
  ('a0000000-0000-0000-0000-000000000005', 'expense',   120.00, 'USD', '2026-11-03', 'Claude',    null,                                   null,          'paid',    null,        false, null),
  ('a0000000-0000-0000-0000-000000000006', 'income',    500.55, 'EUR', '2026-11-10', 'Initech',   null,                                   null,          'paid',    null,        false, null),
  ('a0000000-0000-0000-0000-000000000007', 'income',      0.01, 'TRY', '2026-11-11', null,        null,                                   'edge: one kurus', 'paid', null,       false, null),
  ('a0000000-0000-0000-0000-000000000008', 'expense',    19.99, 'USD', '2026-11-12', 'Claude',    null,                                   null,          'pending', null,        false, null),
  ('a0000000-0000-0000-0000-0000000000d1', 'income',  99999.00, 'TRY', '2026-11-15', 'Demo Co',   null,                                   'showcase row', 'paid',   null,        true,  null);

insert into public.recurring_items (id, type, name, counterparty, amount, currency, cadence, started_on, canceled_on, billing_day, is_demo) values
  ('e0000000-0000-0000-0000-000000000001', 'expense', 'Figma', 'Figma Inc', 15.00, 'USD', 'monthly', '2026-01-31', null, 31, false),
  ('e0000000-0000-0000-0000-000000000002', 'income',  'Support retainer', 'Acme Ltd', 5000.00, 'TRY', 'yearly', '2025-03-15', '2026-06-01', null, false),
  ('e0000000-0000-0000-0000-0000000000d1', 'expense', 'Demo subscription', null, 9.00, 'USD', 'monthly', '2026-01-01', null, null, true);
