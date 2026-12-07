-- READ ONLY. Run only in AYAN's intended Supabase project, as its administrator.
-- No private record contents, auth credentials or user tokens are selected.
select n.nspname as schema,c.relname as table_name,c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' order by c.relname;

select tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public' order by tablename,policyname;

select table_name,column_name,data_type
from information_schema.columns where table_schema='public'
and table_name in ('charging_comparisons','journey_plans','journeyproof_summaries')
and column_name in ('calculation_verified_at','request_id','request_hash')
order by table_name,column_name;

select table_name,grantee,privilege_type
from information_schema.table_privileges where table_schema='public'
and table_name in ('charging_comparisons','journey_plans','journeyproof_summaries')
and grantee in ('anon','authenticated','service_role') order by table_name,grantee,privilege_type;

select table_name,column_name,grantee,privilege_type
from information_schema.column_privileges where table_schema='public'
and table_name in ('charging_comparisons','journey_plans','journeyproof_summaries')
and grantee='authenticated' and privilege_type in ('INSERT','UPDATE')
order by table_name,column_name;

select p.proname,
has_function_privilege('anon',p.oid,'execute') as anon_execute,
has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('received_journeyproof','received_journeyproof_projection','repair_own_account','due_charging_sync_regions')
order by p.proname;

select tablename,indexname,indexdef from pg_indexes where schemaname='public'
and tablename in ('charging_stations','evse_connectors','charging_comparisons','journey_plans','journeyproof_summaries')
order by tablename,indexname;

-- Presence of expected metadata does not replace real owner/recipient attack tests.

-- Requires administrative access. Compare with the checked-in migration inventory.
select version,name from supabase_migrations.schema_migrations order by version;
