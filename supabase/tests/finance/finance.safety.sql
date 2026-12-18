-- Safety tests for 0091-0093 (Finance v2).
-- Run with: npm run test:finance-db   (scripts/test-finance-db.sh)
--
-- Every behavioural test runs in its own transaction and rolls back. A failing
-- test raises an exception naming what broke.

\set ON_ERROR_STOP 1
\set parsa 08282e94-5b20-4d81-8561-8679ea08427f
\set majed 3083a007-dfd5-40f0-b260-6f3d1f93eb01
\set admin 99999999-9999-9999-9999-999999999999
\set sam 11111111-1111-1111-1111-111111111111

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

create or replace function pg_temp.act_as(uid text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid, true);
end $$;

create or replace function pg_temp.act_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'service_role', true);
end $$;

-- Runs a statement, returns its SQLSTATE or 'none' when it succeeded.
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'none';
exception when others then
  return sqlstate;
end $$;

-- Inserts a transaction as the current role and returns its id.
create or replace function pg_temp.tx(acct uuid, dir text, amt bigint, st text default 'posted',
                                      cat uuid default null, rev uuid default null,
                                      src text default 'ui') returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency, fx_rate, fx_source,
                                       amount_try_minor, status, category_id, reverses_id, source)
  values ('2026-12-01', dir, acct, amt, 'TRY', 1, 'identity', amt, st, cat, rev, src)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Setup (committed, as postgres): at least one row in every fin_ table, so a
-- "zero rows" result for outsiders is meaningful.
-- ---------------------------------------------------------------------------
select id as acct from public.fin_accounts where name = 'Legacy ledger TRY' \gset
select id as cat_income from public.fin_categories where slug = 'client-projects' \gset
select id as cat_equity from public.fin_categories where slug = 'partner-capital' \gset
select id as partner from public.fin_partners order by created_at, id limit 1 \gset

insert into public.fin_invoices (id, internal_number, issue_date, currency, net_minor, kdv_bp, kdv_minor, gross_minor, status, source)
values ('f1000000-0000-0000-0000-000000000001', 'INV-TEST-1', '2026-12-01', 'TRY', 100000, 2000, 20000, 120000, 'sent', 'system');
insert into public.fin_milestones (fin_project_id, name, source)
select id, 'Kickoff', 'system' from public.fin_projects limit 1;
insert into public.fin_deals (title, source) values ('Test deal', 'system');
insert into public.fin_partner_ledger (partner_id, entry_date, kind, amount_minor, source)
values (:'partner', '2026-12-01', 'capital_in', 100000, 'system');
insert into public.fin_tax_reserve_ledger (entry_date, kind, amount_minor, source)
values ('2026-12-01', 'manual', 1000, 'system');
insert into public.fin_fx_rates (rate_date, currency, forex_buying, forex_selling)
values ('2026-12-01', 'USD', 42.5, 42.6);
insert into public.fin_api_keys (user_id, name, key_prefix, key_hash, scopes)
values (:'parsa', 'Setup key', 'fk_live_abcd', 'setup-hash-000', '{finance:read}');
insert into public.fin_invoice_payments (invoice_id, transaction_id, amount_minor, source)
select 'f1000000-0000-0000-0000-000000000001', id, 1000, 'system' from public.fin_transactions where legacy_transaction_id is not null limit 1;
insert into public.fin_review_flags (record_table, record_id, kind, note, source)
select 'fin_transactions', id, 'other', 'Setup flag', 'system' from public.fin_transactions order by id limit 1
on conflict (record_table, record_id, kind) do nothing;

-- 1. A signed-in non-member sees nothing and can write nothing.
begin;
select pg_temp.act_as(:'sam');
do $$
declare t text; n bigint; e text; seen int := 0;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'fin\_%' order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'FAILED: non-member read % row(s) from %', n, t; end if;
    e := pg_temp.err(format('insert into public.%I default values', t));
    if e <> '42501' then raise exception 'FAILED: non-member insert into % gave sqlstate % (want 42501)', t, e; end if;
    seen := seen + 1;
  end loop;
  raise notice 'ok: non-member: zero rows and no insert on any of % fin_ tables', seen;
