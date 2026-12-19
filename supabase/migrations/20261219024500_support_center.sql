begin;

create schema soulanova_support;
revoke all on schema soulanova_support from public, anon, authenticated;

create table soulanova_support.tickets (
  id uuid primary key,
  number bigint generated always as identity unique,
  member_id uuid references auth.users(id) on delete cascade,
  email text not null check (length(email) between 3 and 254),
  category text not null check (category in ('login','billing','soulgolf','watch','soulwalk','soulfuel','soulsafe','workouts','other')),
  subject text not null check (length(subject) between 1 and 120),
  description text not null check (length(description) between 10 and 4000),
  source text not null check (source in ('website','ios','android')),
  app_version text check (length(app_version) <= 32),
  app_build text check (length(app_build) <= 32),
  rate_key text check (rate_key is null or rate_key ~ '^[a-f0-9]{64}$'),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index support_ticket_member on soulanova_support.tickets (member_id,updated_at desc);
create index support_ticket_status on soulanova_support.tickets (status,updated_at desc);
create index support_ticket_created on soulanova_support.tickets (created_at desc);

create table soulanova_support.attachments (
  ticket_id uuid not null references soulanova_support.tickets on delete cascade,
  ordinal integer not null check (ordinal between 1 and 3),
  mime text not null check (mime in ('image/jpeg','image/png')),
  data bytea not null check (octet_length(data) between 1 and 786432),
  primary key (ticket_id,ordinal)
);

create table soulanova_support.messages (
  id uuid primary key,
  ticket_id uuid not null references soulanova_support.tickets on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_kind text not null check (author_kind in ('member','support')),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_message_ticket on soulanova_support.messages(ticket_id,created_at,id);

-- Mail delivery is independent of the request transaction. The lease allows a
-- scheduled worker and immediate delivery to coexist without double claims.
create table soulanova_support.mail (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references soulanova_support.tickets on delete cascade,
  message_id uuid references soulanova_support.messages on delete cascade,
  recipient text not null check (length(recipient) between 3 and 254),
  kind text not null check (kind in ('acknowledgment','new_ticket','member_reply','support_reply','resolved')),
  state text not null default 'pending' check (state in ('pending','sending','sent','failed')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index support_mail_pending on soulanova_support.mail(state,next_attempt_at);
create index support_mail_ticket on soulanova_support.mail(ticket_id,created_at);

alter table soulanova_support.tickets enable row level security;
alter table soulanova_support.attachments enable row level security;
alter table soulanova_support.messages enable row level security;
alter table soulanova_support.mail enable row level security;
revoke all on all tables in schema soulanova_support from public, anon, authenticated;
revoke all on all sequences in schema soulanova_support from public, anon, authenticated;

create function soulanova_support.is_admin(p_actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null);
$$;

create function soulanova_support.ticket_json(t soulanova_support.tickets, p_admin boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',t.id,'reference','SN-'||lpad(t.number::text,greatest(6,length(t.number::text)),'0'),
    'category',t.category,'subject',t.subject,'status',t.status,'source',t.source,
    'appVersion',t.app_version,'appBuild',t.app_build,'createdAt',t.created_at,'updatedAt',t.updated_at,'version',t.version,
    'attachmentCount',(select count(*) from soulanova_support.attachments a where a.ticket_id=t.id))
    || case when p_admin then jsonb_build_object('email',t.email,'memberId',t.member_id) else '{}'::jsonb end;
$$;

create function public.soulanova_support_submit(p_actor uuid,p_email text,p_id uuid,p_category text,p_subject text,p_description text,
  p_source text,p_app_version text,p_app_build text,p_rate_key text,p_attachments jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t soulanova_support.tickets; image jsonb; n integer:=0; bytes bytea;
begin
  if p_id is null or p_email is null or p_email<>lower(trim(p_email)) or length(p_email)>254
     or p_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$'
     or p_rate_key is null or p_rate_key !~ '^[a-f0-9]{64}$'
     or p_attachments is null or jsonb_typeof(p_attachments)<>'array' or jsonb_array_length(p_attachments)>3 then
    raise exception using errcode='P0001',message='SUPPORT_INVALID';
  end if;
  -- Serialize submissions to enforce guest and aggregate limits even under concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(70315411);
  select * into t from soulanova_support.tickets where id=p_id;
  if found then
    if t.member_id is distinct from p_actor or t.email<>p_email then
      raise exception using errcode='P0001',message='SUPPORT_CONFLICT';
    end if;
    return soulanova_support.ticket_json(t,false);
  end if;
  if (select count(*) from soulanova_support.tickets where email=p_email and created_at>now()-interval '1 day') >= (case when p_actor is null then 3 else 8 end)
     or (select count(*) from soulanova_support.tickets where rate_key=p_rate_key and created_at>now()-interval '1 hour') >=20
     or (select count(*) from soulanova_support.tickets where created_at>now()-interval '1 hour') >=120 then
    raise exception using errcode='P0001',message='SUPPORT_RATE_LIMIT';
  end if;
  update soulanova_support.tickets set rate_key=null where rate_key is not null and created_at<now()-interval '1 day';
  insert into soulanova_support.tickets(id,member_id,email,category,subject,description,source,app_version,app_build,rate_key)
    values(p_id,p_actor,p_email,p_category,p_subject,p_description,p_source,p_app_version,p_app_build,p_rate_key) returning * into t;
  for image in select value from jsonb_array_elements(p_attachments) loop
    n:=n+1;
    bytes:=decode(image->>'data','base64');
    if (image->>'mime'='image/jpeg' and substring(bytes from 1 for 3)<>decode('ffd8ff','hex'))
       or (image->>'mime'='image/png' and substring(bytes from 1 for 8)<>decode('89504e470d0a1a0a','hex')) then
      raise exception using errcode='P0001',message='SUPPORT_INVALID';
    end if;
    insert into soulanova_support.attachments(ticket_id,ordinal,mime,data) values(t.id,n,image->>'mime',bytes);
  end loop;
  insert into soulanova_support.mail(ticket_id,recipient,kind) values
    (t.id,t.email,'acknowledgment'),(t.id,'support@soulanova.com','new_ticket');
  return soulanova_support.ticket_json(t,false);
end;
$$;

create function public.soulanova_support_list(p_actor uuid,p_admin boolean,p_status text,p_category text,p_search text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare rows jsonb; counts jsonb;
begin
  if p_actor is null or (p_admin and not soulanova_support.is_admin(p_actor)) then
    raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN';
  end if;
  if p_offset<0 or p_offset>100000 then raise exception using errcode='P0001',message='SUPPORT_INVALID'; end if;
  select coalesce(jsonb_agg(soulanova_support.ticket_json(page.ticket,p_admin) order by page.updated_at desc,page.id),'[]'::jsonb) into rows
  from (select t as ticket,t.updated_at,t.id from soulanova_support.tickets t where (p_admin or t.member_id=p_actor)
    and (p_status is null or t.status=p_status) and (p_category is null or t.category=p_category)
    and (p_search is null or t.subject ilike '%'||p_search||'%' or (p_admin and t.email ilike '%'||p_search||'%')
      or ('SN-'||lpad(t.number::text,greatest(6,length(t.number::text)),'0')) ilike '%'||p_search||'%')
    order by t.updated_at desc,t.id limit 26 offset p_offset) page;
  select jsonb_build_object('open',count(*) filter(where status='open'),'inProgress',count(*) filter(where status='in_progress'),
    'resolved',count(*) filter(where status='resolved')) into counts from soulanova_support.tickets t where p_admin or t.member_id=p_actor;
  return jsonb_build_object('tickets',(select coalesce(jsonb_agg(value),'[]'::jsonb) from (select value from jsonb_array_elements(rows) limit 25) x),
    'hasMore',jsonb_array_length(rows)>25,'counts',counts);
end;
$$;

create function public.soulanova_support_detail(p_actor uuid,p_admin boolean,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t soulanova_support.tickets;
begin
  if p_actor is null or (p_admin and not soulanova_support.is_admin(p_actor)) then raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN'; end if;
  select * into t from soulanova_support.tickets where id=p_id and (p_admin or member_id=p_actor);
  if not found then raise exception using errcode='P0001',message='SUPPORT_NOT_FOUND'; end if;
  return soulanova_support.ticket_json(t,p_admin)||jsonb_build_object('description',t.description,
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'author',m.author_kind,'body',m.body,'createdAt',m.created_at) order by m.created_at,m.id),'[]'::jsonb) from soulanova_support.messages m where m.ticket_id=t.id),
    'attachments',(select coalesce(jsonb_agg(jsonb_build_object('ordinal',a.ordinal,'mime',a.mime) order by a.ordinal),'[]'::jsonb) from soulanova_support.attachments a where a.ticket_id=t.id))
    || case when p_admin then jsonb_build_object('mail',(select coalesce(jsonb_agg(jsonb_build_object('kind',m.kind,'state',m.state,'attempts',m.attempts,'createdAt',m.created_at) order by m.created_at,m.id),'[]'::jsonb) from soulanova_support.mail m where m.ticket_id=t.id)) else '{}'::jsonb end;
end;
$$;

create function public.soulanova_support_attachment(p_actor uuid,p_admin boolean,p_id uuid,p_ordinal integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_actor is null or (p_admin and not soulanova_support.is_admin(p_actor)) then raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN'; end if;
  select jsonb_build_object('mime',a.mime,'data',replace(encode(a.data,'base64'),E'\n','')) into result
    from soulanova_support.attachments a join soulanova_support.tickets t on t.id=a.ticket_id
    where a.ticket_id=p_id and a.ordinal=p_ordinal and (p_admin or t.member_id=p_actor);
  if not found then raise exception using errcode='P0001',message='SUPPORT_NOT_FOUND'; end if;
  return result;
end;
$$;

create function public.soulanova_support_reply(p_actor uuid,p_admin boolean,p_id uuid,p_message_id uuid,p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t soulanova_support.tickets; existing soulanova_support.messages;
begin
  if p_actor is null or (p_admin and not soulanova_support.is_admin(p_actor)) then raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN'; end if;
  select * into t from soulanova_support.tickets where id=p_id and (p_admin or member_id=p_actor) for update;
  if not found then raise exception using errcode='P0001',message='SUPPORT_NOT_FOUND'; end if;
  select * into existing from soulanova_support.messages where id=p_message_id;
  if found then
    if existing.ticket_id<>t.id or existing.author_id is distinct from p_actor then raise exception using errcode='P0001',message='SUPPORT_CONFLICT'; end if;
    return public.soulanova_support_detail(p_actor,p_admin,p_id);
  end if;
  if (select count(*) from soulanova_support.messages m where m.ticket_id=t.id) >=100 or
     (not p_admin and (select count(*) from soulanova_support.messages m where m.author_id=p_actor and m.author_kind='member' and m.created_at>now()-interval '1 hour')>=15) then
    raise exception using errcode='P0001',message='SUPPORT_RATE_LIMIT';
  end if;
  insert into soulanova_support.messages(id,ticket_id,author_id,author_kind,body) values(p_message_id,t.id,p_actor,case when p_admin then 'support' else 'member' end,p_body);
  insert into soulanova_support.mail(ticket_id,message_id,recipient,kind) values(t.id,p_message_id,
    case when p_admin then t.email else 'support@soulanova.com' end,case when p_admin then 'support_reply' else 'member_reply' end);
  update soulanova_support.tickets set updated_at=now(),version=version+1,
    status=case when p_admin and status='open' then 'in_progress' when not p_admin and status='resolved' then 'open' else status end,
    resolved_at=case when not p_admin then null else resolved_at end where id=t.id;
  return public.soulanova_support_detail(p_actor,p_admin,p_id);
end;
$$;

create function public.soulanova_support_update(p_actor uuid,p_id uuid,p_status text,p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t soulanova_support.tickets;
begin
  if not soulanova_support.is_admin(p_actor) then raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN'; end if;
  select * into t from soulanova_support.tickets where id=p_id for update;
  if not found then raise exception using errcode='P0001',message='SUPPORT_NOT_FOUND'; end if;
  if p_status not in ('open','in_progress','resolved') then raise exception using errcode='P0001',message='SUPPORT_INVALID'; end if;
  if t.version<>p_version then raise exception using errcode='P0001',message='SUPPORT_CONFLICT'; end if;
  if t.status<>p_status then
    update soulanova_support.tickets set status=p_status,version=version+1,updated_at=now(),resolved_at=case when p_status='resolved' then now() else null end where id=t.id;
    if p_status='resolved' then insert into soulanova_support.mail(ticket_id,recipient,kind) values(t.id,t.email,'resolved'); end if;
  end if;
  return public.soulanova_support_detail(p_actor,true,p_id);
end;
$$;

create function public.soulanova_support_queue(p_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  update soulanova_support.mail set state='failed',lease_token=null,lease_until=null
    where state='sending' and lease_until<now() and attempts>=5;
  with picked as (select m.id from soulanova_support.mail m where (p_id is null or m.ticket_id=p_id) and m.attempts<5
      and ((m.state='pending' and m.next_attempt_at<=now()) or (m.state='sending' and m.lease_until<now()))
      order by m.created_at,m.id limit 6 for update skip locked),
  claimed as (update soulanova_support.mail m set state='sending',attempts=m.attempts+1,
      lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes' from picked where m.id=picked.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'lease',c.lease_token,'kind',c.kind,'recipient',c.recipient,
    'reference','SN-'||lpad(t.number::text,greatest(6,length(t.number::text)),'0'),'ticketId',t.id,'body',m.body)), '[]'::jsonb) into result
    from claimed c join soulanova_support.tickets t on t.id=c.ticket_id left join soulanova_support.messages m on m.id=c.message_id;
  return result;
end;
$$;

create function public.soulanova_support_finish_mail(p_id uuid,p_lease uuid,p_sent boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update soulanova_support.mail set state=case when p_sent then 'sent' when attempts>=5 then 'failed' else 'pending' end,
    sent_at=case when p_sent then now() else null end,next_attempt_at=now()+make_interval(mins=>greatest(1,attempts)*5),
    lease_token=null,lease_until=null where id=p_id and state='sending' and lease_token=p_lease;
  return found;
end;
$$;

create function public.soulanova_support_retry_mail(p_actor uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not soulanova_support.is_admin(p_actor) then raise exception using errcode='P0001',message='SUPPORT_FORBIDDEN'; end if;
  update soulanova_support.mail set state='pending',attempts=0,next_attempt_at=now(),lease_token=null,lease_until=null
    where ticket_id=p_id and state in ('pending','failed');
  return public.soulanova_support_detail(p_actor,true,p_id);
end;
$$;

-- The Edge Function independently verifies the member JWT and platform-admin
-- role before invoking these private, service-role-only procedures.
do $$
declare proc record;
begin
  for proc in select p.oid::regprocedure::text as signature from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'soulanova_support_%' loop
    execute 'revoke all on function '||proc.signature||' from public, anon, authenticated';
    execute 'grant execute on function '||proc.signature||' to service_role';
  end loop;
end;
$$;
revoke all on all functions in schema soulanova_support from public, anon, authenticated;

commit;
