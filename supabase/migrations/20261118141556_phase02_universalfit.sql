begin;
create table public.ev_categories(id text primary key check(id ~ '^[a-z0-9_]{1,100}$'),label text not null check(length(label) between 1 and 100),family text not null);
insert into public.ev_categories(id,label,family) values
('bicycle','Electric bicycle','two_wheeler'),('scooter','Electric scooter','two_wheeler'),('motorcycle','Electric motorcycle','two_wheeler'),
('rickshaw','E-rickshaw','three_wheeler'),('passenger_auto','Electric passenger auto','three_wheeler'),('cargo_three_wheeler','Cargo three-wheeler','three_wheeler'),
('hatchback','Electric hatchback','four_wheeler'),('sedan','Electric sedan','four_wheeler'),('suv','Electric SUV','four_wheeler'),('taxi','Electric taxi','four_wheeler'),('mpv','Electric MPV','four_wheeler'),
('van','Electric van','commercial'),('delivery_van','Electric delivery van','commercial'),('bus','Electric bus','commercial'),('truck','Electric truck','commercial'),('other_commercial','Other commercial EV','commercial');

create function public.ev_valid_specs(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; n numeric;
begin
 if jsonb_typeof(v) <> 'object' then return false; end if;
 for k in select jsonb_object_keys(v) loop
  if k not in ('battery_nominal_kwh','battery_usable_kwh','range_km','range_cycle','energy_kwh_per_100km','battery_configuration','removable','swappable') then return false; end if;
 end loop;
 foreach k in array array['battery_nominal_kwh','battery_usable_kwh','range_km','energy_kwh_per_100km'] loop
  if v->k is not null and v->k <> 'null'::jsonb then
   if jsonb_typeof(v->k)<>'number' then return false; end if;
   n=(v->>k)::numeric; if n<=0 or n>(case when k='range_km' then 10000 when k='energy_kwh_per_100km' then 1000 else 5000 end) then return false;end if;
  end if;
 end loop;
 if (v->>'battery_usable_kwh')::numeric > (v->>'battery_nominal_kwh')::numeric then return false;end if;
 if v ? 'removable' and v->'removable'<>'null'::jsonb and jsonb_typeof(v->'removable')<>'boolean' then return false;end if;
 if v ? 'swappable' and v->'swappable'<>'null'::jsonb and jsonb_typeof(v->'swappable')<>'boolean' then return false;end if;
 foreach k in array array['range_cycle','battery_configuration'] loop
  if v->k is not null and v->k<>'null'::jsonb and jsonb_typeof(v->k)<>'string' then return false;end if;
 end loop;
 if length(v->>'range_cycle')>100 or length(v->>'battery_configuration')>300 then return false;end if;
 return true;
exception when others then return false;
end;$$;
create function public.ev_valid_capability(v jsonb, expected text) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; n numeric;
begin
 if jsonb_typeof(v)<>'object' or v->>'provenance' is distinct from expected or v->>'mode' is null or v->>'mode' not in ('AC','DC','PORTABLE','REMOVABLE','SWAP') then return false;end if;
 foreach k in array array['voltage_min','voltage_max','current_min','current_max','power_max_kw','frequency_hz'] loop
  if v->k is not null and v->k<>'null'::jsonb then
   if jsonb_typeof(v->k)<>'number' then return false;end if;
   n=(v->>k)::numeric; if n<0 or (n=0 and k<>'current_min') or n>(case when k like 'voltage_%' then 5000 when k='frequency_hz' then 100 else 10000 end) then return false;end if;
  end if;
 end loop;
 if (v->>'voltage_min')::numeric > (v->>'voltage_max')::numeric then return false;end if;
 foreach k in array array['protocols','phases','required_equipment','available_equipment','source_references'] loop
  if v->k is not null and v->k<>'null'::jsonb then if jsonb_typeof(v->k)<>'array' then return false;end if;if jsonb_array_length(v->k)>20 then return false;end if;end if;
 end loop;
 if (v->>'current_min')::numeric > (v->>'current_max')::numeric then return false;end if;
 if length(v::text)>16000 then return false;end if;
 return true;
exception when others then return false;
end;$$;

create table public.ev_data_sources(id uuid primary key default gen_random_uuid(),publisher text not null check(length(publisher) between 1 and 150),reference text not null check(length(reference) between 1 and 2048),verified_at timestamptz,applicability text not null default '' check(length(applicability)<=1000),created_at timestamptz not null default now());
create table public.ev_manufacturers(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 100),market text not null check(market ~ '^[A-Z]{2}$'),published boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(name,market));
create table public.ev_models(id uuid primary key default gen_random_uuid(),manufacturer_id uuid not null references public.ev_manufacturers(id) on delete restrict,name text not null check(length(name) between 1 and 100),category_id text not null references public.ev_categories(id),published boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(manufacturer_id,name,category_id));
create index ev_models_category on public.ev_models(category_id);
create table public.ev_variants(id uuid primary key default gen_random_uuid(),model_id uuid not null references public.ev_models(id) on delete restrict,name text not null check(length(name) between 1 and 100),year_from integer check(year_from between 1900 and 2100),year_to integer check(year_to between 1900 and 2100),specs jsonb not null default '{}' check(public.ev_valid_specs(specs)),source_id uuid not null references public.ev_data_sources(id) on delete restrict,verification_status text not null default 'unreviewed' check(verification_status in ('verified','unreviewed')),verified_at timestamptz,published boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),check(year_to is null or year_from is null or year_to>=year_from),check(not published or (verification_status='verified' and verified_at is not null)));
create index ev_variants_model on public.ev_variants(model_id);
create index ev_variants_source on public.ev_variants(source_id);
create table public.ev_charging_capabilities(id uuid primary key default gen_random_uuid(),variant_id uuid not null references public.ev_variants(id) on delete cascade,capability jsonb not null check(public.ev_valid_capability(capability,'verified')),source_id uuid not null references public.ev_data_sources(id) on delete restrict,created_at timestamptz not null default now());
create index ev_capabilities_variant on public.ev_charging_capabilities(variant_id);
create index ev_capabilities_source on public.ev_charging_capabilities(source_id);
create table public.ev_interface_relationships(id uuid primary key default gen_random_uuid(),vehicle_interface text not null,equipment_interface text not null,mode text not null check(mode in ('AC','DC','PORTABLE','REMOVABLE','SWAP')),requirements jsonb not null,source_id uuid not null references public.ev_data_sources(id),published boolean not null default false);
create index ev_relationships_source on public.ev_interface_relationships(source_id);
-- No compatibility relationship is seeded. Broad standard labels imply no adapter/interoperability rule.

