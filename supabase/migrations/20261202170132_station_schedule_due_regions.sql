begin;
-- Apply due-time filtering BEFORE limiting. Long-interval fresh regions must not
-- occupy every scheduler slot while later rows are already overdue.
create function public.due_charging_sync_regions(p_limit integer default 4)
returns setof public.charging_sync_regions
language sql stable security invoker set search_path = '' as $$
  select r.* from public.charging_sync_regions r
  where r.enabled
    and (r.last_success_at is null or r.last_success_at <= now() - r.refresh_seconds * interval '1 second')
    and (r.last_attempt_at is null or r.last_attempt_at < now() - interval '15 minutes')
  order by r.last_attempt_at asc nulls first,r.id
  limit least(4,greatest(coalesce(p_limit,4),1));
$$;
revoke all on function public.due_charging_sync_regions(integer) from public,anon,authenticated;
grant execute on function public.due_charging_sync_regions(integer) to service_role;
create index if not exists charging_sync_due_candidates
  on public.charging_sync_regions(last_attempt_at asc nulls first,id) where enabled;
commit;
