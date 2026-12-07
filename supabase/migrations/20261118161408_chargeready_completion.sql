begin;
alter table public.charging_stations
 add column archived_at timestamptz,
 add column facilities text[],
 add column location_type text,
 add column source_conflicts text[] not null default '{}',
 add column source_metadata jsonb not null default '{}',
 add column site_freshness_days integer not null default 90 check(site_freshness_days between 1 and 365);
alter table public.station_access_information
 add column opening_schedule jsonb,
 add column required_account boolean,
 add column operator_requirements_confirmed boolean not null default false,
 add column allowed_categories text[],
 add column access_classification text check(access_classification in ('public','restricted','unknown'));
alter table public.evse_connectors
 add column retired_at timestamptz,
 add column live_authorized boolean not null default false,
 add column status_ttl_seconds integer not null default 0 check(status_ttl_seconds between 0 and 3600),
 add column reviewed_capability jsonb,
 add column spec_reviewed_at timestamptz,
 add column spec_source_url text;
alter table public.evse_connectors add column source_voltage_v numeric check(source_voltage_v>0 and source_voltage_v<=5000),add column source_current_a numeric check(source_current_a>0 and source_current_a<=10000);
alter table public.data_providers
 add column last_success_at timestamptz,
 add column last_error_code text,
 add column retry_after_at timestamptz;
create index station_country_geo on public.charging_stations(country_code,latitude,longitude) where archived_at is null;
create index connector_interface_mode on public.evse_connectors(interface_id,mode,power_kw) where retired_at is null;
create index evse_station on public.station_evses(station_id);
-- Install no extension. Where PostGIS already exists, maintain a geographic index.
do $$declare ns text;begin
 select n.nspname into ns from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='postgis';
 if ns is not null then
  execute format('alter table public.charging_stations add column geography_point %I.geography(Point,4326) generated always as (%I.st_setsrid(%I.st_makepoint(longitude,latitude),4326)::%I.geography) stored',ns,ns,ns,ns);
  execute 'create index station_geography on public.charging_stations using gist(geography_point)';
 end if;
end$$;

create table public.charging_sync_regions(
 id uuid primary key default gen_random_uuid(),name text not null unique check(length(name) between 1 and 100),
 latitude double precision not null check(latitude between 6 and 38),longitude double precision not null check(longitude between 68 and 98),
 radius_km double precision not null check(radius_km between 1 and 50),enabled boolean not null default false,
 refresh_seconds integer not null default 86400 check(refresh_seconds between 3600 and 604800),
 last_attempt_at timestamptz,last_success_at timestamptz,last_error_code text,source_cursor_at timestamptz);
create function public.charging_reset_region_cursor() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude or new.radius_km is distinct from old.radius_km then
  new.source_cursor_at=null;new.last_success_at=null;
 end if;return new;
end;$$;
revoke all on function public.charging_reset_region_cursor() from public,anon,authenticated;
create trigger charging_region_changed before update on public.charging_sync_regions for each row execute function public.charging_reset_region_cursor();
alter table public.charging_sync_regions enable row level security;
revoke all on public.charging_sync_regions from public,anon,authenticated;
grant select,insert,update on public.charging_sync_regions to authenticated;
grant select,insert,update on public.charging_sync_regions to service_role;
create policy sync_admin on public.charging_sync_regions for all to authenticated
 using(exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role='platform_administrator'))
 with check(exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role='platform_administrator'));
-- Source writes remain restricted to administrators and trusted server credentials.
grant select,insert,update,delete on public.data_providers,public.charging_operators,public.charging_stations,public.provider_station_references,public.station_evses,public.evse_connectors,public.station_status_observations,public.station_access_information to service_role;

create function public.charging_connector_status(c public.evse_connectors) returns text language sql stable security invoker set search_path='' as $$
 select case when c.observed_at is null then 'UNKNOWN'
 when not c.live_authorized or c.status_ttl_seconds<=0 or c.observed_at>now() or c.observed_at<=now()-make_interval(secs=>c.status_ttl_seconds) then 'STALE'
 when c.status in ('AVAILABLE','UNAVAILABLE') then c.status else 'UNKNOWN' end;
