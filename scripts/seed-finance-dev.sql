-- DEV ONLY. Realistic FAKE finance data for a local or throwaway database.
-- NEVER run this against production or any hosted Supabase project.
-- It needs migrations 0091-0093 applied first. Not idempotent: run it once.
--
-- Amounts are minor units (kurus / cents). USD invoice KS-2026-001 is dated
-- 2026-10-10 at 33.00; its part payment is dated 2026-11-10 at 34.00.

begin;

insert into public.fin_accounts (id, name, kind, currency, opening_balance_minor, opening_date, source) values
  ('d0000000-0000-0000-0000-000000000001', 'Garanti TRY', 'bank', 'TRY', 25000000, '2026-01-01', 'system'),
  ('d0000000-0000-0000-0000-000000000002', 'Wise USD', 'provider', 'USD', 800000, '2026-01-01', 'system'),
  ('d0000000-0000-0000-0000-000000000003', 'Cash box', 'cash', 'TRY', 500000, '2026-01-01', 'system');

insert into public.fin_counterparties (id, name, type, default_currency, email, source) values
  ('d1000000-0000-0000-0000-000000000001', 'Bosphorus Padel Club', 'client', 'TRY', 'billing@bosphorus-padel.example', 'system'),
  ('d1000000-0000-0000-0000-000000000002', 'Nordlicht GmbH', 'client', 'USD', 'ap@nordlicht.example', 'system'),
  ('d1000000-0000-0000-0000-000000000003', 'Figma Inc', 'vendor', 'USD', null, 'system'),
  ('d1000000-0000-0000-0000-000000000004', 'Ayse Freelance Design', 'vendor', 'TRY', null, 'system');

insert into public.fin_fx_rates (rate_date, currency, forex_buying, forex_selling) values
  ('2026-10-10', 'USD', 33.000000, 33.080000),
  ('2026-11-10', 'USD', 34.000000, 34.090000),
  ('2026-12-15', 'USD', 34.600000, 34.690000);

insert into public.fin_projects (id, name, counterparty_id, contract_value_minor, currency, start_date, status, billing_model, hours, source) values
  ('d2000000-0000-0000-0000-000000000001', 'Court booking app', 'd1000000-0000-0000-0000-000000000001', 36000000, 'TRY', '2026-08-01', 'active', 'milestone', 420, 'system'),
  ('d2000000-0000-0000-0000-000000000002', 'Nordlicht dashboard', 'd1000000-0000-0000-0000-000000000002', 1000000, 'USD', '2026-09-15', 'active', 'fixed', 210, 'system');

insert into public.fin_milestones (fin_project_id, name, amount_minor, currency, due_date, status, sort_order, source) values
  ('d2000000-0000-0000-0000-000000000001', 'Design sign-off', 9000000, 'TRY', '2026-09-30', 'paid', 1, 'system'),
  ('d2000000-0000-0000-0000-000000000001', 'Beta release', 12000000, 'TRY', '2026-11-30', 'invoiced', 2, 'system'),
  ('d2000000-0000-0000-0000-000000000001', 'Launch', 15000000, 'TRY', '2027-01-31', 'planned', 3, 'system');

-- Invoices: a USD invoice partly paid (with kur farki), a TRY invoice that is
-- overdue, one paid in full, one draft.
insert into public.fin_invoices (id, internal_number, official_number, counterparty_id, fin_project_id, issue_date, due_date, currency,
  net_minor, kdv_bp, kdv_minor, gross_minor, fx_rate, fx_rate_date, fx_source, gross_try_minor, status, source) values
  ('d3000000-0000-0000-0000-000000000001', 'KS-2026-001', 'GIB2026000000101', 'd1000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002',
   '2026-10-10', '2026-11-09', 'USD', 500000, 2000, 100000, 600000, 33.000000, '2026-10-10', 'tcmb', 19800000, 'partially_paid', 'system'),
  ('d3000000-0000-0000-0000-000000000002', 'KS-2026-002', 'GIB2026000000102', 'd1000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001',
   '2026-09-30', '2026-10-30', 'TRY', 9000000, 2000, 1800000, 10800000, 1.000000, '2026-09-30', 'identity', 10800000, 'paid', 'system'),
  ('d3000000-0000-0000-0000-000000000003', 'KS-2026-003', null, 'd1000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001',
   '2026-11-01', '2026-11-20', 'TRY', 12000000, 2000, 2400000, 14400000, 1.000000, '2026-11-01', 'identity', 14400000, 'overdue', 'system'),
  ('d3000000-0000-0000-0000-000000000004', 'KS-2026-004', null, 'd1000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002',
   '2026-12-10', '2027-01-09', 'USD', 250000, 2000, 50000, 300000, null, null, null, null, 'draft', 'system');

update public.fin_milestones set invoice_id = 'd3000000-0000-0000-0000-000000000003' where name = 'Beta release';

-- Payments received (income, category Client projects).
insert into public.fin_transactions (id, occurred_on, direction, account_id, amount_minor, currency, fx_rate, fx_rate_date, fx_source, amount_try_minor,
  category_id, counterparty_id, fin_project_id, description, status, source)
select v.id::uuid, v.occurred_on::date, 'in', v.account_id::uuid, v.amount_minor, v.currency, v.fx_rate, v.occurred_on::date, v.fx_source, v.amount_try_minor,
  (select id from public.fin_categories where slug = 'client-projects'), v.cp::uuid, v.pr::uuid, v.descr, 'posted', 'system'
