-- 0091: Finance v2 schema (docs/finance-v2/PLAN.md section 3).
--
-- NOT applied to production. Tested only in a throwaway Postgres:
--   npm run test:finance-db
--
-- Principles (all enforced here, in the database, not only in the UI):
--   * Finance is private to fin_members. Admins and showcase get NOTHING:
--     no policy below mentions private.is_admin() or private.is_member().
--   * Money is bigint minor units. Rates are numeric(18,6). Percentages are
--     basis points. One rounding rule: private.fin_round_div().
--   * Nothing is ever deleted. No DELETE policy exists, authenticated has no
--     DELETE grant, and a trigger refuses deletes even for service_role.
--   * Posted ledger rows are immutable except status -> void and descriptive
--     fields. Void is terminal. Corrections are reversing rows.
--   * Every change is audited by trigger: actor = auth.uid(), else the row's
--     updated_by; source = the row's source column.
--
-- SERVICE-ROLE STAMPING CONTRACT: writes made with the service-role client
-- (MCP, cron) have no auth.uid(), so they MUST set created_by/updated_by to the
-- acting user and source ('mcp' | 'recurring' | 'import' | 'system'). The stamp
-- trigger copies updated_by into created_by on insert when created_by is null.

begin;

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- ------------------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------------------
create table public.fin_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now()
);

create table public.fin_settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  singleton boolean not null default true unique check (singleton),
  base_currency text not null default 'TRY' check (base_currency ~ '^[A-Z]{3}$'),
  enabled_currencies text[] not null default '{TRY,USD,EUR}',
  default_kdv_bp int not null default 2000 check (default_kdv_bp between 0 and 10000),
  tax_reserve_bp int not null default 2500 check (tax_reserve_bp between 0 and 10000),
  fiscal_year_start_month smallint not null default 1 check (fiscal_year_start_month between 1 and 12),
  kdv_declared_through date,
  reminders jsonb not null default '{"kdv":{"enabled":false,"day":26},"gecici":{"enabled":false,"day":17},"income_tax":{"enabled":false,"month":3,"day":31}}'::jsonb
);

create table public.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  name text not null,
  kind text not null default 'bank' check (kind in ('bank','cash','provider','card','other')),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0,
  opening_date date,
  notes text,
  archived_at timestamptz
);

create table public.fin_categories (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  name text not null,
  kind text not null check (kind in ('income','expense','transfer','equity')),
  parent_id uuid references public.fin_categories (id),
  slug text unique,
  sort_order int not null default 0,
  archived_at timestamptz
);

create table public.fin_counterparties (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  name text not null,
  type text not null default 'client' check (type in ('client','vendor','both')),
  tax_id text,
  email text,
  default_currency text check (default_currency is null or default_currency ~ '^[A-Z]{3}$'),
  notes text,
  client_id uuid references public.clients (id) on delete set null,
  archived_at timestamptz
);

create table public.fin_projects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  name text not null,
  counterparty_id uuid references public.fin_counterparties (id),
  project_id uuid references public.projects (id) on delete set null,
  contract_value_minor bigint,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  start_date date,
  end_date date,
  status text not null default 'active' check (status in ('active','paused','done','cancelled')),
  billing_model text not null default 'fixed' check (billing_model in ('fixed','milestone','retainer','hourly')),
  hours numeric(10,2),
  notes text,
  archived_at timestamptz
);

create table public.fin_invoices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  internal_number text not null unique,
  official_number text,
  counterparty_id uuid references public.fin_counterparties (id),
  fin_project_id uuid references public.fin_projects (id),
  issue_date date not null,
  due_date date,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  net_minor bigint not null,
  kdv_bp int not null default 0 check (kdv_bp >= 0),
  kdv_minor bigint not null default 0,
  gross_minor bigint not null,
  fx_rate numeric(18,6) check (fx_rate is null or fx_rate > 0),
  fx_rate_date date,
  fx_source text check (fx_source is null or fx_source in ('identity','tcmb','tcmb_stale','manual','legacy_manual','missing')),
  gross_try_minor bigint,
  status text not null default 'draft' check (status in ('draft','sent','partially_paid','paid','overdue','void')),
  notes text,
  attachment_path text,
  reverses_id uuid references public.fin_invoices (id),
  constraint fin_invoices_gross_chk check (gross_minor = net_minor + kdv_minor)
);

