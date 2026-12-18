-- 0093: Finance v2 seed data (docs/finance-v2/PLAN.md section 4). Idempotent.
--
--   * the settings row
--   * the category tree (stable slugs; 0092 creates three of them first)
--   * fin_members = people with an explicit 'management' section membership.
--     No emails are hard-coded. CONFIRM THE LIST before using Finance v2.
--   * two placeholder fin_partners at 50/50 (flagged "placeholder split - confirm")
--   * the four fixed-cost recurring rules from the brief

begin;

insert into public.fin_settings (singleton, source)
values (true, 'system')
on conflict (singleton) do nothing;

-- ------------------------------------------------------------------------
-- Categories
-- ------------------------------------------------------------------------
insert into public.fin_categories (name, kind, slug, sort_order, source) values
  ('Client projects',           'income',   'client-projects',        10, 'system'),
  ('Retainers',                 'income',   'retainers',              20, 'system'),
  ('Other income',              'income',   'other-income',           30, 'system'),
  ('Uncategorised income',      'income',   'uncategorised-income',   90, 'system'),
  ('Software & tools',          'expense',  'software-tools',        110, 'system'),
  ('Hosting & infrastructure',  'expense',  'hosting-infrastructure',120, 'system'),
  ('AI credits',                'expense',  'ai-credits',            130, 'system'),
  ('Ads spend',                 'expense',  'ads-spend',             140, 'system'),
  ('Marketing',                 'expense',  'marketing',             150, 'system'),
  ('Contractors',               'expense',  'contractors',           160, 'system'),
  ('Company running costs',     'expense',  'company-running-costs', 170, 'system'),
  ('Taxes',                     'expense',  'taxes',                 180, 'system'),
  ('Bank fees',                 'expense',  'bank-fees',             185, 'system'),
  ('Uncategorised expense',     'expense',  'uncategorised-expense', 190, 'system'),
  ('Partner draws',             'equity',   'partner-draws',         210, 'system'),
  ('Partner capital',           'equity',   'partner-capital',       220, 'system'),
  ('Internal transfer',         'transfer', 'internal-transfer',     310, 'system')
on conflict (slug) do nothing;

insert into public.fin_categories (name, kind, slug, parent_id, sort_order, source)
select c.name, 'expense', c.slug, p.id, c.sort_order, 'system'
from (values
  ('Claude',           'claude',           1),
  ('Vercel',           'vercel',           2),
  ('Apple Developer',  'apple-developer',  3)
) as c(name, slug, sort_order)
cross join (select id from public.fin_categories where slug = 'software-tools') p
on conflict (slug) do nothing;

-- ------------------------------------------------------------------------
-- Members: explicit 'management' section members only (admins are NOT included)
-- ------------------------------------------------------------------------
insert into public.fin_members (user_id, role)
select u.id, 'owner'
from public.section_memberships m
join auth.users u on u.id = m.user_id
where m.section = 'management'
on conflict (user_id) do nothing;

-- ------------------------------------------------------------------------
-- Partners: placeholder 50/50 split between the first two members
-- ------------------------------------------------------------------------
insert into public.fin_partners (name, profile_id, profit_share_bp, notes, source)
select coalesce(nullif(btrim(p.full_name), ''), p.email), p.id, 5000, 'placeholder split — confirm', 'system'
from (
  select m.user_id
  from public.fin_members m
  join public.section_memberships s on s.user_id = m.user_id and s.section = 'management'
  order by s.created_at, m.user_id
  limit 2
) first_two
join public.profiles p on p.id = first_two.user_id
where not exists (select 1 from public.fin_partners x where x.profile_id = p.id);

-- ------------------------------------------------------------------------
-- Fixed costs. next_date = the next occurrence from today (Istanbul).
-- ------------------------------------------------------------------------
with today as (select (now() at time zone 'Europe/Istanbul')::date as d),
next_first as (
  select case when extract(day from d) = 1 then d
              else (date_trunc('month', d) + interval '1 month')::date end as nd
  from today
)
insert into public.fin_recurring_rules
  (description, direction, amount_minor, currency, interval, interval_months, anchor_day,
   next_date, category_id, notes, needs_verification, source)
select r.description, 'out', r.amount_minor, r.currency, r.interval, r.interval_months, 1,
       (select nd from next_first),
       (select id from public.fin_categories where slug = r.slug),
       r.notes, r.needs_verification, 'system'
from (values
  ('Şahıs şirketi running costs (accountant, Bağ-Kur, etc.)', 1700000::bigint, 'TRY', 'monthly', 1,
   'company-running-costs', 'Breakdown to be confirmed with the co-founder.', false),
  ('Claude subscription', 12000::bigint, 'USD', 'monthly', 1,
   'claude', null, false),
  ('Vercel', 2000::bigint, 'USD', 'monthly', 1,
   'vercel', null, false),
  ('Apple Developer Program', 65000::bigint, 'TRY', 'yearly', 12,
   'apple-developer', 'Amount to verify. Renewal date unknown: next_date is a placeholder, set the real renewal day.', true)
) as r(description, amount_minor, currency, interval, interval_months, slug, notes, needs_verification)
where not exists (
  select 1 from public.fin_recurring_rules x where x.description = r.description and x.legacy_recurring_item_id is null
);

commit;
