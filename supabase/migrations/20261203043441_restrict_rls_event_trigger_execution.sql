begin;
-- Reconciled with the existing hosted migration; do not reapply it there.
do $managed_helper$
begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
  execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
 end if;
end;
$managed_helper$;
commit;