end $$;
select pg_temp.check(pg_temp.err('update public.fin_settings set base_currency = ''USD''') = 'none'
  and not exists (select 1 from public.fin_settings), 'non-member: update touches nothing');
rollback;
begin;
select pg_temp.act_as(:'sam');
select pg_temp.check(pg_temp.err('insert into storage.objects (bucket_id, name) values (''finance'', ''x/receipt.pdf'')') = '42501',
  'non-member: cannot write to the finance storage bucket');
rollback;

-- 2. A global admin who is not a fin_member gets nothing either.
begin;
select pg_temp.act_as(:'admin');
select pg_temp.check(private.is_admin(), 'admin fixture really is an admin');
do $$
declare t text; n bigint; e text; seen int := 0;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'fin\_%' order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'FAILED: admin read % row(s) from %', n, t; end if;
    e := pg_temp.err(format('insert into public.%I default values', t));
    if e <> '42501' then raise exception 'FAILED: admin insert into % gave sqlstate % (want 42501)', t, e; end if;
    seen := seen + 1;
  end loop;
  raise notice 'ok: admin non-member: zero rows and no insert on any of % fin_ tables', seen;
end $$;
select pg_temp.check(not private.is_fin_member(), 'admin non-member: is_fin_member() is false');
rollback;

-- 3. A member can read and insert.
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.check(private.is_fin_member(), 'member: is_fin_member() is true');
do $$
declare t text; e text; n bigint; empty text := '';
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'fin\_%' order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    if n = 0 then empty := empty || t || ' '; end if;
    e := pg_temp.err(format('insert into public.%I default values', t));
    if t in ('fin_members', 'fin_audit_log') then
      if e <> '42501' then raise exception 'FAILED: member insert into read-only % gave % (want 42501)', t, e; end if;
    elsif e = '42501' and t <> 'fin_api_keys' then
      raise exception 'FAILED: member blocked from inserting into %', t;
    end if;
  end loop;
  if empty <> '' then raise exception 'FAILED: member sees no rows in: %', empty; end if;
  raise notice 'ok: member reads every fin_ table and may insert (members/audit stay read-only)';
end $$;
select pg_temp.check(
  (select count(*) from public.fin_transactions) = (select count(*) from public.transactions where not is_demo) + 0,
  'member: reads the migrated ledger');
insert into public.fin_accounts (name, currency) values ('Member made', 'TRY');
select pg_temp.check((select count(*) from public.fin_accounts where name = 'Member made') = 1, 'member: insert works');
rollback;

-- 4. Nothing is ever deleted.
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.check(pg_temp.err('delete from public.fin_transactions') = '42501', 'member: delete is refused (no grant)');
select pg_temp.check(pg_temp.err('delete from public.fin_accounts') = '42501', 'member: delete on accounts is refused');
select pg_temp.check(pg_temp.err('truncate public.fin_transactions') = '42501', 'member: truncate is refused');
rollback;
begin;
select pg_temp.act_service();
select pg_temp.check(pg_temp.err('delete from public.fin_transactions') = '23001', 'service_role: delete on fin_transactions blocked by trigger');
select pg_temp.check(pg_temp.err('delete from public.fin_partner_ledger') = '23001', 'service_role: delete on partner ledger blocked by trigger');
select pg_temp.check(pg_temp.err('delete from public.fin_tax_reserve_ledger') = '23001', 'service_role: delete on tax reserve ledger blocked by trigger');
select pg_temp.check(pg_temp.err('delete from public.fin_accounts') = '23001', 'service_role: delete on accounts blocked by trigger');
select pg_temp.check(pg_temp.err('delete from public.fin_invoices') = '23001', 'service_role: delete on invoices blocked by trigger');
select pg_temp.check(pg_temp.err('delete from public.fin_audit_log') = '23001', 'service_role: delete on the audit log blocked');
select pg_temp.check(pg_temp.err('update public.fin_audit_log set actor = null') = '23001', 'service_role: the audit log is append-only');
rollback;

