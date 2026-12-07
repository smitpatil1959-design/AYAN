begin;
set local lock_timeout = '3s';
set local statement_timeout = '15s';
create index if not exists charging_tariffs_created_by on public.charging_tariffs(created_by);
create index if not exists garage_owner_active_vehicle on public.ev_garage_settings(user_id, active_vehicle_id);
create index if not exists garage_owner_default_vehicle on public.ev_garage_settings(user_id, default_vehicle_id);
create index if not exists proof_shares_proof on public.journeyproof_shares(proof_id);
create index if not exists proof_summaries_journey on public.journeyproof_summaries(journey_id);
commit;
