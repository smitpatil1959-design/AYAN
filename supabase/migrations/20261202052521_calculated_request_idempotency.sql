begin;
-- No sample data, new role or broader client write permission is introduced.
alter table public.charging_comparisons add column request_id uuid, add column request_hash text;
alter table public.journey_plans add column request_id uuid, add column request_hash text;
alter table public.journeyproof_summaries add column request_id uuid, add column request_hash text;
do $migration$
declare target text;
begin
 foreach target in array array['charging_comparisons','journey_plans','journeyproof_summaries'] loop
  execute format('alter table public.%I add constraint %I check ((request_id is null and request_hash is null) or (request_id is not null and request_hash is not null and request_hash ~ ''^[a-f0-9]{64}$''))', target, target || '_request_pair');
  execute format('create unique index %I on public.%I(user_id,request_id) where request_id is not null',target || '_request_unique',target);
 end loop;
end;
$migration$;
comment on column public.journey_plans.request_hash is 'Server-only original create-payload fingerprint, retained across renames/recalculation for safe retries.';
commit;