-- 5. Ledger immutability.
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.tx(:'acct', 'out', 5000) as posted \gset
select pg_temp.tx(:'acct', 'out', 7000, 'pending') as pend \gset
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set amount_minor = 9999 where id = %L', :'posted')) = '23001',
  'posted transaction: amount update refused');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set occurred_on = ''2026-01-01'' where id = %L', :'posted')) = '23001',
  'posted transaction: date update refused');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set status = ''pending'' where id = %L', :'posted')) = '23001',
  'posted transaction: cannot go back to pending');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set description = ''renamed'', category_id = %L where id = %L', :'cat_income', :'posted')) = 'none',
  'posted transaction: description and category stay editable');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set amount_minor = 7100, description = ''edited'' where id = %L', :'pend')) = 'none',
  'pending transaction: freely editable');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set status = ''void'' where id = %L', :'posted')) = 'none',
  'posted transaction: can be voided');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set status = ''posted'' where id = %L', :'posted')) = '23001',
  'void is terminal: cannot be re-posted');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set description = ''x'' where id = %L', :'posted')) = '23001',
  'void is terminal: cannot be edited');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set status = ''posted'' where id = %L', :'pend')) = 'none',
  'pending transaction: can be posted');
select pg_temp.check(pg_temp.err(format('update public.fin_partner_ledger set amount_minor = 1 where partner_id = %L', :'partner')) = '23001',
  'partner ledger: posted amount update refused');
select pg_temp.check(pg_temp.err('update public.fin_tax_reserve_ledger set amount_minor = 1') = '23001',
  'tax reserve ledger: posted amount update refused');
-- structural CHECKs
select pg_temp.check(pg_temp.err($q$insert into public.fin_invoices (internal_number, issue_date, currency, net_minor, kdv_bp, kdv_minor, gross_minor)
  values ('BAD-1', '2026-12-01', 'TRY', 100, 2000, 20, 999)$q$) = '23514', 'invoice: gross must equal net + kdv');
select pg_temp.check(pg_temp.err(format($q$insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency, fx_rate, fx_source, amount_try_minor)
  values ('2026-12-01', 'in', %L, 100, 'USD', 40, 'manual', 4000)$q$, :'acct')) = '23514', 'transaction: a manual rate needs a reason');
select pg_temp.check(pg_temp.err(format($q$insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency)
  values ('2026-12-01', 'in', %L, 100, 'USD')$q$, :'acct')) = '23514', 'transaction: TRY amount required unless the rate is missing');
select pg_temp.check(pg_temp.err(format($q$insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency, fx_source, amount_try_minor)
  values ('2026-12-01', 'transfer', %L, 100, 'TRY', 'identity', 100)$q$, :'acct')) = '23514', 'transaction: a transfer needs a counter account');
rollback;

-- 5b. Reversals: once, mirror image, not of a reversal.
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.tx(:'acct', 'out', 4200) as orig \gset
select pg_temp.tx(:'acct', 'in', 4200, 'posted', null, :'orig') as rev \gset
select pg_temp.check(:'rev' is not null, 'reversal: a mirror row posts');
select pg_temp.check(pg_temp.err(format('select pg_temp.tx(%L, ''in'', 4200, ''posted'', null, %L)', :'acct', :'orig')) = '23505', 'reversal: a row can be reversed only once');
select pg_temp.check(pg_temp.err(format('select pg_temp.tx(%L, ''out'', 4200, ''posted'', null, %L)', :'acct', :'rev')) = '23001', 'reversal: a reversal cannot be reversed');
select pg_temp.tx(:'acct', 'out', 100) as other \gset
select pg_temp.check(pg_temp.err(format('select pg_temp.tx(%L, ''out'', 100, ''posted'', null, %L)', :'acct', :'other')) = '23001', 'reversal: same direction refused');
select pg_temp.check(pg_temp.err(format('select pg_temp.tx(%L, ''in'', 99, ''posted'', null, %L)', :'acct', :'other')) = '23001', 'reversal: amount must match');
rollback;

