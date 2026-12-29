-- One line per thing a restore must bring back. Run on both databases and
-- compare: no difference is the pass mark. (Supabase's own version tables differ
-- between two installs and are left out.)
-- Postgres may print a rule it has re-read with fewer brackets, so rules are
-- compared without them.
select set_config('search_path', '', false) \g /dev/null

select format('select %L, count(*), md5(coalesce(string_agg(md5(t::text), '''' order by md5(t::text)), '''')) from %I.%I t;',
              'rows ' || schemaname || '.' || tablename, schemaname, tablename)
  from pg_tables
 where schemaname in ('public', 'private', 'assistant', 'auth', 'storage')
   and (schemaname, tablename) not in (('auth', 'schema_migrations'), ('storage', 'migrations'))
 order by schemaname, tablename \gexec

select 'column', table_schema, table_name, column_name, data_type, is_nullable, column_default
  from information_schema.columns where table_schema in ('public', 'private', 'assistant') order by 2, 3, 4;
select 'constraint', conrelid::regclass::text, conname, replace(replace(pg_get_constraintdef(oid), '(', ''), ')', '')
  from pg_constraint where connamespace::regnamespace::text in ('public', 'private', 'assistant') order by 2, 3;
select 'index', schemaname, indexname, indexdef from pg_indexes
 where schemaname in ('public', 'private', 'assistant') order by 2, 3;
select 'policy', schemaname, tablename, policyname, permissive, roles, cmd, md5(coalesce(qual, '') || '/' || coalesce(with_check, ''))
  from pg_policies order by 2, 3, 4;
select 'row security', oid::regclass::text, relrowsecurity, relreplident from pg_class
 where relkind = 'r' and relnamespace::regnamespace::text in ('public', 'private', 'assistant') order by 2;
select 'function', oid::regprocedure::text, prosecdef, proconfig, md5(prosrc),
       (select array_agg(a::text order by a::text) from unnest(coalesce(proacl, acldefault('f', proowner))) a)
  from pg_proc where pronamespace::regnamespace::text in ('public', 'private', 'assistant') order by 2;
select 'grants', oid::regclass::text, (select array_agg(a::text order by a::text) from unnest(coalesce(relacl, acldefault(case relkind when 'S' then 's' else 'r' end::"char", relowner))) a)
  from pg_class where relkind in ('r', 'v', 'S') and relnamespace::regnamespace::text in ('public', 'private', 'assistant') order by 2;
select 'column grants', attrelid::regclass::text, attname, (select array_agg(a::text order by a::text) from unnest(attacl) a)
  from pg_attribute join pg_class c on c.oid = attrelid
 where attacl is not null and c.relnamespace::regnamespace::text in ('public', 'private', 'assistant') order by 2, 3;
select 'trigger', tgrelid::regclass::text, tgname, tgenabled, replace(replace(pg_get_triggerdef(t.oid), '(', ''), ')', '')
  from pg_trigger t join pg_class c on c.oid = tgrelid
 where not tgisinternal and c.relnamespace::regnamespace::text in ('public', 'private', 'assistant', 'auth', 'storage') order by 2, 3;
select 'sequence', schemaname, sequencename, last_value from pg_sequences
 where schemaname in ('public', 'private', 'assistant') order by 2, 3;
select 'live updates', schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 2, 3;
select 'scheduled', jobname, schedule, command, active from cron.job order by 2;
select 'password works', email from auth.users
 where encrypted_password is not null and extensions.crypt('correct horse', encrypted_password) = encrypted_password order by 2;
