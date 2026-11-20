-- Native push notifications (iOS/Android app in mobile/).
--
-- One row per device. The token is an Expo push token
-- ("ExponentPushToken[...]"); Expo forwards to APNs / FCM. A device belongs to
-- whoever signed in on it last, so registering an existing token re-points it
-- (upsert on the primary key) — a shared phone never pushes the previous
-- user's messages.
--
-- Sending reads tokens for OTHER users, which RLS rightly forbids, so
-- lib/push.ts uses the service-role client. Users can only see and manage
-- their own rows.

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create index push_tokens_user_id_idx on public.push_tokens(user_id);

alter table public.push_tokens enable row level security;

create policy "push_tokens: read own"
  on public.push_tokens for select
  using (user_id = (select auth.uid()));

create policy "push_tokens: insert own"
  on public.push_tokens for insert
  with check (user_id = (select auth.uid()));

create policy "push_tokens: update own"
  on public.push_tokens for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "push_tokens: delete own"
  on public.push_tokens for delete
  using (user_id = (select auth.uid()));
