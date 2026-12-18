-- 0095: import fields + review flags (finance brief follow-up, 2026-12-16)
--
--   1. fin_transactions gets the fields of the KaguOS CSV format: receipt_number,
--      invoice_number, payment_method, notes. All nullable; existing rows keep
--      NULL, so no existing record changes. They are descriptive, so they stay
--      editable on a posted row (fin_guard_immutable's allow-list grows).
--      Import de-duplication keeps using import_hash (receipt number, else
--      date + vendor + amount + currency); a partial index makes it fast.
--   2. fin_review_flags: "look at this" markers that point AT a record without
--      changing it. Corrections happen later, through the MCP connector, and are
--      audited. Same rules as every fin_ table: members only, no deletes,
--      stamped, audited.
--   3. The flags the follow-up asked for, raised on the migrated data:
--        * partner loans / reimbursements logged as ordinary expenses
--          (legacy expenses whose counterparty is a partner)
--          -> "needs reclassification -> partner ledger"
--        * the recurring "Company fee" (17,000 TL/month) vs the 26 Aug 2026
--          transaction of 13,706 TL (insurance + accountant + cards)
--          -> "possible double count", on both records
--      Neither record is modified. Idempotent: a flag is raised once.

begin;

-- 1. CSV fields -------------------------------------------------------------
alter table public.fin_transactions
  add column if not exists receipt_number text,
  add column if not exists invoice_number text,
  add column if not exists payment_method text,
  add column if not exists notes text;

create index if not exists fin_transactions_import_hash_idx
  on public.fin_transactions (import_hash) where import_hash is not null;

create or replace function private.fin_guard_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stamp text[] := array['created_by', 'updated_by', 'updated_at', 'source', 'created_at'];
  extra text[];
begin
  if tg_table_name = 'fin_transactions' then
    extra := array['description', 'category_id', 'counterparty_id', 'fin_project_id', 'attachment_path',
                   'receipt_number', 'invoice_number', 'payment_method', 'notes'];
  elsif tg_table_name in ('fin_partner_ledger', 'fin_tax_reserve_ledger') then
    extra := array['note'];
  else
    raise exception 'fin_guard_immutable is not defined for %', tg_table_name;
  end if;

  if old.status = 'void' then
    if (to_jsonb(old) - stamp) is distinct from (to_jsonb(new) - stamp) then
      raise exception 'a void % row is terminal and cannot be changed', tg_table_name
        using errcode = 'restrict_violation';
    end if;
  elsif old.status = 'posted' then
    if new.status not in ('posted', 'void') then
      raise exception 'a posted % row can only be voided or reversed', tg_table_name
        using errcode = 'restrict_violation';
    end if;
    if (to_jsonb(old) - stamp - 'status' - extra) is distinct from (to_jsonb(new) - stamp - 'status' - extra) then
      raise exception 'a posted % row is immutable (only status -> void and descriptive fields may change): reverse it instead', tg_table_name
        using errcode = 'restrict_violation';
    end if;
  end if;
  return new;
end $$;

-- 2. Review flags ------------------------------------------------------------
create table if not exists public.fin_review_flags (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  record_table text not null check (record_table in ('fin_transactions','fin_recurring_rules','fin_invoices')),
  record_id uuid not null,
  kind text not null check (kind in ('reclassify_partner_ledger','possible_double_count','other')),
  note text not null,
  resolved_at timestamptz,
  resolution_note text,
  unique (record_table, record_id, kind)
);

alter table public.fin_review_flags enable row level security;
drop policy if exists fin_member_select on public.fin_review_flags;
drop policy if exists fin_member_insert on public.fin_review_flags;
drop policy if exists fin_member_update on public.fin_review_flags;
create policy fin_member_select on public.fin_review_flags for select to authenticated using (private.is_fin_member());
create policy fin_member_insert on public.fin_review_flags for insert to authenticated with check (private.is_fin_member());
create policy fin_member_update on public.fin_review_flags for update to authenticated
  using (private.is_fin_member()) with check (private.is_fin_member());

revoke all on public.fin_review_flags from public, anon, authenticated;
grant all on public.fin_review_flags to service_role;
grant select, insert, update on public.fin_review_flags to authenticated;

drop trigger if exists fin_c_stamp on public.fin_review_flags;
drop trigger if exists fin_z_audit on public.fin_review_flags;
drop trigger if exists fin_a_block_delete on public.fin_review_flags;
create trigger fin_c_stamp before insert or update on public.fin_review_flags
  for each row execute function private.fin_stamp();
create trigger fin_z_audit after insert or update or delete on public.fin_review_flags
  for each row execute function private.fin_audit();
create trigger fin_a_block_delete before delete on public.fin_review_flags
  for each row execute function private.fin_block_delete();

-- 3. The requested flags on migrated data -----------------------------------
-- Partner loans / reimbursements: migrated expenses paid to or for a partner.
insert into public.fin_review_flags (record_table, record_id, kind, note, source)
select 'fin_transactions', t.id, 'reclassify_partner_ledger',
       'Needs reclassification -> partner ledger: logged in the old Finance tab as an ordinary expense to '
         || c.name || ', but reads as a partner loan or reimbursement. Not reclassified automatically.',
       'migration'
  from public.fin_transactions t
  join public.fin_counterparties c on c.id = t.counterparty_id
  join public.fin_partners p on lower(btrim(p.name)) = lower(btrim(c.name))
 where t.legacy_transaction_id is not null
   and t.direction = 'out'
on conflict (record_table, record_id, kind) do nothing;

-- Possible double count: the recurring Company fee vs the 26 Aug 2026 13,706 TL charge.
insert into public.fin_review_flags (record_table, record_id, kind, note, source)
select 'fin_recurring_rules', r.id, 'possible_double_count',
       'Possible double count: this 17,000 TL/month fee may already include the 26 Aug 2026 transaction of 13,706 TL '
         || '(insurance + accountant + cards). Neither record was changed.',
       'migration'
  from public.fin_recurring_rules r
 where r.legacy_recurring_item_id is not null and r.description = 'Company fee'
on conflict (record_table, record_id, kind) do nothing;

insert into public.fin_review_flags (record_table, record_id, kind, note, source)
select 'fin_transactions', t.id, 'possible_double_count',
       'Possible double count: insurance + accountant + cards may also be covered by the recurring "Company fee" '
         || '(17,000 TL/month). Neither record was changed.',
       'migration'
  from public.fin_transactions t
 where t.legacy_transaction_id is not null
   and t.occurred_on = date '2026-08-26'
   and t.amount_minor = 1370600
   and t.currency = 'TRY'
on conflict (record_table, record_id, kind) do nothing;

commit;
