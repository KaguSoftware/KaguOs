-- 0096: expense groups, per-project shares, one client payment list
--
--   1. Expense groups. Every expense category belongs to one of three groups:
--      company fees, subscriptions or other. A child category with no group of
--      its own takes its parent's (resolved in the app, lib/fin/groups.ts).
--      System categories are tagged here by slug. No amounts change.
--   2. Per-project shares. A person's cut of ONE project (10% here, 20% there),
--      separate from the company-wide profit split in fin_partners. What each
--      person has been paid for a project is a 'project_payout' entry in
--      fin_partner_ledger, tied to that project; it is kept out of the
--      company-wide partner balance.
--   3. One client payment list. The portal's payment schedule
--      (project_payment_installments) is the list. Finance members can read it
--      and mark a payment received, which links it to the ledger row that
--      records the money (fin_transaction_id).
--
-- Schema only: this migration records no money and changes no ledger row.

begin;

-- ------------------------------------------------------------------------
-- 1. Expense groups
-- ------------------------------------------------------------------------
alter table public.fin_categories
  add column if not exists expense_group text
    check (expense_group is null or expense_group in ('company_fee', 'subscription', 'other'));

update public.fin_categories set expense_group = 'subscription'
 where slug in ('software-tools', 'hosting-infrastructure', 'ai-credits', 'claude', 'vercel', 'apple-developer')
   and expense_group is null;
update public.fin_categories set expense_group = 'company_fee'
 where slug in ('company-running-costs', 'taxes', 'bank-fees')
   and expense_group is null;
update public.fin_categories set expense_group = 'other'
 where slug in ('marketing', 'ads-spend', 'contractors', 'uncategorised-expense')
   and expense_group is null;

-- ------------------------------------------------------------------------
-- 2. Per-project shares
-- ------------------------------------------------------------------------
-- What a share is a cut of: the project's income, or its income less its
-- direct costs.
alter table public.fin_projects
  add column if not exists payout_basis text not null default 'revenue'
    check (payout_basis in ('revenue', 'profit'));

create table if not exists public.fin_project_shares (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  fin_project_id uuid not null references public.fin_projects (id),
  partner_id uuid not null references public.fin_partners (id),
  share_bp int not null check (share_bp between 0 and 10000),
  active boolean not null default true,
  notes text,
  unique (fin_project_id, partner_id)
);

create index if not exists fin_project_shares_partner_idx on public.fin_project_shares (partner_id);

-- The active shares on one project may never total more than 100%.
create or replace function private.fin_check_project_shares()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_total bigint;
begin
  select coalesce(sum(share_bp), 0) into v_total
  from public.fin_project_shares
  where fin_project_id = new.fin_project_id and active;
  if v_total > 10000 then
    raise exception 'Active shares on this project total % basis points, more than 100%%', v_total
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

drop trigger if exists fin_project_shares_cap on public.fin_project_shares;
create constraint trigger fin_project_shares_cap
  after insert or update of share_bp, active, fin_project_id on public.fin_project_shares
  deferrable initially immediate
  for each row execute function private.fin_check_project_shares();

drop trigger if exists fin_c_stamp on public.fin_project_shares;
drop trigger if exists fin_z_audit on public.fin_project_shares;
drop trigger if exists fin_a_block_delete on public.fin_project_shares;
create trigger fin_c_stamp before insert or update on public.fin_project_shares
  for each row execute function private.fin_stamp();
create trigger fin_z_audit after insert or update or delete on public.fin_project_shares
  for each row execute function private.fin_audit();
create trigger fin_a_block_delete before delete on public.fin_project_shares
  for each row execute function private.fin_block_delete();

alter table public.fin_project_shares enable row level security;
drop policy if exists fin_member_select on public.fin_project_shares;
drop policy if exists fin_member_insert on public.fin_project_shares;
drop policy if exists fin_member_update on public.fin_project_shares;
create policy fin_member_select on public.fin_project_shares
  for select to authenticated using (private.is_fin_member());
create policy fin_member_insert on public.fin_project_shares
  for insert to authenticated with check (private.is_fin_member());
create policy fin_member_update on public.fin_project_shares
  for update to authenticated using (private.is_fin_member()) with check (private.is_fin_member());

revoke all on public.fin_project_shares from public, anon, authenticated;
grant all on public.fin_project_shares to service_role;
grant select, insert, update on public.fin_project_shares to authenticated;

-- Payouts for a project live in the partner ledger, tied to the project.
alter table public.fin_partner_ledger
  add column if not exists fin_project_id uuid references public.fin_projects (id);
create index if not exists fin_partner_ledger_project_idx on public.fin_partner_ledger (fin_project_id);

alter table public.fin_partner_ledger drop constraint if exists fin_partner_ledger_kind_check;
alter table public.fin_partner_ledger add constraint fin_partner_ledger_kind_check
  check (kind in ('capital_in','draw','profit_allocation','adjustment','project_payout'));

alter table public.fin_partner_ledger drop constraint if exists fin_partner_ledger_project_payout_check;
alter table public.fin_partner_ledger add constraint fin_partner_ledger_project_payout_check
  check ((kind = 'project_payout') = (fin_project_id is not null));

-- ------------------------------------------------------------------------
-- 3. One client payment list
-- ------------------------------------------------------------------------
alter table public.project_payment_installments
  add column if not exists fin_transaction_id uuid references public.fin_transactions (id) on delete set null;
create index if not exists project_payment_installments_fin_tx_idx
  on public.project_payment_installments (fin_transaction_id);

-- Finance members read every schedule and can mark a payment received.
-- Policies are OR'd with 0075's: work/management access is unchanged, and
-- clients still see only published plans.
drop policy if exists project_payment_plans_fin_select on public.project_payment_plans;
create policy project_payment_plans_fin_select on public.project_payment_plans
  for select to authenticated using (private.is_fin_member());

drop policy if exists project_payment_installments_fin_select on public.project_payment_installments;
create policy project_payment_installments_fin_select on public.project_payment_installments
  for select to authenticated using (private.is_fin_member());

drop policy if exists project_payment_installments_fin_update on public.project_payment_installments;
create policy project_payment_installments_fin_update on public.project_payment_installments
  for update to authenticated
  using (private.is_fin_member())
  with check (private.is_fin_member());

commit;
