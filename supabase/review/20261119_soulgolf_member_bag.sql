-- REVIEW ONLY / NOT APPLIED. Development sandbox mapping only; not a Production migration. Development target and Session4 membership schema must be verified before activation.
begin;
create table public.soulgolf_member_bags (
 member_id uuid primary key references auth.users(id) on delete cascade,
 clubs jsonb not null default '[]',revision bigint not null default 0 check(revision>=0),updated_at timestamptz not null default now(),
 check(jsonb_typeof(clubs)='array' and jsonb_array_length(clubs)<=14 and octet_length(clubs::text)<=32768)
);
alter table public.soulgolf_member_bags enable row level security;
alter table public.soulgolf_member_bags force row level security;
create policy bag_owner on public.soulgolf_member_bags for all to authenticated using(member_id=(select auth.uid())) with check(member_id=(select auth.uid()));
-- RPC-only writes and reads. Clients cannot bypass validation/optimistic revision checks through REST.
revoke all on public.soulgolf_member_bags from public,anon,authenticated;
create function public.soulgolf_assert_bag_member() returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare member uuid:=auth.uid();
begin
 if member is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'BAG_AUTH_REQUIRED' using errcode='42501';end if;
 if not exists(select 1 from public.membership_entitlements e
  join public.membership_plan_catalog p on p.plan_key=e.plan_key and p.entitlement_key=e.entitlement_key and p.lifecycle_state='sandbox'
  join public.membership_product_map m on m.provider=e.underlying_store and m.provider_product_id=e.provider_product_id and m.plan_key=e.plan_key and m.entitlement_key=e.entitlement_key and m.enabled is true
  where e.member_id=member and e.underlying_store in ('stripe','app_store','play_store')
  and length(trim(e.provider_subscription_id))>0 and length(trim(e.provider_product_id))>0 and e.entitlement_key='soulanova_all_access'
  and e.provider='revenuecat' and e.plan_key in ('soulanova_monthly','soulanova_annual') and e.verified_at is not null and e.access_until>now()
  and (e.status in ('active','canceled') or (e.status='billing_issue' and e.paid_through_until>now() and e.access_until<=e.paid_through_until)
   or (e.status='grace' and e.provider_confirmed_grace is true and e.paid_through_until is not null and e.access_until<=e.paid_through_until+interval '72 hours')))
 then raise exception 'BAG_MEMBERSHIP_REQUIRED' using errcode='42501';end if;return member;
end;$$;
revoke all on function public.soulgolf_assert_bag_member() from public,anon,authenticated;
create function public.soulgolf_get_bag() returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare member uuid:=public.soulgolf_assert_bag_member();r public.soulgolf_member_bags;
begin select * into r from public.soulgolf_member_bags where member_id=member;
 return jsonb_build_object('schemaVersion',1,'memberId',member,'revision',coalesce(r.revision,0),'clubs',coalesce(r.clubs,'[]'::jsonb));end;$$;
create function public.soulgolf_save_bag(p_clubs jsonb,p_expected_revision bigint) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare member uuid:=public.soulgolf_assert_bag_member();c jsonb;ids text[]:='{}';saved_revision bigint;carry numeric;
begin
 if p_expected_revision is null or p_expected_revision<0 or p_clubs is null or jsonb_typeof(p_clubs)<>'array' or jsonb_array_length(p_clubs)>14 or octet_length(p_clubs::text)>32768 then raise exception 'BAG_INVALID';end if;
 for c in select value from jsonb_array_elements(p_clubs) loop
  if jsonb_typeof(c)<>'object' or not(c?'id' and c?'name' and c?'carryYards') or (c-'id'-'name'-'carryYards')<>'{}'::jsonb
   or jsonb_typeof(c->'id')<>'string' or length(trim(c->>'id')) not between 1 and 100
   or jsonb_typeof(c->'name')<>'string' or length(trim(c->>'name')) not between 1 and 100 or c->>'id'=any(ids)
  then raise exception 'BAG_INVALID';end if;ids:=array_append(ids,c->>'id');
  if c->'carryYards'<>'null'::jsonb then
   if jsonb_typeof(c->'carryYards')<>'number' then raise exception 'BAG_INVALID';end if;
   carry:=(c->>'carryYards')::numeric;if carry<=0 or carry>400 or carry<>round(carry,2) then raise exception 'BAG_INVALID';end if;
  end if;
 end loop;
 insert into public.soulgolf_member_bags(member_id) values(member) on conflict(member_id) do nothing;
 update public.soulgolf_member_bags set clubs=p_clubs,revision=revision+1,updated_at=now() where member_id=member and revision=p_expected_revision returning revision into saved_revision;
 if saved_revision is null then raise exception 'BAG_CONFLICT' using errcode='40001';end if;
 return jsonb_build_object('schemaVersion',1,'memberId',member,'revision',saved_revision,'clubs',p_clubs);
end;$$;
revoke all on function public.soulgolf_get_bag() from public,anon,authenticated;
revoke all on function public.soulgolf_save_bag(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.soulgolf_get_bag() to authenticated;
grant execute on function public.soulgolf_save_bag(jsonb,bigint) to authenticated;
commit;