create table public.fin_milestones (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  fin_project_id uuid not null references public.fin_projects (id),
  name text not null,
  amount_minor bigint,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  due_date date,
  status text not null default 'planned' check (status in ('planned','invoiced','paid')),
  invoice_id uuid references public.fin_invoices (id),
  sort_order int not null default 0
);

create table public.fin_recurring_rules (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  description text not null,
  direction text not null check (direction in ('in','out')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  interval text not null default 'monthly' check (interval in ('monthly','yearly','custom')),
  interval_months int not null default 1 check (interval_months > 0),
  anchor_day smallint check (anchor_day is null or anchor_day between 1 and 31),
  next_date date not null,
  end_date date,
  category_id uuid references public.fin_categories (id),
  account_id uuid references public.fin_accounts (id),
  counterparty_id uuid references public.fin_counterparties (id),
  fin_project_id uuid references public.fin_projects (id),
  kdv_bp int check (kdv_bp is null or kdv_bp >= 0),
  auto_post boolean not null default false,
  active boolean not null default true,
  notes text,
  needs_verification boolean not null default false,
  legacy_recurring_item_id uuid unique
);

create table public.fin_transactions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  occurred_on date not null,
  direction text not null check (direction in ('in','out','transfer')),
  account_id uuid references public.fin_accounts (id),
  counter_account_id uuid references public.fin_accounts (id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fx_rate numeric(18,6) check (fx_rate is null or fx_rate > 0),
  fx_rate_date date,
  fx_source text check (fx_source is null or fx_source in ('identity','tcmb','tcmb_stale','manual','legacy_manual','missing')),
  fx_override_reason text,
  amount_try_minor bigint,
  category_id uuid references public.fin_categories (id),
  counterparty_id uuid references public.fin_counterparties (id),
  fin_project_id uuid references public.fin_projects (id),
  net_minor bigint,
  kdv_bp int check (kdv_bp is null or kdv_bp >= 0),
  kdv_minor bigint,
  description text,
  attachment_path text,
  status text not null default 'posted' check (status in ('pending','posted','void')),
  reverses_id uuid unique references public.fin_transactions (id),
  recurring_rule_id uuid references public.fin_recurring_rules (id),
  recurring_due_on date,
  import_hash text,
  legacy_transaction_id uuid unique,
  constraint fin_tx_transfer_chk check ((direction = 'transfer') = (counter_account_id is not null)),
  constraint fin_tx_transfer_account_chk check (direction <> 'transfer' or (account_id is not null and account_id <> counter_account_id)),
  constraint fin_tx_manual_reason_chk check (fx_source is distinct from 'manual' or nullif(btrim(fx_override_reason), '') is not null),
  constraint fin_tx_try_amount_chk check (amount_try_minor is not null or coalesce(fx_source, '') = 'missing')
);

create table public.fin_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  invoice_id uuid not null references public.fin_invoices (id),
  transaction_id uuid not null references public.fin_transactions (id),
  amount_minor bigint not null check (amount_minor > 0),
  invoice_fx_rate numeric(18,6),
  payment_fx_rate numeric(18,6),
  kur_farki_try_minor bigint,
  status text not null default 'active' check (status in ('active','void'))
);

create table public.fin_deals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  counterparty_id uuid references public.fin_counterparties (id),
  title text not null,
  amount_minor bigint,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  probability int not null default 50 check (probability between 0 and 100),
  expected_close_date date,
  payment_schedule jsonb not null default '[]'::jsonb,
  stage text not null default 'lead' check (stage in ('lead','proposal','negotiation','won','lost')),
  fin_project_id uuid references public.fin_projects (id),
  notes text
);

create table public.fin_partners (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  name text not null,
  profile_id uuid references public.profiles (id) on delete set null,
  profit_share_bp int not null default 0 check (profit_share_bp between 0 and 10000),
  active boolean not null default true,
  notes text
);