-- 6. Audit trail.
begin;
select pg_temp.act_as(:'parsa');
insert into public.fin_accounts (name, currency) values ('Audit via UI', 'TRY') returning id as ui_acct \gset
reset role;
select pg_temp.check((select actor = :'parsa'::uuid and source = 'ui' and action = 'insert' from public.fin_audit_log
  where table_name = 'fin_accounts' and row_id = :'ui_acct'::uuid), 'audit: authenticated insert records the actor and source ui');
select pg_temp.check((select created_by = :'parsa'::uuid and updated_by = :'parsa'::uuid from public.fin_accounts where id = :'ui_acct'::uuid),
  'stamp: created_by / updated_by forced to auth.uid()');
select pg_temp.act_as(:'sam');
select pg_temp.check((select count(*) from public.fin_audit_log) = 0, 'audit: non-member cannot read the log');
reset role;
select pg_temp.act_as(:'majed');
select pg_temp.check(pg_temp.err(format('update public.fin_accounts set name = ''Spoof'', updated_by = %L, created_by = %L where id = %L', :'parsa', :'parsa', :'ui_acct')) = 'none', 'stamp: update runs');
reset role;
select pg_temp.check((select updated_by = :'majed'::uuid and created_by = :'parsa'::uuid from public.fin_accounts where id = :'ui_acct'::uuid),
  'stamp: a user cannot spoof updated_by or created_by');
select pg_temp.check((select actor = :'majed'::uuid from public.fin_audit_log where table_name = 'fin_accounts' and row_id = :'ui_acct'::uuid and action = 'update'),
  'audit: update records the editing member');
select pg_temp.act_service();
insert into public.fin_accounts (name, currency, updated_by, source) values ('Audit via MCP', 'TRY', :'majed', 'mcp') returning id as mcp_acct \gset
reset role;
select pg_temp.check((select actor = :'majed'::uuid and source = 'mcp' from public.fin_audit_log
  where table_name = 'fin_accounts' and row_id = :'mcp_acct'::uuid and action = 'insert'), 'audit: service_role insert carries updated_by + source mcp');
select pg_temp.check((select created_by = :'majed'::uuid from public.fin_accounts where id = :'mcp_acct'::uuid), 'stamp: service_role insert copies updated_by into created_by');
select pg_temp.act_as(:'parsa');
insert into public.fin_api_keys (user_id, name, key_prefix, key_hash, scopes) values (:'parsa', 'Audit key', 'fk_live_zzzz', 'super-secret-hash', '{finance:read,finance:write}') returning id as key_id \gset
reset role;
select pg_temp.check((select new ->> 'key_prefix' = 'fk_live_zzzz' and not (new ? 'key_hash') from public.fin_audit_log
  where table_name = 'fin_api_keys' and row_id = :'key_id'::uuid), 'audit: key_hash is never written to the log');
select pg_temp.check(not exists (select 1 from public.fin_audit_log where new::text like '%super-secret-hash%' or old::text like '%super-secret-hash%'),
  'audit: no trace of the key hash anywhere in the log');
select pg_temp.act_as(:'majed');
select pg_temp.check(pg_temp.err(format($q$insert into public.fin_api_keys (user_id, name, key_prefix, key_hash) values (%L, 'forged', 'fk_live_xxxx', 'h2')$q$, :'parsa')) = '42501',
  'api keys: a member cannot mint a key for someone else');
rollback;

-- 7. Tax reserve.
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.tx(:'acct', 'in', 10002, 'posted', :'cat_income') as inc \gset
reset role;
select pg_temp.check((select count(*) = 1 and sum(amount_minor) = 2501 and bool_and(kind = 'auto_income') from public.fin_tax_reserve_ledger where transaction_id = :'inc'::uuid),
  'reserve: 25% of 10002 = 2500.5 rounds half-up to 2501');
select pg_temp.act_as(:'parsa');
update public.fin_transactions set status = 'void' where id = :'inc';
reset role;
select pg_temp.check((select sum(amount_minor) = 0 and count(*) filter (where kind = 'auto_reversal' and amount_minor = -2501) = 1
  from public.fin_tax_reserve_ledger where transaction_id = :'inc'::uuid), 'reserve: voiding income writes an auto_reversal');
