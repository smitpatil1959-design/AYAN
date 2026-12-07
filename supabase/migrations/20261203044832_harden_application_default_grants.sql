begin;
set local lock_timeout = '3s';
-- Reconciled with the existing hosted migration; future tables need explicit grants.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
revoke truncate, references, trigger, maintain on public.charging_operators, public.charging_stations, public.charging_sync_regions, public.data_providers, public.ev_categories, public.ev_charging_capabilities, public.ev_data_sources, public.ev_garage_settings, public.ev_interface_relationships, public.ev_manufacturers, public.ev_models, public.ev_variants, public.evse_connectors, public.provider_station_references, public.station_access_information, public.station_evses, public.station_status_observations, public.user_custom_charging_capabilities, public.user_favorite_stations, public.user_vehicles from service_role;
commit;