create table public.fin_partner_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  partner_id uuid not null references public.fin_partners (id),
  entry_date date not null,
  kind text not null check (kind in ('capital_in','draw','profit_allocation','adjustment')),
  amount_minor bigint not null,
  period_start date,
  period_end date,
  transaction_id uuid references public.fin_transactions (id),
  note text,
  status text not null default 'posted' check (status in ('posted','void')),
  reverses_id uuid unique references public.fin_partner_ledger (id)
);

create table public.fin_tax_reserve_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system')),
  entry_date date not null,
  kind text not null check (kind in ('auto_income','auto_reversal','release','manual')),
  amount_minor bigint not null,
  transaction_id uuid references public.fin_transactions (id),
  note text,
  status text not null default 'posted' check (status in ('posted','void')),
  reverses_id uuid unique references public.fin_tax_reserve_ledger (id)
);

create table public.fin_fx_rates (
  id uuid primary key default gen_random_uuid(),
  rate_date date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  forex_buying numeric(18,6),
  forex_selling numeric(18,6),
  source text not null default 'tcmb',
  fetched_at timestamptz not null default now(),
  unique (rate_date, currency)
);

create table public.fin_audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid,
  action text not null check (action in ('insert','update','delete')),
  old jsonb,
  new jsonb,
  actor uuid,
  source text,
  at timestamptz not null default now()
);

create table public.fin_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{finance:read}'
    check (scopes <@ array['finance:read','finance:write']::text[]),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- ------------------------------------------------------------------------
-- 2. Indexes
-- ------------------------------------------------------------------------
create index fin_accounts_currency_idx on public.fin_accounts (currency);
create index fin_categories_parent_idx on public.fin_categories (parent_id);
create index fin_counterparties_client_idx on public.fin_counterparties (client_id);
create index fin_counterparties_name_idx on public.fin_counterparties (lower(name));
create index fin_projects_counterparty_idx on public.fin_projects (counterparty_id);
create index fin_projects_project_idx on public.fin_projects (project_id);
create index fin_milestones_project_idx on public.fin_milestones (fin_project_id);
create index fin_milestones_invoice_idx on public.fin_milestones (invoice_id);
create index fin_invoices_counterparty_idx on public.fin_invoices (counterparty_id);
create index fin_invoices_project_idx on public.fin_invoices (fin_project_id);
create index fin_invoices_status_idx on public.fin_invoices (status);
create index fin_invoices_due_idx on public.fin_invoices (due_date);
create index fin_invoices_reverses_idx on public.fin_invoices (reverses_id);
create index fin_tx_occurred_idx on public.fin_transactions (occurred_on desc);
create index fin_tx_status_idx on public.fin_transactions (status);
create index fin_tx_account_idx on public.fin_transactions (account_id);
create index fin_tx_counter_account_idx on public.fin_transactions (counter_account_id);
create index fin_tx_category_idx on public.fin_transactions (category_id);
create index fin_tx_counterparty_idx on public.fin_transactions (counterparty_id);
create index fin_tx_project_idx on public.fin_transactions (fin_project_id);
create index fin_tx_import_hash_idx on public.fin_transactions (import_hash) where import_hash is not null;
create unique index fin_tx_recurring_occurrence_uq
  on public.fin_transactions (recurring_rule_id, recurring_due_on)
  where recurring_rule_id is not null and recurring_due_on is not null;
