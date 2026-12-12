begin;

create table public.membership_app_builds (
  member_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios','android')),
  app_version text not null check (app_version ~ '^[0-9]+([.][0-9]+){0,3}$' and length(app_version) <= 24),
  build_number text not null check (build_number ~ '^[0-9]+([.][0-9]+){0,3}$' and length(build_number) <= 24),
  last_seen_at timestamptz not null default now(),
  primary key (member_id, platform)
);
alter table public.membership_app_builds enable row level security;
revoke all on public.membership_app_builds from public, anon, authenticated;

create function public.membership_report_app_build(p_platform text, p_app_version text, p_build_number text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from auth.users where id = auth.uid() and not is_anonymous and deleted_at is null
  ) then
    raise exception 'Member sign-in required' using errcode = '42501';
  end if;
  insert into public.membership_app_builds as b (member_id, platform, app_version, build_number)
  values (auth.uid(), p_platform, p_app_version, p_build_number)
  on conflict (member_id, platform) do update set app_version = excluded.app_version,
    build_number = excluded.build_number, last_seen_at = now();
end;
$$;

create function public.membership_admin_directory(p_actor uuid, p_query text, p_enrollment text, p_offset integer)
returns table (member_id uuid, name text, email text, phone text, enrollments text[],
  access_until timestamptz, builds jsonb, is_test_account boolean)
language sql stable security definer set search_path = '' as $$
  with members as (
    select u.id, u.email::text, coalesce(u.phone::text, nullif(u.raw_user_meta_data->>'phone','')) as phone,
      coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''),
        nullif(concat_ws(' ', coalesce(u.raw_user_meta_data->>'first_name', u.raw_user_meta_data->>'firstName'),
                                coalesce(u.raw_user_meta_data->>'last_name', u.raw_user_meta_data->>'lastName')), '')) as name,
      u.created_at
    from auth.users u
    where not u.is_anonymous and u.deleted_at is null
      and exists (select 1 from public.membership_admin_roles where member_id=p_actor
        and role_key='platform_admin' and revoked_at is null)
  ), filtered as (
    select m.*, array_remove(array[
      case when exists (select 1 from public.membership_friends_eligibility f where f.member_id=m.id and f.revoked_at is null) then 'friends' end,
      case when 'soulanova_vip'=any(e.plans) then 'vip' end,
      case when 'soulanova_monthly'=any(e.plans) then 'monthly' end,
      case when 'soulanova_annual'=any(e.plans) then 'annual' end
    ],null) as enrollments, e.access_until
    from members m
    cross join lateral (
      select array_agg(x.plan_key) as plans, max(x.access_until) as access_until
      from public.membership_entitlements x
      where x.member_id=m.id and x.entitlement_key='soulanova_all_access'
        and x.status in ('active','grace','billing_issue','canceled') and x.access_until > now()
        and ((x.provider='revenuecat' and x.plan_key in ('soulanova_monthly','soulanova_annual'))
          or (x.provider='soulanova_vip' and x.plan_key='soulanova_vip'))
    ) e
    where coalesce(p_query,'')='' or strpos(lower(concat_ws(' ', m.name,m.email,m.phone,m.id)),lower(p_query))>0
  )
  select m.id,m.name,m.email,m.phone,m.enrollments,m.access_until,
    coalesce((select jsonb_agg(jsonb_build_object('platform',b.platform,'version',b.app_version,
      'build',b.build_number,'seenAt',b.last_seen_at) order by b.platform)
      from public.membership_app_builds b where b.member_id=m.id),'[]'::jsonb),
    coalesce((select f.is_test_account from public.membership_admin_member_flags f where f.member_id=m.id),false)
  from filtered m
  where p_enrollment is null or p_enrollment=any(m.enrollments)
    or (p_enrollment='none' and cardinality(m.enrollments)=0)
  order by m.created_at desc,m.id
  limit 26 offset greatest(coalesce(p_offset,0),0);
$$;

alter table public.membership_admin_panel_audit drop constraint membership_admin_panel_audit_action_check;
alter table public.membership_admin_panel_audit add constraint membership_admin_panel_audit_action_check
  check (action in ('mark_test_account','unmark_test_account','friends_approve','friends_revoke','vip_revoke','suspend','unsuspend','vip_extend','delete_member'));

-- Keep initial invitations at six months while allowing audited extensions.
alter table public.membership_vip_invitations
  add column admin_extended_until timestamptz;
alter table public.membership_vip_invitations drop constraint membership_vip_invitations_check1;
alter table public.membership_vip_invitations add constraint membership_vip_expiry_limit
  check (expires_at is null or expires_at <= greatest(accepted_at + interval '6 months',admin_extended_until));

create function public.membership_admin_extend_vip(p_actor uuid, p_member uuid, p_invitation uuid, p_request uuid, p_days integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invitation public.membership_vip_invitations%rowtype;
  deadline timestamptz;
  prior public.membership_admin_panel_audit%rowtype;
begin
  if p_days is null or p_days not between 1 and 365 or not exists (
    select 1 from public.membership_admin_roles where member_id=p_actor and role_key='platform_admin' and revoked_at is null
  ) then return 'rejected'; end if;
  select * into invitation from public.membership_vip_invitations
    where id=p_invitation and member_id=p_member and revoked_at is null and accepted_at is not null for update;
  if not found then return 'not_found'; end if;
  deadline := greatest(invitation.expires_at,now()) + make_interval(days=>p_days);
  insert into public.membership_admin_panel_audit(actor,subject,request_id,action,outcome,details,completed_at)
    values(p_actor,p_member,p_request,'vip_extend','succeeded',
      jsonb_build_object('days',p_days,'invitationId',p_invitation,'accessUntil',deadline),now())
    on conflict (actor,request_id) do nothing;
  if not found then
    select * into prior from public.membership_admin_panel_audit where actor=p_actor and request_id=p_request;
    if prior.subject=p_member and prior.action='vip_extend' and prior.outcome='succeeded'
      and prior.details->>'invitationId'=p_invitation::text and prior.details->>'days'=p_days::text then return 'ok'; end if;
    return 'rejected';
  end if;
  update public.membership_entitlements set access_until=deadline,status='active',updated_at=now()
    where member_id=p_member and provider='soulanova_vip' and provider_subscription_id='vip:'||p_invitation::text
      and status in ('active','expired');
  if not found then raise exception 'VIP entitlement unavailable'; end if;
  update public.membership_vip_invitations set expires_at=deadline,admin_extended_until=deadline where id=p_invitation;
  return 'ok';
end;
$$;

revoke all on function public.membership_report_app_build(text,text,text) from public, anon, authenticated;
grant execute on function public.membership_report_app_build(text,text,text) to authenticated;
revoke all on function public.membership_admin_directory(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.membership_admin_directory(uuid,text,text,integer) to service_role;
revoke all on function public.membership_admin_extend_vip(uuid,uuid,uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.membership_admin_extend_vip(uuid,uuid,uuid,uuid,integer) to service_role;

commit;