select pg_temp.act_as(:'parsa');
select pg_temp.tx(:'acct', 'in', 20000, 'posted', :'cat_income') as inc2 \gset
select pg_temp.tx(:'acct', 'out', 20000, 'posted', :'cat_income', :'inc2') as rev2 \gset
reset role;
select pg_temp.check((select amount_minor = -5000 and kind = 'auto_reversal' from public.fin_tax_reserve_ledger where transaction_id = :'rev2'::uuid),
  'reserve: a posted reversal row releases the original reserve (auto_reversal)');
select pg_temp.check((select sum(amount_minor) = 0 from public.fin_tax_reserve_ledger where transaction_id in (:'inc2'::uuid, :'rev2'::uuid)),
  'reserve: income + reversal nets to zero');
select pg_temp.act_as(:'parsa');
select pg_temp.tx(:'acct', 'in', 10001, 'pending', :'cat_income') as pinc \gset
select pg_temp.tx(:'acct', 'in', 2, 'posted', :'cat_income') as tiny \gset
select pg_temp.tx(:'acct', 'in', 50000, 'posted', :'cat_equity') as eq \gset
select pg_temp.tx(:'acct', 'out', 50000, 'posted', :'cat_income') as expense \gset
reset role;
select pg_temp.check(not exists (select 1 from public.fin_tax_reserve_ledger where transaction_id = :'pinc'::uuid), 'reserve: a pending income reserves nothing');
select pg_temp.check((select amount_minor = 1 from public.fin_tax_reserve_ledger where transaction_id = :'tiny'::uuid), 'reserve: 0.5 rounds up to 1');
select pg_temp.check(not exists (select 1 from public.fin_tax_reserve_ledger where transaction_id in (:'eq'::uuid, :'expense'::uuid)),
  'reserve: equity-category income and expenses reserve nothing');
select pg_temp.act_as(:'parsa');
update public.fin_transactions set status = 'posted' where id = :'pinc';
reset role;
select pg_temp.check((select amount_minor = 2500 from public.fin_tax_reserve_ledger where transaction_id = :'pinc'::uuid), 'reserve: pending -> posted income reserves 25% (2500.25 -> 2500)');
select pg_temp.check((select count(*) from public.fin_tax_reserve_ledger r join public.fin_transactions t on t.id = r.transaction_id where t.legacy_transaction_id is not null) = 0,
  'reserve: migrated legacy history does not seed the reserve');
rollback;

-- 8. Legacy migration (0092 was applied twice by the runner).
select pg_temp.check((select count(*) from private.fin_legacy_verification()) > 0, 'legacy: verification table is not empty');
select pg_temp.check((select count(*) from private.fin_legacy_verification() where not ok) = 0, 'legacy: every month x currency x direction bucket matches');
select pg_temp.check((select count(*) from public.fin_transactions where legacy_transaction_id is not null) = (select count(*) from public.transactions where not is_demo),
  'legacy: row count matches (re-running 0092 did not duplicate)');
select pg_temp.check(not exists (select 1 from public.fin_transactions where description = 'showcase row'), 'legacy: demo rows are skipped');
select pg_temp.check((select count(*) from public.fin_accounts where name like 'Legacy ledger %') = 3, 'legacy: three legacy accounts, once');
select pg_temp.check((select count(*) from public.fin_counterparties) = (select count(distinct lower(name)) from public.fin_counterparties)
  and (select count(*) from public.fin_counterparties where source = 'migration') = 6, 'legacy: counterparties deduplicated case-insensitively');
