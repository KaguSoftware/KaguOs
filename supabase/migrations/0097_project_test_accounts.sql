-- Work → project detail: test accounts.
--
-- Every app we build ships with a handful of logins for trying it out (an
-- admin, a customer, a driver…). Until now they lived in chat threads and
-- people's notes. This gives each project one shared list, editable by anyone
-- on the Work team, plus an optional screenshot or two for when the accounts
-- already sit in a spreadsheet and retyping them would be silly.
--
-- Deliberately SEPARATE from project_secrets (0011/0012): those are the keys
-- to our infrastructure, masked and treated with care. These are throwaway
-- logins for the app under test: shown in plain text, editable in place, and
-- quick to copy.

-- ---- Accounts

create table public.project_test_accounts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Who the account is in the app: "Admin", "Customer", "Driver"…
  -- (Replaced by category + label in 0098.)
  role text not null check (char_length(role) between 1 and 120),
  username text,
  password text,
  note text,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index project_test_accounts_project_idx
  on public.project_test_accounts (is_demo, project_id);

create trigger project_test_accounts_updated_at
before update on public.project_test_accounts
for each row execute function private.set_updated_at();

alter table public.project_test_accounts enable row level security;

-- Same gate as project_secrets after 0012 + 0016: Work members, plus demo
-- rows for showcase viewers.
create policy project_test_accounts_select on public.project_test_accounts
  for select to authenticated
  using (private.is_member('work') or (is_demo and private.in_showcase()));

create policy project_test_accounts_insert on public.project_test_accounts
  for insert to authenticated
  with check (private.is_member('work') and created_by = (select auth.uid()));

-- Anyone on Work can fix a row, not only its author. A password that changed
-- should be correctable by whoever notices first.
create policy project_test_accounts_update on public.project_test_accounts
  for update to authenticated
  using (private.is_member('work'))
  with check (private.is_member('work'));

create policy project_test_accounts_delete on public.project_test_accounts
  for delete to authenticated
  using (private.is_member('work') or private.is_admin());

-- ---- Screenshots (rows here, bytes in the private `test-accounts` bucket)

create table public.project_test_account_images (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Path within the `test-accounts` bucket: "<project_id>/<uuid>.<ext>".
  file_path text not null,
  -- Natural size, captured at upload, so the thumbnail reserves its box.
  width int,
  height int,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index project_test_account_images_project_idx
  on public.project_test_account_images (is_demo, project_id);

alter table public.project_test_account_images enable row level security;

create policy project_test_account_images_select on public.project_test_account_images
  for select to authenticated
  using (private.is_member('work') or (is_demo and private.in_showcase()));

create policy project_test_account_images_insert on public.project_test_account_images
  for insert to authenticated
  with check (private.is_member('work') and created_by = (select auth.uid()));

-- No update policy: an image is immutable (delete + insert to replace).

create policy project_test_account_images_delete on public.project_test_account_images
  for delete to authenticated
  using (private.is_member('work') or private.is_admin());

-- ---- Storage: private bucket, Work read and write

insert into storage.buckets (id, name, public)
values ('test-accounts', 'test-accounts', false)
on conflict (id) do nothing;

-- Showcase read is bucket-wide, for the same reason as the `debug` bucket
-- (0036): objects aren't tagged is_demo, and showcase is internal.
create policy test_accounts_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'test-accounts'
    and (private.is_member('work') or private.in_showcase())
  );

create policy test_accounts_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'test-accounts' and private.is_member('work'));

create policy test_accounts_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'test-accounts' and private.is_member('work'));

create policy test_accounts_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'test-accounts' and private.is_member('work'));