from (values
  ('d4000000-0000-0000-0000-000000000001', '2026-10-05', 'd0000000-0000-0000-0000-000000000001', 10800000::bigint, 'TRY', 1.000000, 'identity', 10800000::bigint,
   'd1000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'KS-2026-002 paid in full'),
  ('d4000000-0000-0000-0000-000000000002', '2026-11-10', 'd0000000-0000-0000-0000-000000000002', 350000::bigint, 'USD', 34.000000, 'tcmb', 11900000::bigint,
   'd1000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'KS-2026-001 part payment')
) as v(id, occurred_on, account_id, amount_minor, currency, fx_rate, fx_source, amount_try_minor, cp, pr, descr);

-- Partial payment: 3,500.00 of 6,000.00 USD. Invoice rate 33.00, payment rate 34.00:
-- kur farki = 350000 * (34 - 33) = 350000 kurus (3,500.00 TRY gain).
insert into public.fin_invoice_payments (invoice_id, transaction_id, amount_minor, invoice_fx_rate, payment_fx_rate, kur_farki_try_minor, source) values
  ('d3000000-0000-0000-0000-000000000002', 'd4000000-0000-0000-0000-000000000001', 10800000, 1.000000, 1.000000, 0, 'system'),
  ('d3000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000002', 350000, 33.000000, 34.000000, 350000, 'system');

-- Expenses
insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency, fx_rate, fx_rate_date, fx_source, amount_try_minor,
  category_id, counterparty_id, description, status, source)
select v.occurred_on::date, 'out', v.account_id::uuid, v.amount_minor, v.currency, v.fx_rate, v.occurred_on::date, v.fx_source, v.amount_try_minor,
  (select id from public.fin_categories where slug = v.slug), v.cp::uuid, v.descr, v.status, 'system'
from (values
  ('2026-11-01', 'd0000000-0000-0000-0000-000000000001', 1700000::bigint, 'TRY', 1.000000, 'identity', 1700000::bigint, 'company-running-costs', null, 'November running costs', 'posted'),
  ('2026-11-03', 'd0000000-0000-0000-0000-000000000002', 12000::bigint, 'USD', 34.000000, 'tcmb', 408000::bigint, 'claude', null, 'Claude subscription', 'posted'),
  ('2026-11-05', 'd0000000-0000-0000-0000-000000000002', 1500::bigint, 'USD', 34.000000, 'tcmb', 51000::bigint, 'software-tools', 'd1000000-0000-0000-0000-000000000003', 'Figma seat', 'posted'),
  ('2026-11-20', 'd0000000-0000-0000-0000-000000000001', 1500000::bigint, 'TRY', 1.000000, 'identity', 1500000::bigint, 'contractors', 'd1000000-0000-0000-0000-000000000004', 'Logo and icon set', 'posted'),
  ('2026-12-01', 'd0000000-0000-0000-0000-000000000001', 1700000::bigint, 'TRY', 1.000000, 'identity', 1700000::bigint, 'company-running-costs', null, 'December running costs (awaiting confirmation)', 'pending')
) as v(occurred_on, account_id, amount_minor, currency, fx_rate, fx_source, amount_try_minor, slug, cp, descr, status);

-- Transfer: cash from the TRY bank to the cash box.
insert into public.fin_transactions (occurred_on, direction, account_id, counter_account_id, amount_minor, currency, fx_rate, fx_source, amount_try_minor,
  category_id, description, source)
values ('2026-11-15', 'transfer', 'd0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000003', 200000, 'TRY', 1, 'identity', 200000,
  (select id from public.fin_categories where slug = 'internal-transfer'), 'ATM withdrawal', 'system');

-- Deals
insert into public.fin_deals (counterparty_id, title, amount_minor, currency, probability, expected_close_date, payment_schedule, stage, source) values
  ('d1000000-0000-0000-0000-000000000001', 'Club loyalty app', 24000000, 'TRY', 60, '2027-01-15',
   '[{"date":"2027-02-01","amount_minor":12000000},{"date":"2027-04-01","amount_minor":12000000}]', 'negotiation', 'system'),
  ('d1000000-0000-0000-0000-000000000002', 'Nordlicht phase 2', 800000, 'USD', 80, '2026-12-30',
   '[{"date":"2027-01-20","amount_minor":800000}]', 'proposal', 'system'),
  (null, 'Inbound lead: webshop', 5000000, 'TRY', 20, '2027-02-28', '[]', 'lead', 'system');

-- Partner ledger (TRY minor, + = the company owes the partner more)
insert into public.fin_partner_ledger (partner_id, entry_date, kind, amount_minor, note, source)
select p.id, v.d::date, v.k, v.a, v.n, 'system'
from (select id, row_number() over (order by created_at, id) as rn from public.fin_partners) p
join (values
  (1, '2026-01-02', 'capital_in', 5000000::bigint, 'Initial capital'),
  (2, '2026-01-02', 'capital_in', 5000000::bigint, 'Initial capital'),
  (1, '2026-11-30', 'draw', -2000000::bigint, 'November draw'),
  (2, '2026-11-30', 'draw', -1500000::bigint, 'November draw')
) as v(rn, d, k, a, n) on v.rn = p.rn;

-- A dev API key (the hash is a placeholder, not a usable key).
insert into public.fin_api_keys (user_id, name, key_prefix, key_hash, scopes)
select user_id, 'Dev key (fake)', 'fk_dev_0000', 'dev-only-placeholder-hash', '{finance:read}' from public.fin_members limit 1;

commit;
