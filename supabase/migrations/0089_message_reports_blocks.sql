-- Chat moderation: report a message, block a person, admins act on reports.
-- (App Store guideline 1.2: user-generated content must be reportable, abusive
-- users blockable, and reports acted on.)
--
-- 0053's invariant still holds: no write policy here consults is_member().
-- "A message they can see" is expressed as an EXISTS over messages, which runs
-- under the caller's own messages_select — the section gate rides along there.
--
-- REMOVAL, and why it is not a delete. "Messages are a record" (0042) — and a
-- hard delete would also cascade away the very report that justified it, plus
-- null every reply's quote card. So an admin's "remove" keeps the row and
-- replaces its body with a marker (see REMOVED_BODY in the app), clears its task
-- card, and deletes its images (index rows + bucket objects). That is done by
-- the resolveReport action through the service-role client after an explicit
-- admin check, so this migration adds NO delete or body-update grant on
-- messages: the authenticated role still can't rewrite or delete any message.

-- ------------------------------------------------------------------------
-- 1. Blocks
-- ------------------------------------------------------------------------
create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- The pk serves "who have I blocked"; this serves "who blocked X" (group push
-- fan-out, and the either-direction insert check).
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;

-- Own rows only. Who has blocked YOU is deliberately not readable.
create policy user_blocks_select on public.user_blocks
  for select to authenticated
  using (blocker_id = (select auth.uid()));

create policy user_blocks_insert on public.user_blocks
  for insert to authenticated
  with check (blocker_id = (select auth.uid()));

create policy user_blocks_delete on public.user_blocks
  for delete to authenticated
  using (blocker_id = (select auth.uid()));

revoke insert, update, delete on table public.user_blocks from authenticated, anon;
grant select, delete on table public.user_blocks to authenticated;
grant insert (blocker_id, blocked_id) on table public.user_blocks to authenticated;

-- Either side blocked the other? SECURITY DEFINER because the sender can't read
-- the recipient's block rows (RLS above) — same pattern as reply_in_thread
-- (0050). It answers one yes/no about a pair the caller is part of.
create or replace function private.blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks ub
    where (ub.blocker_id = a and ub.blocked_id = b)
       or (ub.blocker_id = b and ub.blocked_id = a)
  );
$$;

grant execute on function private.blocked_between(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------------
-- 2. messages: hide what I've blocked, refuse DMs across a block
-- ------------------------------------------------------------------------

-- Identical to 0052's body plus one clause: lines whose SENDER I have blocked
-- disappear, in DMs and the group chat alike. My own lines (sender = me) can
-- never match, so a thread I wrote into stays readable to me. A plain EXISTS on
-- my own block rows — user_blocks_select allows exactly those, pk-indexed.
drop policy messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated
  using (
    (
      (recipient_id is null and private.is_member('chat'))
      or (select auth.uid()) in (sender_id, recipient_id)
    )
    and not exists (
      select 1 from public.user_blocks ub
      where ub.blocker_id = (select auth.uid())
        and ub.blocked_id = messages.sender_id
    )
  );

-- Recreated from 0053's body (can_write + the reply-thread guard) plus the
-- block check, DM-only: the group chat stays writable — a block hides the
-- blocked person's group lines from the blocker, it doesn't silence them.
drop policy messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and private.can_write('chat')
    and (
      reply_to_id is null
      or private.reply_in_thread(reply_to_id, sender_id, recipient_id)
    )
    and (
      recipient_id is null
      or not private.blocked_between(sender_id, recipient_id)
    )
  );

-- ------------------------------------------------------------------------
-- 3. Reports
-- ------------------------------------------------------------------------
create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution text check (resolution in ('dismissed', 'removed')),
  -- Resolved means all three or none of them.
  check ((resolved_at is null) = (resolution is null))
);

-- The admin queue (open reports, newest first) and the FK lookups.
create index message_reports_open_idx
  on public.message_reports (created_at desc) where resolved_at is null;
create index message_reports_message_idx on public.message_reports (message_id);
create index message_reports_reporter_idx on public.message_reports (reporter_id);
create index message_reports_resolved_by_idx on public.message_reports (resolved_by);

alter table public.message_reports enable row level security;

-- File a report on a message I can actually see (the EXISTS runs under my
-- messages_select) and didn't write myself.
create policy message_reports_insert on public.message_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and resolved_at is null
    and exists (
      select 1 from public.messages m
      where m.id = message_reports.message_id
        and m.sender_id <> (select auth.uid())
    )
  );

create policy message_reports_select on public.message_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or private.is_admin());

create policy message_reports_update on public.message_reports
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- Column-level grants, the 0045 pattern: a reporter writes the three fields of
-- a report, an admin writes only the resolution. No delete: reports are a record.
revoke insert, update, delete on table public.message_reports from authenticated, anon;
grant select on table public.message_reports to authenticated;
grant insert (message_id, reporter_id, reason) on table public.message_reports to authenticated;
grant update (resolved_at, resolved_by, resolution) on table public.message_reports to authenticated;

-- The admin bell for a new report reuses the existing 'message' notification
-- kind (0042), so notifications_kind_check is untouched.
