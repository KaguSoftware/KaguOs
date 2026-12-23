-- Test accounts get categories ("Admin accounts", "Customers"…), made up on
-- the spot when adding an account and reused after.
--
-- The required `role` from 0097 becomes an optional `label` ("Main admin"):
-- with a category doing the grouping, a mandatory role was saying the same
-- thing twice. Existing roles are carried over into label, so nothing typed
-- so far is lost.
--
-- No categories table on purpose: a category exists while an account uses it,
-- and renaming one is a single UPDATE … WHERE category = old.
--
-- Written to be safe to re-run, and to work whichever version of 0097 ran
-- (it was briefly edited in place to have these columns already).

alter table public.project_test_accounts
  add column if not exists category text
    check (category is null or char_length(category) between 1 and 60),
  add column if not exists label text
    check (label is null or char_length(label) between 1 and 120);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'project_test_accounts'
      and column_name = 'role'
  ) then
    update public.project_test_accounts
      set label = left(role, 120)
      where label is null;
    alter table public.project_test_accounts drop column role;
  end if;
end $$;
