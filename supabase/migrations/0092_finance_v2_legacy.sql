-- 0092: copy the legacy finance data (transactions, recurring_items, fx_rates)
-- into the Finance v2 tables (docs/finance-v2/PLAN.md section 4).
--
-- Non-destructive: the old tables are only read. Idempotent: every inserted row
-- carries a legacy_*_id (unique) or is matched by name, so re-running is a no-op.
-- Showcase rows (is_demo = true) are skipped.
--
-- Verification is part of the migration: per month x currency x direction, row
-- counts and amount sums must match exactly, or the migration RAISEs and rolls
-- back. The same comparison is available afterwards as
-- private.fin_legacy_verification().
--
-- FX: legacy rows carry no historical rate. Foreign-currency rows get today's
-- hand-typed fx_rates.rate_to_try, flagged fx_source='legacy_manual' (or
-- 'missing' when there is no rate). Rows written here use source='migration',
-- which the tax-reserve trigger deliberately ignores: years of history should
-- not silently load the reserve. Add a manual reserve entry if you want one.

begin;

-- ------------------------------------------------------------------------
-- Helpers
-- ------------------------------------------------------------------------
-- Last day of month clamp, same rule as nextBillingOn() in lib/finance.ts.
create or replace function private.fin_legacy_on_day(y int, m int, d int)
returns date
language sql
immutable
set search_path = ''
as $$
  select least(
    make_date(y, m, 1) + (d - 1),
    (make_date(y, m, 1) + interval '1 month' - interval '1 day')::date
  )
$$;