create index fin_payments_invoice_idx on public.fin_invoice_payments (invoice_id);
create index fin_payments_tx_idx on public.fin_invoice_payments (transaction_id);
create index fin_rules_category_idx on public.fin_recurring_rules (category_id);
create index fin_rules_account_idx on public.fin_recurring_rules (account_id);
create index fin_rules_counterparty_idx on public.fin_recurring_rules (counterparty_id);
create index fin_rules_project_idx on public.fin_recurring_rules (fin_project_id);
create index fin_rules_next_idx on public.fin_recurring_rules (next_date) where active;
create index fin_deals_counterparty_idx on public.fin_deals (counterparty_id);
create index fin_deals_project_idx on public.fin_deals (fin_project_id);
create index fin_deals_stage_idx on public.fin_deals (stage);
create index fin_partners_profile_idx on public.fin_partners (profile_id);
create index fin_partner_ledger_partner_idx on public.fin_partner_ledger (partner_id);
create index fin_partner_ledger_tx_idx on public.fin_partner_ledger (transaction_id);
create index fin_reserve_tx_idx on public.fin_tax_reserve_ledger (transaction_id);
create index fin_reserve_date_idx on public.fin_tax_reserve_ledger (entry_date);
create index fin_audit_row_idx on public.fin_audit_log (table_name, row_id);
create index fin_audit_at_idx on public.fin_audit_log (at desc);
create index fin_api_keys_user_idx on public.fin_api_keys (user_id);

-- ------------------------------------------------------------------------
-- 3. Helper functions (schema private, security definer, empty search_path)
-- ------------------------------------------------------------------------
create or replace function private.is_fin_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.fin_members m where m.user_id = auth.uid())
$$;

-- Round num/den to a whole number, half AWAY from zero (2.5 -> 3, -2.5 -> -3).
-- The single rounding rule of Finance v2 (mirrors roundDiv() in lib/fin/money.ts).
create or replace function private.fin_round_div(num numeric, den numeric)
returns bigint
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  n numeric := abs(num);
  d numeric := abs(den);
  q numeric;
begin
  if den is null or num is null then return null; end if;
  if den = 0 then raise exception 'fin_round_div: division by zero'; end if;
  q := div(n, d);
  if mod(n, d) * 2 >= d then q := q + 1; end if;
  if (num < 0) <> (den < 0) then q := -q; end if;
  return q::bigint;
end $$;

-- BEFORE INSERT/UPDATE: stamp columns.
create or replace function private.fin_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  new.updated_at := now();
  if uid is not null then
    -- A signed-in person writes as 'ui' or 'import' (CSV) only. 'mcp', 'recurring',
    -- 'migration' and 'system' are server paths (service role, no auth.uid()), and
    -- letting a client claim them would let it dodge the tax-reserve trigger, which
    -- skips 'migration' rows, and would falsify the audit trail.
    if new.source not in ('ui', 'import') then
      new.source := 'ui';
    end if;
    new.updated_by := uid;
    if tg_op = 'INSERT' then
      new.created_by := uid;
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
  elsif tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, new.updated_by);
  end if;
  return new;
end $$;

-- AFTER INSERT/UPDATE/DELETE: audit log. key_hash never reaches the log.
create or replace function private.fin_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb;
  n jsonb;
  j jsonb;
  v_actor uuid;
begin
  if tg_op in ('INSERT','UPDATE') then n := to_jsonb(new) - 'key_hash'; end if;
  if tg_op in ('UPDATE','DELETE') then o := to_jsonb(old) - 'key_hash'; end if;
  j := coalesce(n, o);
  v_actor := coalesce(
    auth.uid(),
    nullif(j ->> 'updated_by', '')::uuid,
    nullif(j ->> 'created_by', '')::uuid,
    case when tg_table_name = 'fin_api_keys' then nullif(j ->> 'user_id', '')::uuid end
  );
  insert into public.fin_audit_log (table_name, row_id, action, old, new, actor, source)
  values (
    tg_table_name,
    coalesce(nullif(j ->> 'id', ''), nullif(j ->> 'user_id', ''))::uuid,
    lower(tg_op),
    o, n, v_actor, j ->> 'source'
  );
  return null;
end $$;

-- BEFORE DELETE: nothing in finance is ever deleted, not even by service_role.
create or replace function private.fin_block_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'finance rows are never deleted (% on %): reverse or void instead', tg_op, tg_table_name
    using errcode = 'restrict_violation';
end $$;

-- BEFORE UPDATE on the audit log: append-only.
create or replace function private.fin_block_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'restrict_violation';
end $$;

-- BEFORE UPDATE on the three ledgers.
--   void   : terminal. Only stamp columns may change (an FK set-null still works).
--   posted : only status -> void, descriptive fields and stamp columns.
--   pending: freely editable (only fin_transactions has it).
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
    extra := array['description', 'category_id', 'counterparty_id', 'fin_project_id', 'attachment_path'];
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

