begin;
create table public.journeyproof_summaries (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 journey_id uuid references public.journey_plans(id) on delete set null,
 name text not null check(char_length(btrim(name)) between 1 and 100),
 summary jsonb not null check(jsonb_typeof(summary)='object' and summary @> '{"version":"journeyproof-1"}'::jsonb and octet_length(summary::text)<=500000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index journeyproof_owner_list on public.journeyproof_summaries(user_id,created_at desc,id);
alter table public.journeyproof_summaries enable row level security;
revoke all on public.journeyproof_summaries from public,anon,authenticated;
grant select,insert,update,delete on public.journeyproof_summaries to authenticated;
grant all on public.journeyproof_summaries to service_role;
create policy proof_read on public.journeyproof_summaries for select to authenticated using(user_id=(select auth.uid()));
create policy proof_insert on public.journeyproof_summaries for insert to authenticated with check(
 user_id=(select auth.uid()) and journey_id is not null and exists(select 1 from public.journey_plans j where j.id=journey_id and j.user_id=(select auth.uid())));
create policy proof_update on public.journeyproof_summaries for update to authenticated using(user_id=(select auth.uid())) with check(
 user_id=(select auth.uid()) and (journey_id is null or exists(select 1 from public.journey_plans j where j.id=journey_id and j.user_id=(select auth.uid()))));
create policy proof_delete on public.journeyproof_summaries for delete to authenticated using(user_id=(select auth.uid()));

-- No public bearer links. Only the named signed-in recipient can use the projection RPC.
create table public.journeyproof_shares (
 id uuid primary key default gen_random_uuid(),
 proof_id uuid not null references public.journeyproof_summaries(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 check(recipient_id<>owner_id),
 check(expires_at>created_at and expires_at<=created_at+interval '7 days'),
 check(created_at<=now()+interval '1 minute' and expires_at<=now()+interval '7 days 1 minute')
);
create index proof_shares_owner on public.journeyproof_shares(owner_id,proof_id,created_at desc);
create index proof_shares_recipient on public.journeyproof_shares(recipient_id,expires_at);
alter table public.journeyproof_shares enable row level security;
revoke all on public.journeyproof_shares from public,anon,authenticated;
grant select,insert,delete on public.journeyproof_shares to authenticated;
grant all on public.journeyproof_shares to service_role;
create policy share_owner_read on public.journeyproof_shares for select to authenticated using(owner_id=(select auth.uid()));
create policy share_owner_create on public.journeyproof_shares for insert to authenticated with check(
 owner_id=(select auth.uid()) and exists(select 1 from public.journeyproof_summaries p where p.id=proof_id and p.user_id=(select auth.uid())));
create policy share_owner_delete on public.journeyproof_shares for delete to authenticated using(owner_id=(select auth.uid()));

create function public.received_journeyproof(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $jp$
 select jsonb_build_object(
  'id',s.id,'expires_at',s.expires_at,
  'summary',jsonb_build_object(
   'version','journeyproof-shared-1','generated_at',p.summary->>'generated_at','status',p.summary->>'status',
   'battery',jsonb_build_object('current_pct',p.summary#>'{battery,current_pct}','reserve_pct',p.summary#>'{battery,reserve_pct}',
     'arrival_pct',p.summary#>'{battery,arrival_pct}','minimum_pct',p.summary#>'{battery,minimum_pct}'),
   'distance_m',p.summary#>'{route,distance_m}','elapsed_s',p.summary#>'{route,elapsed_s}','charging_minutes',p.summary#>'{route,charging_minutes}',
   'charging_costs',coalesce((select jsonb_agg(jsonb_build_object('currency',x->>'currency','amount',x->>'amount')) from jsonb_array_elements(coalesce(p.summary->'charging_costs','[]'::jsonb)) x),'[]'::jsonb),
   'charging_cost_complete',p.summary->'charging_cost_complete',
   'stop_count',jsonb_array_length(coalesce(p.summary->'stops','[]'::jsonb)),
   'backup_count',(select count(*) from jsonb_array_elements(coalesce(p.summary->'backups','[]'::jsonb)) b where b->>'energy_feasible'='true' and b->>'alternative_station_id' is not null),
   'warnings',jsonb_build_array('Shared readiness snapshot only. Exact locations, departure time, vehicle name, station names, account details and private notes are omitted.',
    'Recalculate before travel. Battery feasibility is not a safety guarantee or a future availability confirmation.')))
 from public.journeyproof_shares s join public.journeyproof_summaries p on p.id=s.proof_id and p.user_id=s.owner_id
 where s.id=p_id and s.recipient_id=(select auth.uid()) and s.expires_at>now()
$jp$;
revoke all on function public.received_journeyproof(uuid) from public,anon;
grant execute on function public.received_journeyproof(uuid) to authenticated;
comment on function public.received_journeyproof(uuid) is 'Explicitly authorized recipient only. Whitelisted, location-free summary; no raw snapshot, owner identity or vehicle identity.';
comment on table public.journeyproof_summaries is 'Private readiness snapshots. Recomputed by API on generation; never a safety certification.';
commit;
