-- Self-service account deletion (App Store 5.1.1(v), Google Play account
-- deletion policy): lib/actions/account.ts → deleteMyAccount.
--
-- Deleting the auth user cascades to public.profiles (0001), and from there
-- every row that references profiles must either cascade or let go. All of
-- them did except one:
--
--   0036  debug_task_images.created_by  references public.profiles(id)
--
-- — no on-delete rule, so NO ACTION, so anyone who had ever attached a
-- screenshot to a debug task could not be deleted at all ("Database error
-- deleting user"). A screenshot belongs to the task, not to the person who
-- pasted it, so the row stays and only the attribution goes: SET NULL, the same
-- rule every other "who made this" column uses.
--
-- Audit (every `references public.profiles` / `auth.users` in 0001–0089): this
-- was the only foreign key to either table without an on-delete rule. The
-- column is already nullable (0036 never declared it not null).
--
-- The constraint was created inline and unnamed, so Postgres named it
-- <table>_<column>_fkey.

alter table public.debug_task_images
  drop constraint if exists debug_task_images_created_by_fkey;

alter table public.debug_task_images
  alter column created_by drop not null;

alter table public.debug_task_images
  add constraint debug_task_images_created_by_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- The files a user uploaded, for the same deletion.
--
-- deleteMyAccount removes the caller's own storage objects before deleting the
-- user. It runs with the service role, but the `storage` schema is not exposed
-- through PostgREST, so it can't query storage.objects directly. This lists
-- them instead. SECURITY DEFINER over a read of storage.objects, and callable
-- by the service role ONLY — an authenticated user must not be able to list
-- another user's files by passing their id.
--
-- Listing only: the bytes are removed through the Storage API, which deletes
-- the object AND its row. Deleting from storage.objects in SQL would orphan the
-- bytes.
-- ---------------------------------------------------------------------------
create or replace function public.storage_objects_owned_by(uid uuid)
returns table (bucket_id text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.owner = uid;
$$;

revoke all on function public.storage_objects_owned_by(uuid) from public, anon, authenticated;
grant execute on function public.storage_objects_owned_by(uuid) to service_role;
