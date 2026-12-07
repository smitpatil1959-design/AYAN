begin;

-- Historical snapshots remain available for input recovery, but are not attested.
alter table public.charging_comparisons add column calculation_verified_at timestamptz;
alter table public.journey_plans add column calculation_verified_at timestamptz;
alter table public.journeyproof_summaries add column calculation_verified_at timestamptz;

-- Calculated inputs/results cannot be inserted or overwritten through a user's Data API.
revoke insert, update on public.charging_comparisons, public.journey_plans, public.journeyproof_summaries from authenticated;
grant update(name, updated_at) on public.charging_comparisons, public.journey_plans, public.journeyproof_summaries to authenticated;

-- The Worker authenticates the caller, reads using caller RLS, recomputes, then writes
-- using its server-only role. Recheck relationships even for that privileged write.
create function ayan_private.check_calculated_owner() returns trigger
language plpgsql security definer set search_path='' as $guard$
begin
 if TG_TABLE_NAME='journeyproof_summaries' then
  if new.journey_id is not null and not exists(
   select 1 from public.journey_plans j where j.id=new.journey_id and j.user_id=new.user_id
  ) then raise exception 'Journey ownership mismatch' using errcode='42501'; end if;
 else
  if not exists(select 1 from public.user_vehicles v where v.id::text=new.input->>'vehicle_id' and v.user_id=new.user_id)
  then raise exception 'Vehicle ownership mismatch' using errcode='42501'; end if;
 end if;
 return new;
end;
$guard$;
revoke all on function ayan_private.check_calculated_owner() from public,anon,authenticated;
create trigger comparison_calculated_owner before insert or update on public.charging_comparisons for each row execute function ayan_private.check_calculated_owner();
create trigger journey_calculated_owner before insert or update on public.journey_plans for each row execute function ayan_private.check_calculated_owner();
create trigger proof_calculated_owner before insert or update on public.journeyproof_summaries for each row execute function ayan_private.check_calculated_owner();

-- Do not let old, owner-writable results regain trust through existing share links.
alter policy share_owner_create on public.journeyproof_shares with check(
 owner_id=(select auth.uid()) and exists(select 1 from public.journeyproof_summaries p
 where p.id=proof_id and p.user_id=(select auth.uid()) and p.calculation_verified_at is not null));

-- Retain the existing location-free projection; add attestation to its access predicate.
-- Renaming preserves the reviewed projection without duplicating its whitelist.
alter function public.received_journeyproof(uuid) rename to received_journeyproof_projection;
revoke all on function public.received_journeyproof_projection(uuid) from public,anon,authenticated;
create function public.received_journeyproof(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $verified$
 select public.received_journeyproof_projection(p_id)
 where exists(select 1 from public.journeyproof_shares s join public.journeyproof_summaries p on p.id=s.proof_id and p.user_id=s.owner_id
 where s.id=p_id and s.recipient_id=(select auth.uid()) and s.expires_at>now() and p.calculation_verified_at is not null)
$verified$;
revoke all on function public.received_journeyproof(uuid) from public,anon;
grant execute on function public.received_journeyproof(uuid) to authenticated;
comment on column public.journeyproof_summaries.calculation_verified_at is 'Server-written calculation timestamp; null historical results must be regenerated. Not a safety certification.';
commit;