create table public.user_vehicles(
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 catalog_variant_id uuid references public.ev_variants(id) on delete restrict,category_id text not null references public.ev_categories(id),
 manufacturer text not null check(length(manufacturer) between 1 and 100),model text not null check(length(model) between 1 and 100),variant text not null default '' check(length(variant)<=100),
 nickname text not null default '' check(length(nickname)<=80),model_year integer check(model_year between 1900 and 2100),notes text not null default '' check(length(notes)<=1000),
 specs jsonb not null default '{}' check(public.ev_valid_specs(specs)),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(user_id,id)
);
create index user_vehicles_owner_created on public.user_vehicles(user_id,created_at desc,id);
create index user_vehicles_variant on public.user_vehicles(catalog_variant_id);
create index user_vehicles_category on public.user_vehicles(category_id);
create table public.user_custom_charging_capabilities(id uuid primary key default gen_random_uuid(),user_vehicle_id uuid not null references public.user_vehicles(id) on delete cascade,capability jsonb not null check(public.ev_valid_capability(capability,'user_supplied')),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index custom_capabilities_vehicle on public.user_custom_charging_capabilities(user_vehicle_id);
-- One owner row represents both selections. Composite FKs forbid references to another owner's EV.
-- Updating one UUID atomically replaces the previous default; no competing boolean rows exist.
create table public.ev_garage_settings(user_id uuid primary key references public.profiles(id) on delete cascade,default_vehicle_id uuid,active_vehicle_id uuid,
 foreign key(user_id,default_vehicle_id) references public.user_vehicles(user_id,id) on delete set null(default_vehicle_id),
 foreign key(user_id,active_vehicle_id) references public.user_vehicles(user_id,id) on delete set null(active_vehicle_id));
create index garage_default_vehicle on public.ev_garage_settings(default_vehicle_id);
create index garage_active_vehicle on public.ev_garage_settings(active_vehicle_id);

-- Catalog policies use existing immutable account role assignments; user metadata is never consulted.
do $$declare t text;begin
 foreach t in array array['ev_categories','ev_data_sources','ev_manufacturers','ev_models','ev_variants','ev_charging_capabilities','ev_interface_relationships'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to anon,authenticated',t);
  execute format('grant insert,update,delete on public.%I to authenticated',t);
  execute format('create policy catalog_admin on public.%I for all to authenticated using (exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role=''platform_administrator'')) with check (exists(select 1 from public.account_roles where user_id=(select auth.uid()) and role=''platform_administrator''))',t);
 end loop;
end$$;
create policy category_read on public.ev_categories for select to anon,authenticated using(true);
create policy source_read on public.ev_data_sources for select to anon,authenticated using(verified_at is not null);
create policy manufacturer_read on public.ev_manufacturers for select to anon,authenticated using(published);
create policy model_read on public.ev_models for select to anon,authenticated using(published and exists(select 1 from public.ev_manufacturers m where m.id=manufacturer_id and m.published));
create policy variant_read on public.ev_variants for select to anon,authenticated using(published and verification_status='verified' and verified_at is not null and exists(select 1 from public.ev_models m where m.id=model_id and m.published) and exists(select 1 from public.ev_data_sources s where s.id=source_id and s.verified_at is not null));
create policy capability_read on public.ev_charging_capabilities for select to anon,authenticated using(exists(select 1 from public.ev_variants v where v.id=variant_id and v.published) and exists(select 1 from public.ev_data_sources s where s.id=source_id and s.verified_at is not null));
create policy relationship_read on public.ev_interface_relationships for select to anon,authenticated using(published and exists(select 1 from public.ev_data_sources s where s.id=source_id and s.verified_at is not null));

-- anon cannot query the private role table even through a public read policy.
-- Restrict the administrator policy to authenticated; PostgreSQL selects applicable policies by role.
do $$declare t text;begin
 foreach t in array array['user_vehicles','user_custom_charging_capabilities','ev_garage_settings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end$$;
grant select,insert,delete on public.user_vehicles to authenticated;
grant update(nickname,model_year,notes,specs) on public.user_vehicles to authenticated;
grant select,insert,delete on public.user_custom_charging_capabilities to authenticated;
grant select,insert,update on public.ev_garage_settings to authenticated;
create policy garage_read_own on public.user_vehicles for select to authenticated using(user_id=(select auth.uid()));
create policy garage_insert_own on public.user_vehicles for insert to authenticated with check(user_id=(select auth.uid()) and (catalog_variant_id is null or exists(select 1 from public.ev_variants v where v.id=catalog_variant_id and v.published)));
create policy garage_update_own on public.user_vehicles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy garage_delete_own on public.user_vehicles for delete to authenticated using(user_id=(select auth.uid()));
create policy custom_capability_own on public.user_custom_charging_capabilities for all to authenticated using(exists(select 1 from public.user_vehicles v where v.id=user_vehicle_id and v.user_id=(select auth.uid()))) with check(exists(select 1 from public.user_vehicles v where v.id=user_vehicle_id and v.user_id=(select auth.uid())));
create policy selections_own on public.ev_garage_settings for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create trigger vehicle_updated_at before update on public.user_vehicles for each row execute function ayan_private.touch_profile();

create function public.ev_create_vehicle(p_vehicle jsonb,p_capabilities jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid; selected public.ev_variants; mdl public.ev_models; maker public.ev_manufacturers;
begin
 if auth.uid() is null then raise exception 'authentication required' using errcode='42501';end if;
 if jsonb_typeof(p_capabilities)<>'array' or jsonb_array_length(p_capabilities)>12 then raise exception 'invalid capabilities' using errcode='22023';end if;
 if p_vehicle->>'catalog_variant_id' is not null then
  select * into selected from public.ev_variants where id=(p_vehicle->>'catalog_variant_id')::uuid and published;
  if not found then raise exception 'variant unavailable' using errcode='22023';end if;
  select * into mdl from public.ev_models where id=selected.model_id;
  select * into maker from public.ev_manufacturers where id=mdl.manufacturer_id;
 end if;
 insert into public.user_vehicles(user_id,catalog_variant_id,category_id,manufacturer,model,variant,nickname,model_year,notes,specs)
 values(auth.uid(),selected.id,coalesce(mdl.category_id,p_vehicle->>'category_id'),coalesce(maker.name,p_vehicle->>'manufacturer'),coalesce(mdl.name,p_vehicle->>'model'),coalesce(selected.name,p_vehicle->>'variant',''),coalesce(p_vehicle->>'nickname',''),(p_vehicle->>'model_year')::integer,coalesce(p_vehicle->>'notes',''),coalesce(p_vehicle->'specs','{}')) returning id into new_id;
 insert into public.user_custom_charging_capabilities(user_vehicle_id,capability) select new_id,value from jsonb_array_elements(p_capabilities);
 insert into public.ev_garage_settings(user_id,default_vehicle_id,active_vehicle_id) values(auth.uid(),new_id,new_id) on conflict(user_id) do nothing;
 return new_id;
end;$$;
create function public.ev_update_vehicle(p_id uuid,p_patch jsonb,p_capabilities jsonb default null) returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'authentication required' using errcode='42501';end if;
 perform 1 from public.user_vehicles where id=p_id and user_id=auth.uid() for update;
 if not found then raise exception 'vehicle not found' using errcode='P0002';end if;
 update public.user_vehicles set nickname=case when p_patch?'nickname' then p_patch->>'nickname' else nickname end,model_year=case when p_patch?'model_year' then (p_patch->>'model_year')::integer else model_year end,notes=case when p_patch?'notes' then p_patch->>'notes' else notes end,specs=case when p_patch?'specs' then p_patch->'specs' else specs end where id=p_id and user_id=auth.uid();
 if p_capabilities is not null then
  if jsonb_typeof(p_capabilities)<>'array' or jsonb_array_length(p_capabilities)>12 then raise exception 'invalid capabilities' using errcode='22023';end if;
  delete from public.user_custom_charging_capabilities where user_vehicle_id=p_id;
  insert into public.user_custom_charging_capabilities(user_vehicle_id,capability) select p_id,value from jsonb_array_elements(p_capabilities);
 end if;
 return p_id;
end;$$;
create function public.ev_select_vehicle(p_id uuid,p_kind text) returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'authentication required' using errcode='42501';end if;
 if p_kind not in ('default','active') then raise exception 'invalid selection' using errcode='22023';end if;
 perform 1 from public.user_vehicles where id=p_id and user_id=auth.uid();if not found then raise exception 'vehicle not found' using errcode='P0002';end if;
 insert into public.ev_garage_settings(user_id) values(auth.uid()) on conflict(user_id) do nothing;
 if p_kind='default' then update public.ev_garage_settings set default_vehicle_id=p_id where user_id=auth.uid();
 else update public.ev_garage_settings set active_vehicle_id=p_id where user_id=auth.uid();end if;
 return p_id;
end;$$;

create function public.ev_publish_catalog(p_record jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare src uuid; maker uuid; mdl uuid; vr uuid;cap jsonb;
begin
 if not exists(select 1 from public.account_roles where user_id=auth.uid() and role='platform_administrator') then raise exception 'administrator required' using errcode='42501';end if;
 if p_record->'source'->>'verified_at' is null then raise exception 'reviewed source required' using errcode='22023';end if;
 insert into public.ev_data_sources(publisher,reference,verified_at,applicability) values(p_record->'source'->>'publisher',p_record->'source'->>'reference',(p_record->'source'->>'verified_at')::timestamptz,coalesce(p_record->'source'->>'applicability','')) returning id into src;
 insert into public.ev_manufacturers(name,market,published) values(p_record->>'manufacturer',p_record->>'market',true) on conflict(name,market) do update set published=true returning id into maker;
 insert into public.ev_models(manufacturer_id,name,category_id,published) values(maker,p_record->>'model',p_record->>'category_id',true) on conflict(manufacturer_id,name,category_id) do update set published=true returning id into mdl;
 insert into public.ev_variants(model_id,name,year_from,year_to,specs,source_id,verification_status,verified_at,published) values(mdl,p_record->>'variant',(p_record->>'year_from')::integer,(p_record->>'year_to')::integer,p_record->'specs',src,'verified',(p_record->'source'->>'verified_at')::timestamptz,true) returning id into vr;
 for cap in select value from jsonb_array_elements(p_record->'capabilities') loop
  insert into public.ev_charging_capabilities(variant_id,source_id,capability) values(vr,src,cap);
 end loop;
 return vr;
end;$$;
revoke all on function public.ev_create_vehicle(jsonb,jsonb),public.ev_update_vehicle(uuid,jsonb,jsonb),public.ev_select_vehicle(uuid,text),public.ev_publish_catalog(jsonb) from public,anon;
grant execute on function public.ev_create_vehicle(jsonb,jsonb),public.ev_update_vehicle(uuid,jsonb,jsonb),public.ev_select_vehicle(uuid,text),public.ev_publish_catalog(jsonb) to authenticated;
-- Pure validators expose no data; they are needed by check constraints for public inserts.
revoke all on function public.ev_valid_specs(jsonb),public.ev_valid_capability(jsonb,text) from public,anon;
grant execute on function public.ev_valid_specs(jsonb),public.ev_valid_capability(jsonb,text) to authenticated,service_role;
commit;
