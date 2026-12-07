-- AYAN hosted verification supplement. READ ONLY: no schema or application changes.
-- Run in the intended project's SQL Editor; do not paste any API key into SQL.
begin;
set transaction read only;

select current_database() as database_name,
       current_setting('server_version') as postgres_version;

-- SQL Editor execution does not necessarily populate CLI migration history.
select to_regclass('supabase_migrations.schema_migrations') as migration_history_table;

-- Every public application table should have RLS enabled and intentional policies.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       (select count(*) from pg_policies p
        where p.schemaname=n.nspname and p.tablename=c.relname) as policy_count
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
order by c.relname;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname='public'
order by tablename, policyname;

-- Inventory privileges; no user records are returned.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema='public' and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type;

select n.nspname as schema_name, p.proname as function_name,
       p.prosecdef as security_definer, p.proconfig as settings,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','ayan_private')
order by n.nspname,p.proname;

-- Integrity finding: these permissions must not bypass trusted calculations.
-- A true result needs review; RLS ownership alone does not attest calculation results.
select c.relname as table_name,
       has_table_privilege('authenticated',c.oid,'INSERT') as authenticated_insert,
       has_column_privilege('authenticated',c.oid,a.attname,'UPDATE') as calculated_document_update
from pg_class c join pg_namespace n on n.oid=c.relnamespace
join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
where n.nspname='public'
  and (c.relname,a.attname) in (
    ('journeyproof_summaries','summary'),
    ('journey_plans','snapshot'),
    ('charging_comparisons','snapshot'));

select tablename,indexname,indexdef from pg_indexes
where schemaname='public' order by tablename,indexname;

-- Aggregate content readiness only; no names, addresses, accounts or journeys.
select 'vehicle_manufacturers' as dataset,count(*) as rows from public.ev_manufacturers
union all select 'vehicle_models',count(*) from public.ev_models
union all select 'vehicle_variants',count(*) from public.ev_variants
union all select 'charging_stations',count(*) from public.charging_stations
union all select 'evse_connectors',count(*) from public.evse_connectors
union all select 'charging_tariffs',count(*) from public.charging_tariffs;

rollback;
