begin;
set local lock_timeout = '3s';
alter table public.data_providers add column last_attempt_at timestamptz;
insert into public.data_providers(id,name,attribution,license_metadata,enabled)
values('vdyut','VDYUT','VDYUT Energy Private Limited — direct operator OCPI feed',
 '{"source":"https://vdyut.in/map-feed","access":"public read-only Locations and Tariffs"}',false);
alter table public.charging_tariffs alter column created_by drop not null;
alter table public.charging_tariffs add column provider_id text references public.data_providers(id), add column provider_tariff_id text;
alter table public.charging_tariffs add constraint tariff_publisher_identity check(
 num_nonnulls(created_by,provider_id)=1 and (provider_id is null)=(provider_tariff_id is null));
create unique index tariff_provider_connector on public.charging_tariffs(connector_id,provider_id,provider_tariff_id) where provider_id is not null;
create index tariff_provider on public.charging_tariffs(provider_id) where provider_id is not null;
create unique index vdyut_current_observation on public.station_status_observations(provider_id,connector_id) where provider_id='vdyut' and connector_id is not null;

create function public.claim_vdyut_refresh() returns boolean language plpgsql security invoker set search_path='' as $$
declare claimed text;
begin
 if current_user<>'service_role' then raise exception 'trusted server required' using errcode='42501';end if;
 update public.data_providers set last_attempt_at=now() where id='vdyut'
 and (last_attempt_at is null or last_attempt_at<=now()-interval '60 seconds')
 returning id into claimed;
 return claimed is not null;
end;$$;

