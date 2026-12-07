begin;

-- Intentionally callable only by authenticated owners. No user ID, role, or
-- arbitrary profile data is accepted; defaults are added, never overwritten.
create function public.repair_own_account() returns void
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); owner_name text;
begin
  if owner_id is null then
    raise exception 'authentication required' using errcode='42501';
  end if;
  select left(coalesce(u.raw_user_meta_data->>'full_name',''),100)
    into owner_name from auth.users u where u.id=owner_id;
  if not found then
    raise exception 'account not found' using errcode='42501';
  end if;
  insert into public.profiles(id,full_name) values(owner_id,owner_name)
    on conflict(id) do nothing;
  insert into public.user_preferences(user_id) values(owner_id)
    on conflict(user_id) do nothing;
  insert into public.account_roles(user_id,role) values(owner_id,'driver')
    on conflict(user_id,role) do nothing;
  insert into public.ev_garage_settings(user_id) values(owner_id)
    on conflict(user_id) do nothing;
end;
$$;
revoke all on function public.repair_own_account() from public,anon,authenticated;
grant execute on function public.repair_own_account() to authenticated;
comment on function public.repair_own_account() is
  'Owner-only additive recovery. Uses auth.uid(); no identity/role arguments, no privilege grants or existing-value replacement.';

commit;