-- BEFORE INSERT on fin_transactions: a reversal must mirror a posted, non-reversal row, once.
create or replace function private.fin_check_reversal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.fin_transactions%rowtype;
begin
  if new.reverses_id is null then return new; end if;
  select * into o from public.fin_transactions where id = new.reverses_id;
  if not found then
    raise exception 'reversal target % does not exist', new.reverses_id using errcode = 'foreign_key_violation';
  end if;
  if o.reverses_id is not null then
    raise exception 'a reversal row cannot itself be reversed' using errcode = 'restrict_violation';
  end if;
  if o.status <> 'posted' then
    raise exception 'only a posted row can be reversed (target is %)', o.status using errcode = 'restrict_violation';
  end if;
  if o.amount_minor <> new.amount_minor or o.currency <> new.currency then
    raise exception 'a reversal must repeat the original amount and currency' using errcode = 'restrict_violation';
  end if;
  if o.direction = 'transfer' then
    if new.direction <> 'transfer' or new.account_id is distinct from o.counter_account_id
       or new.counter_account_id is distinct from o.account_id then
      raise exception 'a transfer reversal must swap the accounts' using errcode = 'restrict_violation';
    end if;
  elsif new.direction = o.direction or new.direction = 'transfer' then
    raise exception 'a reversal must have the opposite direction' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;

-- AFTER INSERT/UPDATE on fin_transactions: keeps the tax reserve ledger in step.
--   * income becomes posted        -> auto_income  = round_half_up(amount_try * tax_reserve_bp / 10000)
--   * a posted `out` reversal of an `in` row (PLAN 5a) -> auto_reversal negating the original's reserve
--   * a posted row becomes void    -> auto_reversal negating the net reserve linked to that row
--     (skipped when a posted reversal already neutralised it)
-- Income = direction 'in', not itself a reversal, category not equity/transfer.
-- Rows with source='migration' (legacy history) do not seed the reserve.
create or replace function private.fin_tax_reserve_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bp int;
  v_kind text;
  v_orig public.fin_transactions%rowtype;
  v_net numeric;
  v_amt bigint;
begin
  if new.source = 'migration' then return null; end if;

  if new.status = 'posted' and (tg_op = 'INSERT' or old.status is distinct from 'posted') then
    if new.direction = 'in' and new.reverses_id is null and new.amount_try_minor is not null then
      select c.kind into v_kind from public.fin_categories c where c.id = new.category_id;
      if v_kind is null or v_kind not in ('equity', 'transfer') then
        select coalesce((select tax_reserve_bp from public.fin_settings limit 1), 2500) into v_bp;
        v_amt := private.fin_round_div(new.amount_try_minor::numeric * v_bp, 10000);
        if v_amt <> 0 and not exists (
          select 1 from public.fin_tax_reserve_ledger r
          where r.transaction_id = new.id and r.kind = 'auto_income' and r.status = 'posted'
        ) then
          insert into public.fin_tax_reserve_ledger
            (entry_date, kind, amount_minor, transaction_id, note, source, created_by, updated_by)
          values (new.occurred_on, 'auto_income', v_amt, new.id, 'auto: income reserve', 'system', new.updated_by, new.updated_by);
        end if;
      end if;
    elsif new.direction = 'out' and new.reverses_id is not null then
      select * into v_orig from public.fin_transactions where id = new.reverses_id;
      if found and v_orig.direction = 'in' then
        select coalesce(sum(r.amount_minor), 0) into v_net
        from public.fin_tax_reserve_ledger r
        where r.transaction_id = v_orig.id and r.status = 'posted' and r.kind in ('auto_income', 'auto_reversal');
        if v_net <> 0 then
          insert into public.fin_tax_reserve_ledger
            (entry_date, kind, amount_minor, transaction_id, note, source, created_by, updated_by)
          values (new.occurred_on, 'auto_reversal', -v_net::bigint, new.id, 'auto: income reversed', 'system', new.updated_by, new.updated_by);
        end if;
      end if;
    end if;
  elsif new.status = 'void' and tg_op = 'UPDATE' and old.status = 'posted' then
    if not exists (select 1 from public.fin_transactions x where x.reverses_id = new.id and x.status = 'posted') then
      select coalesce(sum(r.amount_minor), 0) into v_net
      from public.fin_tax_reserve_ledger r
      where r.transaction_id = new.id and r.status = 'posted' and r.kind in ('auto_income', 'auto_reversal');
      if v_net <> 0 then
        insert into public.fin_tax_reserve_ledger
          (entry_date, kind, amount_minor, transaction_id, note, source, created_by, updated_by)
        values ((now() at time zone 'Europe/Istanbul')::date, 'auto_reversal', -v_net::bigint, new.id,
                'auto: transaction voided', 'system', new.updated_by, new.updated_by);
      end if;
    end if;
  end if;
  return null;
