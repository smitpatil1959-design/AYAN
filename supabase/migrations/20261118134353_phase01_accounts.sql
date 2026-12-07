begin;
create schema if not exists ayan_private;
revoke all on schema ayan_private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  avatar_url text check (avatar_url is null or (avatar_url like 'https://%' and char_length(avatar_url) <= 2048)),
  country_code text not null default 'IN' check (country_code ~ '^[A-Z]{2}$'),
  preferred_language text not null default 'en' check (preferred_language ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  preferred_currency text not null default 'INR' check (preferred_currency ~ '^[A-Z]{3}$'),
  preferred_distance_unit text not null default 'km' check (preferred_distance_unit in ('km','mi')),
  preferred_energy_unit text not null default 'kWh' check (preferred_energy_unit = 'kWh'),
  notification_preferences jsonb not null default '{"product_updates":false,"journey_reminders":false}'::jsonb,
  constraint valid_notification_preferences check (
    jsonb_typeof(notification_preferences) = 'object'
    and notification_preferences ?& array['product_updates','journey_reminders']
    and notification_preferences - 'product_updates' - 'journey_reminders' = '{}'::jsonb
    and jsonb_typeof(notification_preferences->'product_updates') = 'boolean'
    and jsonb_typeof(notification_preferences->'journey_reminders') = 'boolean'
  )
);
create table public.account_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('driver','platform_administrator')),
  created_at timestamptz not null default now(),
  primary key (user_id,role)
);
-- Primary keys already index every owner lookup and foreign key here.
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.account_roles enable row level security;
revoke all on public.profiles,public.user_preferences,public.account_roles from public,anon,authenticated;
grant select on public.profiles,public.user_preferences,public.account_roles to authenticated;
grant update(full_name,avatar_url,country_code,preferred_language) on public.profiles to authenticated;
grant update(preferred_currency,preferred_distance_unit,preferred_energy_unit,notification_preferences) on public.user_preferences to authenticated;
grant all on public.profiles,public.user_preferences,public.account_roles to service_role;
create policy profiles_read_own on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy preferences_read_own on public.user_preferences for select to authenticated using ((select auth.uid()) = user_id);
create policy preferences_update_own on public.user_preferences for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy roles_read_own on public.account_roles for select to authenticated using ((select auth.uid()) = user_id);
-- No client insert/update/delete policy or grants exist for roles.

create function ayan_private.touch_profile() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger profiles_updated_at before update on public.profiles for each row execute function ayan_private.touch_profile();

-- This internal auth trigger needs elevated privileges to provision the initial rows.
-- It is not an RPC; no browser role may execute it or access its schema.
create function ayan_private.provision_account() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,full_name) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',''),100));
  insert into public.user_preferences(user_id) values(new.id);
  insert into public.account_roles(user_id,role) values(new.id,'driver');
  return new;
end;
$$;
revoke all on function ayan_private.provision_account() from public,anon,authenticated;
revoke all on function ayan_private.touch_profile() from public,anon,authenticated;
create trigger ayan_auth_user_created after insert on auth.users for each row execute function ayan_private.provision_account();

-- Additive provisioning for accounts created before this migration.
insert into public.profiles(id,full_name) select id,left(coalesce(raw_user_meta_data->>'full_name',''),100) from auth.users on conflict(id) do nothing;
insert into public.user_preferences(user_id) select id from public.profiles on conflict(user_id) do nothing;
insert into public.account_roles(user_id,role) select id,'driver' from public.profiles on conflict(user_id,role) do nothing;
commit;
