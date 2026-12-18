-- 0094: partner split (finance brief addendum, 2026-12-16)
--
--   1. Four partners, linked to their existing Kagu OS users:
--        Parsa 30%, Majed (co-founder) 30%, Saeed 10%, Kemal 10%.
--      The remaining 20% is retained by the company: shares are each partner's
--      cut of the WHOLE profit and may total less than 100%. Shares stay
--      editable (Finance -> Reports -> Partners).
--   2. Balances are tracked for all four, but finance ACCESS (fin_members) is
--      untouched: still Parsa and Majed only. Saeed and Kemal get a partner
--      row, not a membership; this migration asserts that.
--   3. Existing finance records are never corrected here. The one exception is
--      restoring migrated recurring rules to exactly what 0092 copied from
--      recurring_items (a note had been appended to one by hand on 2026-12-16).
--
-- Idempotent: every step checks before it writes. Profile ids are Kagu OS
-- production users; on any other database (tests, a fresh dev DB) the
-- partner steps find no such profiles and do nothing.

begin;

-- Shares are a cut of the whole: the active ones may never total more than 100%.
create or replace function private.fin_check_partner_shares()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_total bigint;
begin
  select coalesce(sum(profit_share_bp), 0) into v_total
  from public.fin_partners
  where active;
  if v_total > 10000 then
    raise exception 'Active partner shares total % basis points, more than 100%%', v_total
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

drop trigger if exists fin_partners_share_cap on public.fin_partners;
create constraint trigger fin_partners_share_cap
  after insert or update of profit_share_bp, active on public.fin_partners
  deferrable initially immediate
  for each row execute function private.fin_check_partner_shares();

do $$
declare
  c_parsa constant uuid := '08282e94-5b20-4d81-8561-8679ea08427f';
  c_majed constant uuid := '3083a007-dfd5-40f0-b260-6f3d1f93eb01';
  c_saeed constant uuid := '78c7c437-37c5-4fea-9095-3751834c070d';
  c_kemal constant uuid := '3b6f86f3-4fa0-4fb2-8952-f8d173996648';
  v_note constant text := 'Split agreed 2026-12-16: Parsa 30, Majed 30, Saeed 10, Kemal 10; company keeps 20.';
begin
  -- Only on the database these users live in.
  if (select count(*) from public.profiles where id in (c_parsa, c_majed, c_saeed, c_kemal)) = 4 then
    -- Lower the two existing 50% rows first, so the cap never sees > 100%.
    update public.fin_partners
       set profit_share_bp = 3000, notes = v_note, source = 'migration'
     where profile_id in (c_parsa, c_majed)
       and (profit_share_bp <> 3000 or notes is distinct from v_note);

    insert into public.fin_partners (name, profile_id, profit_share_bp, notes, source)
    select p.full_name, p.id, 1000, v_note, 'migration'
      from public.profiles p
     where p.id in (c_saeed, c_kemal)
       and not exists (select 1 from public.fin_partners x where x.profile_id = p.id);

    -- Partner balances, not finance access.
    if exists (select 1 from public.fin_members where user_id in (c_saeed, c_kemal)) then
      raise exception 'Saeed and Kemal must not be finance members';
    end if;
  end if;
end;
$$;

-- Migrated recurring rules back to exactly what 0092 copied (notes, source).
update public.fin_recurring_rules f
   set notes = r.notes, source = 'migration'
  from public.recurring_items r
 where f.legacy_recurring_item_id = r.id
   and (f.notes is distinct from r.notes or f.source <> 'migration');

commit;