end $$;

-- Only is_fin_member() is callable by clients; everything else is trigger plumbing.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname like 'fin\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
revoke all on function private.is_fin_member() from public, anon;
grant execute on function private.is_fin_member() to authenticated, service_role;

-- ------------------------------------------------------------------------
-- 4. Triggers
-- ------------------------------------------------------------------------
do $$
declare t text;
begin
  -- stamp + audit + delete-block on every business table
  foreach t in array array[
    'fin_settings','fin_accounts','fin_categories','fin_counterparties','fin_projects',
    'fin_milestones','fin_invoices','fin_transactions','fin_invoice_payments',
    'fin_recurring_rules','fin_deals','fin_partners','fin_partner_ledger','fin_tax_reserve_ledger'
  ] loop
    execute format('create trigger fin_c_stamp before insert or update on public.%I for each row execute function private.fin_stamp()', t);
    execute format('create trigger fin_z_audit after insert or update or delete on public.%I for each row execute function private.fin_audit()', t);
    execute format('create trigger fin_a_block_delete before delete on public.%I for each row execute function private.fin_block_delete()', t);
  end loop;
  -- fx rates and the audit log: no deletes either
  foreach t in array array['fin_fx_rates','fin_audit_log'] loop
    execute format('create trigger fin_a_block_delete before delete on public.%I for each row execute function private.fin_block_delete()', t);
  end loop;
  -- members and api keys are audited. They are not delete-blocked: both cascade from
  -- auth.users, and a person who leaves has to be removable. No client can delete them
  -- (no DELETE policy, no grant).
  foreach t in array array['fin_members','fin_api_keys'] loop
    execute format('create trigger fin_z_audit after insert or update or delete on public.%I for each row execute function private.fin_audit()', t);
  end loop;
end $$;

create trigger fin_a_block_update before update on public.fin_audit_log
  for each row execute function private.fin_block_update();

create trigger fin_b_guard before update on public.fin_transactions
  for each row execute function private.fin_guard_immutable();
create trigger fin_b_guard before update on public.fin_partner_ledger
  for each row execute function private.fin_guard_immutable();
create trigger fin_b_guard before update on public.fin_tax_reserve_ledger
  for each row execute function private.fin_guard_immutable();
create trigger fin_b_reversal_check before insert on public.fin_transactions
  for each row execute function private.fin_check_reversal();
create trigger fin_y_reserve_sync after insert or update on public.fin_transactions
  for each row execute function private.fin_tax_reserve_sync();

-- ------------------------------------------------------------------------
-- 5. Row level security: fin_members only. Admins get nothing.
-- ------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'fin\_%' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  foreach t in array array[
    'fin_settings','fin_accounts','fin_categories','fin_counterparties','fin_projects',
    'fin_milestones','fin_invoices','fin_transactions','fin_invoice_payments',
    'fin_recurring_rules','fin_deals','fin_partners','fin_partner_ledger','fin_tax_reserve_ledger',
    'fin_fx_rates'
  ] loop
    execute format('create policy fin_member_select on public.%I for select to authenticated using (private.is_fin_member())', t);
    execute format('create policy fin_member_insert on public.%I for insert to authenticated with check (private.is_fin_member())', t);
    execute format('create policy fin_member_update on public.%I for update to authenticated using (private.is_fin_member()) with check (private.is_fin_member())', t);
  end loop;
