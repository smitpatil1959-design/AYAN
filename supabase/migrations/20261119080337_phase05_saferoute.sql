begin;
-- Private input/snapshot documents. All road and cost results are recomputed by the Worker.
-- No route, station, tariff, or vehicle data is seeded.
create table public.journey_plans (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 100),
 input jsonb not null check(jsonb_typeof(input)='object' and octet_length(input::text)<=10000),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=2000000),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index journey_plans_owner on public.journey_plans(user_id,created_at desc,id);
alter table public.journey_plans enable row level security;
revoke all on public.journey_plans from public,anon,authenticated;
grant select,insert,update,delete on public.journey_plans to authenticated;
grant all on public.journey_plans to service_role;
create policy journey_read on public.journey_plans for select to authenticated using(user_id=(select auth.uid()));
create policy journey_create on public.journey_plans for insert to authenticated with check(
 user_id=(select auth.uid()) and exists(select 1 from public.user_vehicles where id::text=input->>'vehicle_id' and user_id=(select auth.uid())));
create policy journey_update on public.journey_plans for update to authenticated using(user_id=(select auth.uid())) with check(
 user_id=(select auth.uid()) and exists(select 1 from public.user_vehicles where id::text=input->>'vehicle_id' and user_id=(select auth.uid())));
create policy journey_delete on public.journey_plans for delete to authenticated using(user_id=(select auth.uid()));
comment on table public.journey_plans is 'Private planning snapshots, never bookings or live safety guarantees. Recalculate before travel.';
commit;