$$;
create function public.charging_station_document(s public.charging_stations) returns jsonb language sql stable security invoker set search_path='' as $$
 select (to_jsonb(s)-'geography_point')||jsonb_build_object(
 'operator_website',(select website from public.charging_operators where id=s.operator_id),
 'access',coalesce(a.access_classification,s.access),
 'opening_schedule',a.opening_schedule,'required_account',a.required_account,
 'operator_requirements_confirmed',coalesce(a.operator_requirements_confirmed,false),
 'access_observed_at',a.observed_at,'access_source_url',a.evidence_source,'allowed_categories',a.allowed_categories,
 'required_app',coalesce(a.required_app,s.required_app),'payment_methods',coalesce(a.payment_methods,s.payment_methods),
 'instructions',coalesce(a.instructions,s.instructions),
 'connectors',coalesce((select jsonb_agg(jsonb_build_object(
  'id',c.id,'provider_connector_id',c.provider_connector_id,'evse_id',e.id,'logical_aggregate',e.logical_aggregate,
  'interface_id',c.interface_id,'mode',c.mode,'power_kw',c.power_kw,
  'capability',case when c.spec_reviewed_at is not null and c.spec_source_url is not null then c.reviewed_capability else c.capability end,
  'spec_reviewed_at',c.spec_reviewed_at,'source_url',coalesce(c.spec_source_url,s.source_url),
  'source_voltage_v',c.source_voltage_v,'source_current_a',c.source_current_a,
  'status',c.status,'observed_at',c.observed_at,'live_authorized',c.live_authorized,'status_ttl_seconds',c.status_ttl_seconds
 ) order by e.id,c.id) from public.station_evses e join public.evse_connectors c on c.evse_id=e.id where e.station_id=s.id and c.retired_at is null),'[]'::jsonb))
 from (select 1) seed left join public.station_access_information a on a.station_id=s.id;
$$;
create function public.charging_station_is_favorite(p_id uuid) returns boolean language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null then return false;end if;
 return exists(select 1 from public.user_favorite_stations where station_id=p_id and user_id=auth.uid());