end $$;

create policy fin_member_select on public.fin_members
  for select to authenticated using (private.is_fin_member());
create policy fin_member_select on public.fin_audit_log
  for select to authenticated using (private.is_fin_member());
create policy fin_member_select on public.fin_api_keys
  for select to authenticated using (private.is_fin_member());
create policy fin_member_insert on public.fin_api_keys
  for insert to authenticated with check (private.is_fin_member() and user_id = auth.uid());
create policy fin_member_update on public.fin_api_keys
  for update to authenticated
  using (private.is_fin_member() and user_id = auth.uid())
  with check (private.is_fin_member() and user_id = auth.uid());

-- ------------------------------------------------------------------------
-- 6. Grants: explicit, no DELETE for clients
-- ------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'fin\_%' loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select, insert, update on
  public.fin_settings, public.fin_accounts, public.fin_categories, public.fin_counterparties,
  public.fin_projects, public.fin_milestones, public.fin_invoices, public.fin_transactions,
  public.fin_invoice_payments, public.fin_recurring_rules, public.fin_deals, public.fin_partners,
  public.fin_partner_ledger, public.fin_tax_reserve_ledger, public.fin_fx_rates, public.fin_api_keys
  to authenticated;
grant select on public.fin_members, public.fin_audit_log to authenticated;
grant usage, select on sequence public.fin_audit_log_id_seq to service_role;

-- ------------------------------------------------------------------------
-- 7. Storage: private bucket for receipts and invoice PDFs
-- ------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('finance', 'finance', false)
on conflict (id) do nothing;

create policy finance_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'finance' and private.is_fin_member());
create policy finance_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'finance' and private.is_fin_member());
create policy finance_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'finance' and private.is_fin_member())
  with check (bucket_id = 'finance' and private.is_fin_member());

-- ------------------------------------------------------------------------
-- 8. Assertions: fail the migration if the access model is not what we claim
-- ------------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from pg_tables t
  join pg_class c on c.relname = t.tablename and c.relnamespace = 'public'::regnamespace
  where t.schemaname = 'public' and t.tablename like 'fin\_%' and not c.relrowsecurity;
  if n > 0 then raise exception 'finance assertion: % fin_ table(s) without RLS', n; end if;

  select count(*) into n from pg_policies
  where (tablename like 'fin\_%' or policyname like 'finance\_%')
    and (coalesce(qual, '') ~ 'is_admin|is_member\(|is_member\s' or coalesce(with_check, '') ~ 'is_admin|is_member\(|is_member\s');
  if n > 0 then raise exception 'finance assertion: % policy(ies) reference is_admin/is_member', n; end if;

  select count(*) into n from pg_policies
  where (tablename like 'fin\_%' or policyname like 'finance\_%') and cmd in ('DELETE', 'ALL');
  if n > 0 then raise exception 'finance assertion: % DELETE/ALL policy(ies) on fin_ tables', n; end if;

  select count(*) into n from information_schema.role_table_grants
  where table_schema = 'public' and table_name like 'fin\_%'
    and grantee in ('anon', 'authenticated', 'PUBLIC') and privilege_type in ('DELETE', 'TRUNCATE');
  if n > 0 then raise exception 'finance assertion: % client DELETE/TRUNCATE grant(s)', n; end if;

  select count(*) into n from information_schema.role_table_grants
  where table_schema = 'public' and table_name like 'fin\_%' and grantee in ('anon', 'PUBLIC');
  if n > 0 then raise exception 'finance assertion: anon/public has grants on fin_ tables'; end if;

  select count(*) into n from pg_tables t
  where t.schemaname = 'public' and t.tablename like 'fin\_%'
    and t.tablename not in ('fin_members', 'fin_api_keys')
    and not exists (select 1 from pg_trigger g
                    where g.tgrelid = ('public.' || t.tablename)::regclass and g.tgname = 'fin_a_block_delete');
  if n > 0 then raise exception 'finance assertion: % table(s) without the delete-block trigger', n; end if;
end $$;

commit;