select pg_temp.check((select count(*) from public.fin_recurring_rules where legacy_recurring_item_id is not null) = 2, 'legacy: recurring rules migrated once, demo skipped');
select pg_temp.check((select fx_source = 'legacy_manual' and amount_try_minor = 3412340 and fx_rate = 34.1234 from public.fin_transactions where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000003'),
  'legacy: USD row uses the manual rate, TRY amount 3412340');
select pg_temp.check((select fx_source = 'missing' and amount_try_minor is null from public.fin_transactions where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000006'),
  'legacy: EUR row without a rate is flagged missing');
select pg_temp.check((select fx_source = 'identity' and amount_try_minor = amount_minor and fx_rate = 1 from public.fin_transactions where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000001'),
  'legacy: TRY row is identity');
select pg_temp.check((select t.status = 'pending' and t.direction = 'in' and t.source = 'migration' from public.fin_transactions t where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000003'),
  'legacy: pending status and direction mapped, source = migration');
select pg_temp.check((select c.slug = 'marketing' from public.fin_transactions t join public.fin_categories c on c.id = t.category_id where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000004'),
  'legacy: marketing category mapped');
select pg_temp.check((select c.slug = 'uncategorised-income' from public.fin_transactions t join public.fin_categories c on c.id = t.category_id where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000001'),
  'legacy: everything else lands in Uncategorised');
select pg_temp.check((select amount_minor = 1 from public.fin_transactions where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000007'), 'legacy: 0.01 -> 1 kurus exactly');
select pg_temp.check((select fin_project_id is not null from public.fin_transactions where legacy_transaction_id = 'a0000000-0000-0000-0000-000000000001'), 'legacy: project link carried over');
select pg_temp.check((select next_date >= (now() at time zone 'Europe/Istanbul')::date and anchor_day = 31 and active and interval = 'monthly' and direction = 'out'
  from public.fin_recurring_rules where legacy_recurring_item_id = 'e0000000-0000-0000-0000-000000000001'), 'legacy: recurring rule keeps billing day 31 and a future next_date');
select pg_temp.check((select not active and interval = 'yearly' and interval_months = 12 from public.fin_recurring_rules where legacy_recurring_item_id = 'e0000000-0000-0000-0000-000000000002'),
  'legacy: canceled recurring item becomes an inactive rule');

-- 8b. Seed (0093 was also applied twice).
select pg_temp.check((select count(*) from public.fin_members) = 2 and not exists (select 1 from public.fin_members where user_id in ('99999999-9999-9999-9999-999999999999', '11111111-1111-1111-1111-111111111111')),
  'seed: fin_members = the two management members, no admin, no one else');
select pg_temp.check((select count(*) = 2 and sum(profit_share_bp) = 10000 and bool_and(notes like 'placeholder split%') from public.fin_partners where source = 'system' and notes like 'placeholder%'),
  'seed: two placeholder partners at 50/50');
select pg_temp.check((select count(*) = 4 and count(*) filter (where needs_verification) = 1 and bool_and(direction = 'out' and category_id is not null and not auto_post)
  from public.fin_recurring_rules where source = 'system' and legacy_recurring_item_id is null), 'seed: four fixed-cost rules, one flagged for verification');
select pg_temp.check((select amount_minor = 1700000 and currency = 'TRY' and notes like '%co-founder%' from public.fin_recurring_rules where description like 'Şahıs%'), 'seed: running costs 17,000 TRY with the note');
select pg_temp.check((select count(*) = 1 from public.fin_settings), 'seed: exactly one settings row');
select pg_temp.check((select count(*) = 3 from public.fin_categories where parent_id = (select id from public.fin_categories where slug = 'software-tools')), 'seed: Software & tools has three children');

-- 9. Rounding.
select pg_temp.check(private.fin_round_div(5, 2) = 3, 'round_div: 2.5 -> 3');
select pg_temp.check(private.fin_round_div(-5, 2) = -3, 'round_div: -2.5 -> -3');
select pg_temp.check(private.fin_round_div(5, -2) = -3, 'round_div: 5 / -2 -> -3');
select pg_temp.check(private.fin_round_div(24, 10) = 2, 'round_div: 2.4 -> 2');
select pg_temp.check(private.fin_round_div(-24, 10) = -2, 'round_div: -2.4 -> -2');
select pg_temp.check(private.fin_round_div(0, 7) = 0, 'round_div: 0 -> 0');
select pg_temp.check(private.fin_round_div(1000000000000000000::numeric * 25, 10000) = 2500000000000000::bigint, 'round_div: large values stay exact');
select pg_temp.check(pg_temp.err('select private.fin_round_div(1, 0)') = 'P0001', 'round_div: division by zero raises');

-- 10. Plumbing.
select pg_temp.check((select count(*) from pg_tables where schemaname = 'public' and tablename like 'fin\_%') = 19, 'schema: 19 fin_ tables');
select pg_temp.check((select count(*) from storage.buckets where id = 'finance' and not public) = 1, 'storage: private finance bucket exists');
select pg_temp.check(not exists (select 1 from pg_policies where tablename like 'fin\_%' and cmd in ('DELETE', 'ALL')), 'policies: no DELETE policy on any fin_ table');
select pg_temp.check(not has_function_privilege('authenticated', 'private.fin_legacy_verification()', 'execute'), 'privileges: legacy verification is not client-callable');

-- 11. Partner split (0094): shares are a cut of the WHOLE, capped at 100% across active partners.
select pg_temp.check(pg_temp.err(format('update public.fin_partners set profit_share_bp = 6000 where id = %L', :'partner')) = '23514', 'partners: active shares over 100% are refused');
update public.fin_partners set profit_share_bp = 4000 where id = :'partner';
select pg_temp.check((select sum(profit_share_bp) from public.fin_partners where active) = 9000, 'partners: shares under 100% are allowed (the company keeps the rest)');
update public.fin_partners set profit_share_bp = 5000 where id = :'partner';
select pg_temp.check(not exists (
  select 1 from public.fin_recurring_rules f join public.recurring_items r on r.id = f.legacy_recurring_item_id
  where f.notes is distinct from r.notes or f.source <> 'migration'), 'migration: migrated recurring rules match their legacy rows exactly');

-- 12. Import fields + review flags (0095): flags point at records without changing them.
select pg_temp.check((select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'fin_transactions'
  and column_name in ('receipt_number','invoice_number','payment_method','notes')), 'import: receipt/invoice number, payment method and notes columns exist');
begin;
select pg_temp.act_as(:'parsa');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set notes = ''checked'', receipt_number = ''R-1'' where id = %L',
  (select id from public.fin_transactions where status = 'posted' order by id limit 1))) = 'none', 'import: notes and receipt number stay editable on a posted row');
select pg_temp.check(pg_temp.err(format('update public.fin_transactions set amount_minor = amount_minor + 1 where id = %L',
  (select id from public.fin_transactions where status = 'posted' order by id limit 1))) = '23001', 'import: the amount of a posted row is still immutable');
select pg_temp.check(pg_temp.err('update public.fin_review_flags set resolved_at = now(), resolution_note = ''done''') = 'none', 'flags: a member can resolve a flag');
select pg_temp.check(pg_temp.err('delete from public.fin_review_flags') <> 'none' and exists (select 1 from public.fin_review_flags), 'flags: a member cannot delete a flag');
rollback;
begin;
select pg_temp.act_as(:'sam');
select pg_temp.check(not exists (select 1 from public.fin_review_flags), 'flags: a non-member sees none');
rollback;

-- 13. Recurring rule edits over MCP (service role): audited with the member and source mcp, never deletable.
begin;
select pg_temp.act_service();
select id as mcp_rule from public.fin_recurring_rules order by id limit 1 \gset
update public.fin_recurring_rules set end_date = next_date, notes = 'ended via MCP', updated_by = :'majed', source = 'mcp' where id = :'mcp_rule';
reset role;
select pg_temp.check((select actor = :'majed'::uuid and source = 'mcp' and new ->> 'notes' = 'ended via MCP' and old ->> 'notes' is distinct from 'ended via MCP'
  from public.fin_audit_log where table_name = 'fin_recurring_rules' and row_id = :'mcp_rule'::uuid and action = 'update' order by id desc limit 1),
  'rules: an MCP edit is audited with the member, source mcp, and before/after');
select pg_temp.act_service();
select pg_temp.check(pg_temp.err(format('delete from public.fin_recurring_rules where id = %L', :'mcp_rule')) = '23001', 'rules: even service_role cannot delete a rule');
reset role;
rollback;