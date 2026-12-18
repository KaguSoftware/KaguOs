-- Test-only: minimal storage.buckets / storage.objects when the image has none.
-- Run as supabase_admin; the tables are handed to postgres so migrations can add policies.
do $$
begin
  if to_regclass('storage.objects') is null then
    create table storage.buckets (id text primary key, name text not null, public boolean default false);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text);
    alter table storage.buckets owner to postgres;
    alter table storage.objects owner to postgres;
    alter table storage.objects enable row level security;
    grant usage on schema storage to postgres, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to authenticated, service_role;
    grant select on storage.buckets to authenticated, service_role;
  end if;
end $$;
