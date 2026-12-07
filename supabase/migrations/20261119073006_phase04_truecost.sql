begin;
-- Only sourced tariff documents are stored. No example or production prices are seeded.
create table public.charging_tariffs (
 id uuid primary key default gen_random_uuid(),
 connector_id uuid not null references public.evse_connectors(id) on delete cascade,
 terms jsonb not null check(jsonb_typeof(terms)='object' and octet_length(terms::text)<=20000),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(), retired_at timestamptz
);
create index charging_tariffs_connector on public.charging_tariffs(connector_id);
alter table public.charging_tariffs enable row level security;
revoke all on public.charging_tariffs from public,anon,authenticated;
grant select,insert on public.charging_tariffs to authenticated;
grant update(retired_at) on public.charging_tariffs to authenticated;
grant all on public.charging_tariffs to service_role;
create policy tariff_read on public.charging_tariffs for select to authenticated using(true);
create policy tariff_publish on public.charging_tariffs for insert to authenticated
 with check(created_by=(select auth.uid()) and exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role='platform_administrator') and terms->>'connector_id'=connector_id::text);
create policy tariff_retire on public.charging_tariffs for update to authenticated
 using(exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role='platform_administrator'))
 with check(exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role='platform_administrator'));

create table public.charging_comparisons (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 100),
 input jsonb not null check(jsonb_typeof(input)='object' and octet_length(input::text)<=10000),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=250000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index charging_comparisons_owner on public.charging_comparisons(user_id,created_at desc,id);
alter table public.charging_comparisons enable row level security;
revoke all on public.charging_comparisons from public,anon,authenticated;
grant select,insert,update,delete on public.charging_comparisons to authenticated;
grant all on public.charging_comparisons to service_role;
create policy comparison_read on public.charging_comparisons for select to authenticated using(user_id=(select auth.uid()));
create policy comparison_create on public.charging_comparisons for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.user_vehicles where id::text=input->>'vehicle_id' and user_id=(select auth.uid())));
create policy comparison_update on public.charging_comparisons for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and exists(select 1 from public.user_vehicles where id::text=input->>'vehicle_id' and user_id=(select auth.uid())));
create policy comparison_delete on public.charging_comparisons for delete to authenticated using(user_id=(select auth.uid()));
commit;