end;$$;
create function public.discover_charging_stations(p_query jsonb) returns setof jsonb language plpgsql stable security invoker set search_path='' as $$
declare q text=coalesce(p_query->>'q',''); lim integer=coalesce((p_query->>'limit')::integer,25); offst integer=coalesce((p_query->>'offset')::integer,0);
lat double precision=(p_query->>'lat')::double precision;lon double precision=(p_query->>'lon')::double precision;radius double precision=coalesce((p_query->>'radius')::double precision,25);
w double precision=(p_query->>'west')::double precision;e double precision=(p_query->>'east')::double precision;
so double precision=(p_query->>'south')::double precision;n double precision=(p_query->>'north')::double precision;
minp numeric=(p_query->>'min_power')::numeric;maxp numeric=(p_query->>'max_power')::numeric;
begin
 if length(q)>80 or lim not between 1 and 100 or offst not between 0 and 10000 or radius not between 1 and 100
 or (lat is null)<>(lon is null) or (lat is not null and (lat not between -90 and 90 or lon not between -180 and 180))
 or ((w is not null or e is not null or so is not null or n is not null) and (w is null or e is null or so is null or n is null))
 or (w is not null and (w not between -180 and 180 or e not between -180 and 180 or so not between -90 and 90 or n not between -90 and 90 or so>=n))
 or minp<0 or maxp>10000 or minp>maxp then raise exception 'invalid query' using errcode='22023';end if;
 return query
 with candidates as (
 select s.*,case when lat is null then null else 6371*acos(least(1.0,greatest(-1.0,sin(radians(lat))*sin(radians(s.latitude))+cos(radians(lat))*cos(radians(s.latitude))*cos(radians(s.longitude-lon))))) end as distance,
 (select max(c.power_kw) from public.station_evses x join public.evse_connectors c on c.evse_id=x.id where x.station_id=s.id and c.retired_at is null) as maxpower
 from public.charging_stations s
 where s.archived_at is null and s.country_code=coalesce(p_query->>'country','IN')
 and (q='' or concat_ws(' ',s.name,s.city,s.region,s.postal_code,s.address) ilike '%'||replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_')||'%')
 and (p_query->>'access' is null or coalesce((select access_classification from public.station_access_information where station_id=s.id),s.access)=p_query->>'access')
 and (p_query->>'operator' is null or s.operator_id=(p_query->>'operator')::uuid)
 and (w is null or (s.latitude between so and n and (case when w<=e then s.longitude between w and e else s.longitude>=w or s.longitude<=e end)))
 and (lat is null or (s.latitude between lat-radius/110.6 and lat+radius/110.6))
 and (coalesce(p_query->>'favorites','false')<>'true' or public.charging_station_is_favorite(s.id))
 and ((p_query->>'mode' is null and p_query->>'connector' is null and minp is null and maxp is null and p_query->>'status' is null)
 or exists(select 1 from public.station_evses x join public.evse_connectors c on c.evse_id=x.id where x.station_id=s.id and c.retired_at is null
 and (p_query->>'mode' is null or c.mode=p_query->>'mode') and (p_query->>'connector' is null or c.interface_id=p_query->>'connector')
 and (minp is null or c.power_kw>=minp) and (maxp is null or c.power_kw<=maxp)
 and (p_query->>'status' is null or public.charging_connector_status(c)=p_query->>'status'))
 or (p_query->>'status'='UNKNOWN' and p_query->>'mode' is null and p_query->>'connector' is null and minp is null and maxp is null
 and not exists(select 1 from public.station_evses x join public.evse_connectors c on c.evse_id=x.id where x.station_id=s.id and c.retired_at is null)))
 )
 select public.charging_station_document(base)||jsonb_build_object('distance_km',s.distance)
 from candidates s join public.charging_stations base on base.id=s.id where lat is null or s.distance<=radius
 order by case when p_query->>'sort'='power' then s.maxpower end desc nulls last,
 case when p_query->>'sort'='freshness' then s.source_updated_at end desc nulls last,
 s.distance nulls last,s.id limit lim offset offst;
end;$$;
-- Rehydrate the composite before passing it to the document function (CTE adds distance fields).
-- This overload avoids any reliance on record field order in PostgREST.
create function public.charging_station_by_id(p_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select public.charging_station_document(s) from public.charging_stations s where id=p_id and archived_at is null;
$$;
create function public.claim_charging_sync(p_id uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare claimed uuid;
begin
 update public.charging_sync_regions set last_attempt_at=now(),last_error_code=null
 where id=p_id and (last_attempt_at is null or last_attempt_at<now()-interval '15 minutes')
 returning id into claimed;return claimed is not null;
end;$$;
create function public.import_ocm_stations_v2(records jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare r jsonb;c jsonb;sid uuid;eid uuid;oid uuid;counted integer=0;conflicts text[];
begin
 if current_user<>'service_role' then
  if not exists(select 1 from public.account_roles where user_id=auth.uid() and role='platform_administrator') then raise exception 'administrator required' using errcode='42501';end if;
 end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records)>100 then raise exception 'invalid batch' using errcode='22023';end if;
 perform pg_advisory_xact_lock(33003);
 for r in select value from jsonb_array_elements(records) loop
  if coalesce((r->>'license_review_required')::boolean,true) then continue;end if;
  if r->>'provider_id'<>'ocm' or coalesce(r->>'provider_station_id','')!~'^[0-9]{1,16}$' or length(r->>'name') not between 1 and 300
   or (r->>'latitude')::double precision not between -90 and 90 or (r->>'longitude')::double precision not between -180 and 180
   or r->>'source_url' not like 'https://openchargemap.org/site/poi/details/%' then raise exception 'invalid source record' using errcode='22023';end if;
  oid=null;sid=null;
  if nullif(r->>'operator_name','') is not null then
   insert into public.charging_operators(name,website,country_code,source_metadata) values(r->>'operator_name',r->>'operator_website',r->>'country_code',jsonb_build_object('provider','ocm','source_url',r->>'source_url'))
   on conflict(name) do update set website=coalesce(excluded.website,charging_operators.website) returning id into oid;
  end if;
  select station_id into sid from public.provider_station_references where provider_id='ocm' and provider_station_id=r->>'provider_station_id';
  if sid is null then
   insert into public.charging_stations(name,latitude,longitude,source_url,attribution) values(r->>'name',(r->>'latitude')::double precision,(r->>'longitude')::double precision,r->>'source_url',r->>'attribution') returning id into sid;
   insert into public.provider_station_references(provider_id,provider_station_id,station_id,raw_reference) values('ocm',r->>'provider_station_id',sid,r->>'source_url');
  end if;
  select coalesce(array_agg(value),'{}') into conflicts from jsonb_array_elements_text(coalesce(r->'source_conflicts','[]'));
  update public.charging_stations set name=r->>'name',latitude=(r->>'latitude')::double precision,longitude=(r->>'longitude')::double precision,
   city=r->>'city',region=r->>'region',postal_code=r->>'postal_code',address=r->>'address',operator_id=oid,operator_name=r->>'operator_name',
   country_code=r->>'country_code',access=r->>'access',instructions=r->>'instructions',opening_hours=r->>'opening_hours',
   source_updated_at=(r->>'source_updated_at')::timestamptz,source_url=r->>'source_url',attribution=r->>'attribution',
   source_conflicts=conflicts,source_metadata=coalesce(r->'source_metadata','{}'),imported_at=now(),archived_at=null,connectors=coalesce(r->'connectors','[]') where id=sid;
  -- Close coordinates only flag evidence for review; they never merge physical sites.
  update public.charging_stations s set possible_duplicate=true where s.id in (
   select near.id from public.charging_stations near where near.archived_at is null and near.id<>sid
   and abs(near.latitude-(r->>'latitude')::double precision)<0.0007 and abs(near.longitude-(r->>'longitude')::double precision)<0.0007
   and (lower(near.name)=lower(r->>'name') or (oid is not null and near.operator_id=oid))
  ) or (s.id=sid and exists(select 1 from public.charging_stations near where near.id<>sid and near.archived_at is null and abs(near.latitude-(r->>'latitude')::double precision)<0.0007 and abs(near.longitude-(r->>'longitude')::double precision)<0.0007 and (lower(near.name)=lower(r->>'name') or (oid is not null and near.operator_id=oid))));
  insert into public.station_evses(station_id,provider_evse_id,logical_aggregate) values(sid,'source-connection-aggregate',true)
   on conflict(station_id,provider_evse_id) do update set operational_state='UNKNOWN',observed_at=null returning id into eid;
  update public.evse_connectors set retired_at=now() where evse_id=eid and provider_connector_id not in(select value->>'provider_connector_id' from jsonb_array_elements(coalesce(r->'connectors','[]')));
  for c in select value from jsonb_array_elements(coalesce(r->'connectors','[]')) loop
   update public.evse_connectors set reviewed_capability=null,spec_reviewed_at=null,spec_source_url=null
    where evse_id=eid and provider_connector_id=c->>'provider_connector_id'
    and (source_voltage_v is distinct from (c->>'source_voltage_v')::numeric or source_current_a is distinct from (c->>'source_current_a')::numeric);
   insert into public.evse_connectors(evse_id,provider_connector_id,interface_id,mode,power_kw,capability,status,observed_at,live_authorized,status_ttl_seconds)
   values(eid,c->>'provider_connector_id',c->>'interface_id',c->>'mode',(c->>'power_kw')::numeric,coalesce(nullif(c->'capability','null'::jsonb),'{}')||'{"provenance":"unknown","source_references":[]}', 'UNKNOWN',null,false,0)
   on conflict(evse_id,provider_connector_id) do update set interface_id=excluded.interface_id,mode=excluded.mode,power_kw=excluded.power_kw,
    reviewed_capability=case when evse_connectors.capability=excluded.capability then evse_connectors.reviewed_capability else null end,
    spec_reviewed_at=case when evse_connectors.capability=excluded.capability then evse_connectors.spec_reviewed_at else null end,
    spec_source_url=case when evse_connectors.capability=excluded.capability then evse_connectors.spec_source_url else null end,
    capability=excluded.capability,retired_at=null,status='UNKNOWN',observed_at=null,live_authorized=false,status_ttl_seconds=0;
  end loop;
  update public.evse_connectors x set source_voltage_v=(source.value->>'source_voltage_v')::numeric,source_current_a=(source.value->>'source_current_a')::numeric
   from jsonb_array_elements(coalesce(r->'connectors','[]')) source where x.evse_id=eid and x.provider_connector_id=source.value->>'provider_connector_id';
  insert into public.station_access_information(station_id,instructions,evidence_source) values(sid,r->>'instructions',r->>'source_url')
   on conflict(station_id) do update set instructions=excluded.instructions;
  update public.provider_station_references set last_imported_at=now(),raw_reference=r->>'source_url' where provider_id='ocm' and station_id=sid;
  counted=counted+1;
 end loop;
 update public.data_providers set enabled=true,last_success_at=now(),last_error_code=null where id='ocm';
 return counted;
end;$$;
revoke all on function public.charging_connector_status(public.evse_connectors),public.charging_station_document(public.charging_stations),public.discover_charging_stations(jsonb),public.charging_station_by_id(uuid),public.claim_charging_sync(uuid),public.import_ocm_stations_v2(jsonb) from public;
revoke all on function public.charging_station_is_favorite(uuid) from public;
grant execute on function public.charging_station_is_favorite(uuid),public.charging_connector_status(public.evse_connectors),public.charging_station_document(public.charging_stations),public.discover_charging_stations(jsonb),public.charging_station_by_id(uuid) to anon,authenticated,service_role;
grant execute on function public.claim_charging_sync(uuid),public.import_ocm_stations_v2(jsonb) to authenticated,service_role;
revoke execute on function public.import_ocm_stations(jsonb) from authenticated;
commit;
