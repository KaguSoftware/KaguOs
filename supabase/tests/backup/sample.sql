-- Made-up rows for scripts/test-backup-restore.sh: the kinds of value a backup
-- can quietly damage (passwords, Arabic, Turkish, line breaks, money, file rows).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
        'backup@test.local', extensions.crypt('correct horse', extensions.gen_salt('bf')), now(), '{"full_name":"Şule Öztürk"}');
insert into auth.identities (provider_id, user_id, identity_data, provider)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
        '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","email":"backup@test.local"}', 'email');
insert into public.messages (sender_id, body)
values ('aaaaaaaa-0000-4000-8000-000000000001', E'مرحبا 👋\n\tline two \\ back\\slash, "quotes" and \\N');
insert into public.debug_tasks (title, description, state, assignee_id, project_id)
select 'Task ' || i, repeat('ığüşöç ', 40), case when i % 3 = 0 then 'done' else 'open' end,
       'aaaaaaaa-0000-4000-8000-000000000001', (select id from public.projects where not is_demo order by id limit 1)
  from generate_series(1, 1500) i;
insert into public.fin_transactions (occurred_on, direction, account_id, amount_minor, currency, amount_try_minor, description, status, source)
select current_date - i, 'in', (select id from public.fin_accounts where currency = 'TRY' order by id limit 1),
       9007199254740 + i, 'TRY', 9007199254740 + i, 'Row ' || i, 'pending', 'import' from generate_series(1, 20) i;
insert into storage.objects (bucket_id, name, metadata) values ('contracts', 'a/çontract.pdf', '{"size": 1234}');
