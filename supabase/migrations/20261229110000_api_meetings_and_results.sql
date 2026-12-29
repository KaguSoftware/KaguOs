-- The API can now open Agreed meetings, write their notes, and record test
-- results. Nothing else about who may do what changes: each call still runs as
-- the key's owner, so Agreed stays with its members and Testing with those who
-- may write there.
--
--   team_meetings       read only -> read and write (the app writes it directly too)
--   record_test_result  added to the actions; test_results still has no direct insert
--
-- Both lists are 0102's, restated with those two changes.
begin;

create or replace function private.api_tables()
returns table (name text, mode text, scope text)
language sql
immutable
set search_path = ''
as $$
  select t, 'rw', 'platform' from unnest(array[
    'announcements','clients','comms_meetings','comms_notes','contact_interactions','contact_links','contacts',
    'debug_focus','debug_task_notes','debug_tasks','idea_comments','idea_votes','ideas',
    'marketing_campaigns','marketing_links','marketing_posts','pinboard_notes','project_links',
    'project_milestones','projects','reminders','sprint_goals','sprint_practices','sprint_proof_criteria',
    'sprint_question_replies','sprint_questions','sprint_resources','sprint_stages','sprints',
    'team_meetings','test_cases','test_results']) t
  union all
  select t, 'ro', 'platform' from unnest(array[
    'client_projects','contracts','debug_task_images','message_images','message_mentions','message_reads','messages',
    'notifications','profiles','project_intake','project_intake_answers','project_intake_rows','project_invoices',
    'project_payment_installments','project_payment_plans','section_memberships','sprint_goal_progress',
    'sprint_participants','sprint_proof_submissions','sprint_resource_progress','test_result_images',
    'team_decisions','team_item_events','team_items','team_members','team_poll_options',
    'team_poll_votes','team_polls','team_projects']) t
  union all
  select t, 'ro', 'secrets' from unnest(array[
    'project_secrets','project_test_accounts','project_test_account_categories','project_test_account_images']) t
  union all
  -- Finance is written through its own tools, which preview, convert and balance.
  select t, 'ro', 'finance' from unnest(array[
    'fin_accounts','fin_categories','fin_counterparties','fin_deals','fin_fx_rates','fin_invoice_payments',
    'fin_invoices','fin_milestones','fin_partner_ledger','fin_partners','fin_project_shares','fin_projects',
    'fin_recurring_rules','fin_review_flags','fin_settings','fin_tax_reserve_ledger','fin_transactions']) t
$$;

-- Actions with rules of their own (see 0100).
create or replace function private.api_functions()
returns setof text
language sql
immutable
set search_path = ''
as $$
  select unnest(array['team_give','team_reply','team_settle','team_edit_item','team_finish','team_remove','team_decide',
    'team_edit_decision','team_ask','team_vote','team_close_poll','team_set_project','team_set_project_status',
    'record_test_result'])
$$;

do $$
begin
  if not exists (select 1 from private.api_tables() where name = 'team_meetings' and mode = 'rw')
     or 'record_test_result' not in (select private.api_functions()) then
    raise exception '20261229110000: the API lists were not updated';
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