create or replace function private.fin_legacy_next_date(cadence text, started_on date, billing_day int, today date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  d int := coalesce(billing_day, extract(day from started_on)::int);
  from_d date := greatest(today, started_on);
  y int := extract(year from from_d)::int;
  m int := extract(month from from_d)::int;
  bm int := extract(month from started_on)::int;
  cand date;
begin
  if cadence = 'yearly' then
    cand := private.fin_legacy_on_day(y, bm, d);
    if cand >= from_d then return cand; end if;
    return private.fin_legacy_on_day(y + 1, bm, d);
  end if;
  cand := private.fin_legacy_on_day(y, m, d);
  if cand >= from_d then return cand; end if;
  if m = 12 then return private.fin_legacy_on_day(y + 1, 1, d); end if;
  return private.fin_legacy_on_day(y, m + 1, d);
end $$;

-- ------------------------------------------------------------------------
-- 1. Legacy accounts (one per currency)
-- ------------------------------------------------------------------------
insert into public.fin_accounts (name, kind, currency, notes, source)
select 'Legacy ledger ' || c, 'other', c,
       'Holds the transactions migrated from the old Finance tab. Rename or split as needed.', 'migration'
from unnest(array['TRY', 'USD', 'EUR']) as c
where not exists (select 1 from public.fin_accounts a where a.name = 'Legacy ledger ' || c and a.currency = c);

-- ------------------------------------------------------------------------
-- 2. Categories the migration needs (0093 reuses the same slugs)
-- ------------------------------------------------------------------------
insert into public.fin_categories (name, kind, slug, sort_order, source) values
  ('Marketing', 'expense', 'marketing', 50, 'migration'),
  ('Uncategorised income', 'income', 'uncategorised-income', 90, 'migration'),
  ('Uncategorised expense', 'expense', 'uncategorised-expense', 190, 'migration')
on conflict (slug) do nothing;

-- ------------------------------------------------------------------------
-- 3. Counterparties from the free-text client / counterparty columns
-- ------------------------------------------------------------------------
insert into public.fin_counterparties (name, type, source)
select n.name, n.type, 'migration'
from (
select (array_agg(g.name order by g.d desc, g.name))[1] as name,
       case when bool_or(g.dir = 'in') and bool_or(g.dir = 'out') then 'both'
            when bool_or(g.dir = 'out') then 'vendor'
            else 'client' end as type
from (
  select btrim(t.client) as name, case t.type when 'income' then 'in' else 'out' end as dir, t.occurred_on as d
  from public.transactions t
  where not t.is_demo and nullif(btrim(t.client), '') is not null
  union all
  select btrim(r.counterparty), case r.type when 'income' then 'in' else 'out' end, r.started_on
  from public.recurring_items r
  where not r.is_demo and nullif(btrim(r.counterparty), '') is not null
) g
group by lower(g.name)
) n
where not exists (select 1 from public.fin_counterparties c where lower(c.name) = lower(n.name));

-- ------------------------------------------------------------------------
-- 4. Projects: one fin_projects row per referenced projects row
-- ------------------------------------------------------------------------
insert into public.fin_projects (name, project_id, source)
select p.name, p.id, 'migration'
from public.projects p
where p.id in (select t.project_id from public.transactions t where not t.is_demo and t.project_id is not null)
  and not exists (select 1 from public.fin_projects f where f.project_id = p.id);

-- ------------------------------------------------------------------------
-- 5. Transactions
-- ------------------------------------------------------------------------
insert into public.fin_transactions (
  occurred_on, direction, account_id, amount_minor, currency,
  fx_rate, fx_rate_date, fx_source, amount_try_minor,
  category_id, counterparty_id, fin_project_id, description, status,
  legacy_transaction_id, created_at, created_by, updated_by, source
)
select
  t.occurred_on,
  case t.type when 'income' then 'in' else 'out' end,
  (select a.id from public.fin_accounts a where a.name = 'Legacy ledger ' || t.currency and a.currency = t.currency limit 1),
  m.minor,
  t.currency,
  case when t.currency = 'TRY' then 1.000000 else fx.rate_to_try end,
  case when t.currency = 'TRY' then t.occurred_on end,
  case when t.currency = 'TRY' then 'identity'
       when fx.rate_to_try is not null then 'legacy_manual'
       else 'missing' end,
  case when t.currency = 'TRY' then m.minor
       when fx.rate_to_try is not null then private.fin_round_div(m.minor::numeric * round(fx.rate_to_try * 10000), 10000)
  end,
  (select c.id from public.fin_categories c where c.slug =
     case when t.category = 'marketing' then 'marketing'
          when t.type = 'income' then 'uncategorised-income'
          else 'uncategorised-expense' end),
  (select c.id from public.fin_counterparties c where lower(c.name) = lower(btrim(t.client)) limit 1),
  (select f.id from public.fin_projects f where f.project_id = t.project_id limit 1),
  t.notes,
  case t.status when 'paid' then 'posted' else 'pending' end,
  t.id,
  t.created_at,
  t.created_by,
  t.created_by,
  'migration'
from public.transactions t
cross join lateral (select round(t.amount * 100)::bigint as minor) m
left join public.fx_rates fx on fx.currency = t.currency
where not t.is_demo
  and not exists (select 1 from public.fin_transactions x where x.legacy_transaction_id = t.id);

-- ------------------------------------------------------------------------
-- 6. Recurring items -> recurring rules
-- ------------------------------------------------------------------------
insert into public.fin_recurring_rules (
  description, direction, amount_minor, currency, interval, interval_months, anchor_day,
  next_date, end_date, counterparty_id, auto_post, active, notes, legacy_recurring_item_id,
  created_at, created_by, updated_by, source
)
select
  r.name,
  case r.type when 'income' then 'in' else 'out' end,
  round(r.amount * 100)::bigint,
  r.currency,
  r.cadence,
  case r.cadence when 'yearly' then 12 else 1 end,
  coalesce(r.billing_day, extract(day from r.started_on)::int),
  private.fin_legacy_next_date(r.cadence, r.started_on, r.billing_day, (now() at time zone 'Europe/Istanbul')::date),
  r.canceled_on,
  (select c.id from public.fin_counterparties c where lower(c.name) = lower(btrim(r.counterparty)) limit 1),
  false,
  r.canceled_on is null or r.canceled_on > (now() at time zone 'Europe/Istanbul')::date,
  r.notes,
  r.id,
  r.created_at,
  r.created_by,
  r.created_by,
  'migration'
from public.recurring_items r
where not r.is_demo
  and not exists (select 1 from public.fin_recurring_rules x where x.legacy_recurring_item_id = r.id);

-- ------------------------------------------------------------------------
-- 7. Verification
-- ------------------------------------------------------------------------
create or replace function private.fin_legacy_verification()
returns table (
  month text, currency text, direction text,
  legacy_count bigint, legacy_minor numeric, v2_count bigint, v2_minor numeric, ok boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select to_char(t.occurred_on, 'YYYY-MM') as month, t.currency,
           case t.type when 'income' then 'in' else 'out' end as direction,
           count(*) as n, sum(round(t.amount * 100)) as minor
    from public.transactions t where not t.is_demo
    group by 1, 2, 3
  ), v as (
    select to_char(x.occurred_on, 'YYYY-MM') as month, x.currency, x.direction,
           count(*) as n, sum(x.amount_minor) as minor
    from public.fin_transactions x where x.legacy_transaction_id is not null
    group by 1, 2, 3
  )
  select coalesce(l.month, v.month), coalesce(l.currency, v.currency), coalesce(l.direction, v.direction),
         coalesce(l.n, 0), coalesce(l.minor, 0), coalesce(v.n, 0), coalesce(v.minor, 0),
         coalesce(l.n, 0) = coalesce(v.n, 0) and coalesce(l.minor, 0) = coalesce(v.minor, 0)
  from l full outer join v on l.month = v.month and l.currency = v.currency and l.direction = v.direction
  order by 1, 2, 3
$$;
revoke all on function private.fin_legacy_verification() from public, anon, authenticated;
grant execute on function private.fin_legacy_verification() to service_role;

do $$
declare bad int;
begin
  select count(*) into bad from private.fin_legacy_verification() where not ok;
  if bad > 0 then
    raise exception 'finance legacy migration: % month/currency/direction bucket(s) do not match; see private.fin_legacy_verification()', bad;
  end if;
end $$;

commit;