create function public.import_vdyut_feed(p_snapshot jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare r jsonb;e jsonb;c jsonb;t jsonb;sid uuid;eid uuid;cid uuid;oid uuid;
 checked timestamptz;prices_checked timestamptz;old_checked timestamptz;price_rows jsonb;status_rows jsonb;counted integer=0;
begin
 if current_user<>'service_role' then raise exception 'trusted server required' using errcode='42501';end if;
 if jsonb_typeof(p_snapshot)<>'object' or octet_length(p_snapshot::text)>3000000 or jsonb_typeof(p_snapshot->'stations')<>'array'
 or jsonb_array_length(p_snapshot->'stations')>500 then raise exception 'invalid operator snapshot' using errcode='22023';end if;
 checked=(p_snapshot->>'observed_at')::timestamptz;prices_checked=(p_snapshot->>'tariffs_checked_at')::timestamptz;
 if checked is null or prices_checked is null or checked>now() or prices_checked>now()
 or checked<=now()-interval '120 seconds' or prices_checked<=now()-interval '120 seconds'
 then raise exception 'expired operator snapshot' using errcode='22023';end if;
 perform pg_advisory_xact_lock(33004);
 select (license_metadata->>'snapshot_at')::timestamptz into old_checked from public.data_providers where id='vdyut';
 if old_checked is not null and checked<=old_checked then return 0;end if;
 insert into public.charging_operators(name,website,country_code,source_metadata)
 values('VDYUT','https://vdyut.in','IN','{"provider":"vdyut","source_url":"https://vdyut.in/map-feed"}')
 on conflict(name) do update set website=excluded.website returning id into oid;
 -- Complete snapshots replace only this provider's own public records.
 update public.charging_tariffs set retired_at=now() where provider_id='vdyut' and retired_at is null;
 update public.charging_stations s set archived_at=now() from public.provider_station_references ref
 where ref.provider_id='vdyut' and ref.station_id=s.id and not exists(
 select 1 from jsonb_array_elements(p_snapshot->'stations') j where j->>'provider_station_id'=ref.provider_station_id);
 for r in select value from jsonb_array_elements(p_snapshot->'stations') loop
  if coalesce(r->>'provider_station_id','')!~'^[a-zA-Z0-9_*:.\-]{1,100}$' or length(coalesce(r->>'name','')) not between 1 and 300
  or (r->>'latitude')::double precision not between 6 and 38 or (r->>'longitude')::double precision not between 68 and 98
  or jsonb_typeof(r->'evses')<>'array' or jsonb_array_length(r->'evses')>100 then raise exception 'invalid operator station' using errcode='22023';end if;
  sid=null;price_rows='[]';status_rows='[]';
  select station_id into sid from public.provider_station_references where provider_id='vdyut' and provider_station_id=r->>'provider_station_id';
  if sid is null then
   insert into public.charging_stations(name,latitude,longitude,source_url,attribution)
   values(r->>'name',(r->>'latitude')::double precision,(r->>'longitude')::double precision,'https://vdyut.in/map-feed','VDYUT Energy Private Limited — direct operator OCPI feed') returning id into sid;
   insert into public.provider_station_references(provider_id,provider_station_id,station_id,raw_reference)
   values('vdyut',r->>'provider_station_id',sid,'https://api.vdyut.in/ocpi/2.2.1/locations');
  end if;
  update public.charging_stations s set operator_id=oid,operator_name='VDYUT',name=r->>'name',
   latitude=(r->>'latitude')::double precision,longitude=(r->>'longitude')::double precision,
   address=r->>'address',city=r->>'city',postal_code=r->>'postal_code',country_code='IN',time_zone='Asia/Kolkata',access='public',
   opening_hours=case when (r->>'opening_24h')::boolean then 'Open 24 hours (operator reported)' else null end,
   source_updated_at=(r->>'source_updated_at')::timestamptz,imported_at=now(),archived_at=null,
   possible_duplicate=exists(select 1 from public.charging_stations near where near.id<>sid and near.archived_at is null
    and abs(near.latitude-(r->>'latitude')::double precision)<0.0007 and abs(near.longitude-(r->>'longitude')::double precision)<0.0007)
   where s.id=sid;
  update public.evse_connectors x set retired_at=now() from public.station_evses se where se.station_id=sid and x.evse_id=se.id;
  for e in select value from jsonb_array_elements(r->'evses') loop
   if coalesce(e->>'provider_evse_id','')!~'^[a-zA-Z0-9_*:.\-]{1,100}$' or e->>'status' not in('AVAILABLE','UNAVAILABLE','UNKNOWN')
    or jsonb_typeof(e->'connectors')<>'array' or jsonb_array_length(e->'connectors')>20 then raise exception 'invalid operator EVSE' using errcode='22023';end if;
   insert into public.station_evses(station_id,provider_evse_id,logical_aggregate,operational_state,observed_at)
   values(sid,e->>'provider_evse_id',false,e->>'status',checked)
   on conflict(station_id,provider_evse_id) do update set logical_aggregate=false,operational_state=excluded.operational_state,observed_at=excluded.observed_at returning id into eid;
   for c in select value from jsonb_array_elements(e->'connectors') loop
    if coalesce(c->>'provider_connector_id','')!~'^[a-zA-Z0-9_*:.\-]{1,100}$' then raise exception 'invalid operator connector' using errcode='22023';end if;
    insert into public.evse_connectors(evse_id,provider_connector_id,interface_id,mode,power_kw,capability,status,observed_at,live_authorized,status_ttl_seconds,source_voltage_v,source_current_a)
    values(eid,c->>'provider_connector_id',c->>'interface_id',c->>'mode',(c->>'power_kw')::numeric,c->'capability',e->>'status',checked,true,120,(c->>'source_voltage_v')::numeric,(c->>'source_current_a')::numeric)
    on conflict(evse_id,provider_connector_id) do update set interface_id=excluded.interface_id,mode=excluded.mode,power_kw=excluded.power_kw,
     capability=excluded.capability,status=excluded.status,observed_at=excluded.observed_at,live_authorized=true,status_ttl_seconds=120,retired_at=null,
     source_voltage_v=excluded.source_voltage_v,source_current_a=excluded.source_current_a,
     reviewed_capability=case when evse_connectors.capability=excluded.capability and evse_connectors.source_voltage_v is not distinct from excluded.source_voltage_v and evse_connectors.source_current_a is not distinct from excluded.source_current_a then evse_connectors.reviewed_capability else null end,
     spec_reviewed_at=case when evse_connectors.capability=excluded.capability and evse_connectors.source_voltage_v is not distinct from excluded.source_voltage_v and evse_connectors.source_current_a is not distinct from excluded.source_current_a then evse_connectors.spec_reviewed_at else null end,
     spec_source_url=case when evse_connectors.capability=excluded.capability and evse_connectors.source_voltage_v is not distinct from excluded.source_voltage_v and evse_connectors.source_current_a is not distinct from excluded.source_current_a then evse_connectors.spec_source_url else null end returning id into cid;
    insert into public.station_status_observations(connector_id,provider_id,status,observed_at,provenance)
    values(cid,'vdyut',e->>'status',checked,'VDYUT current OCPI snapshot; change time is retained separately')
    on conflict(provider_id,connector_id) where provider_id='vdyut' and connector_id is not null
     do update set status=excluded.status,observed_at=excluded.observed_at,received_at=now(),provenance=excluded.provenance;
    status_rows=status_rows||jsonb_build_array(jsonb_build_object('connector_id',cid,'status',e->>'raw_status','changed_at',e->>'source_updated_at'));
    t=c->'tariff';
    if t is not null and t<>'null'::jsonb then
     if length(coalesce(t->>'provider_tariff_id','')) not between 1 and 100 or t->'terms'->>'currency'<>'INR'
     or (t->'terms'->>'verified_at')::timestamptz<>prices_checked
     or (t->'terms'->>'valid_until')::timestamptz>prices_checked+interval '5 minutes' then raise exception 'invalid operator tariff' using errcode='22023';end if;
     insert into public.charging_tariffs(connector_id,terms,created_by,provider_id,provider_tariff_id)
     values(cid,(t->'terms')||jsonb_build_object('connector_id',cid),null,'vdyut',t->>'provider_tariff_id')
     on conflict(connector_id,provider_id,provider_tariff_id) where provider_id is not null
      do update set terms=excluded.terms,retired_at=null;
     price_rows=price_rows||jsonb_build_array(jsonb_build_object('connector_id',cid,'tariff_id',t->>'provider_tariff_id','energy_per_kwh',t->'terms'->>'energy_per_kwh','tax_percent',t->'terms'->>'tax_percent','verified_at',prices_checked,'valid_until',t->'terms'->>'valid_until','source_updated_at',t->>'source_updated_at'));
    end if;
   end loop;
  end loop;
  update public.charging_stations set source_metadata=jsonb_build_object('operator_feed',jsonb_build_object('provider','vdyut','snapshot_at',checked,'tariffs_checked_at',prices_checked,'prices',price_rows,'statuses',status_rows)) where id=sid;
  update public.provider_station_references set last_imported_at=now() where provider_id='vdyut' and station_id=sid;
  counted=counted+1;
 end loop;
 update public.data_providers set enabled=true,last_success_at=checked,last_error_code=null,
 license_metadata=license_metadata||jsonb_build_object('snapshot_at',checked) where id='vdyut';
 return counted;
end;$$;
revoke all on function public.claim_vdyut_refresh(),public.import_vdyut_feed(jsonb) from public,anon,authenticated;
grant execute on function public.claim_vdyut_refresh(),public.import_vdyut_feed(jsonb) to service_role;
commit;
