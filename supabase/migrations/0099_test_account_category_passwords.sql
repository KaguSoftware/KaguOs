-- A shared password per test-account category.
--
-- Accounts in one category often share a password ("everyone in Customers is
-- Test1234"). Typing it into every account means it's retyped constantly and
-- has to be changed N times. Now a category can hold the password once:
-- an account whose own `password` is null uses its category's, and changing
-- it here changes it for all of them.
--
-- Categories themselves stay free text on the accounts (0098). This table
-- only holds settings for a name, keyed by (project, name, demo split). A row
-- can outlive its last account, so re-creating a category later brings its
-- password back, which is what you'd want.

create table public.project_test_account_categories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  password text check (password is null or char_length(password) between 1 and 300),
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, is_demo, name)
);

create trigger project_test_account_categories_updated_at
before update on public.project_test_account_categories
for each row execute function private.set_updated_at();

alter table public.project_test_account_categories enable row level security;

-- Same gate as project_test_accounts (0097).
create policy project_test_account_categories_select on public.project_test_account_categories
  for select to authenticated
  using (private.is_member('work') or (is_demo and private.in_showcase()));

create policy project_test_account_categories_insert on public.project_test_account_categories
  for insert to authenticated
  with check (private.is_member('work') and created_by = (select auth.uid()));

create policy project_test_account_categories_update on public.project_test_account_categories
  for update to authenticated
  using (private.is_member('work'))
  with check (private.is_member('work'));

create policy project_test_account_categories_delete on public.project_test_account_categories
  for delete to authenticated
  using (private.is_member('work') or private.is_admin());
