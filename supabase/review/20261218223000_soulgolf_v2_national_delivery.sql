-- Isolated Development delivery store. The local national SQLite database remains the source.
begin;

create schema if not exists soulgolf_v2;
revoke all on schema soulgolf_v2 from public, anon, authenticated, service_role;

create table if not exists soulgolf_v2.course_packs (
  course_id uuid not null,
  revision text not null check (revision ~ '^[a-f0-9]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  hole_count smallint not null check (hole_count in (9,18)),
  payload text not null check (octet_length(payload) between 1 and 512000),
  created_at timestamptz not null default now(),
  primary key (course_id,revision)
);

create table if not exists soulgolf_v2.catalogue (
  singleton boolean primary key default true check (singleton),
  revision text not null check (revision ~ '^[a-f0-9]{64}$'),
  course_revisions jsonb not null check (jsonb_typeof(course_revisions)='object'),
  course_count integer not null check (course_count>=0),
  hole_count integer not null check (hole_count>=0),
  published_at timestamptz
);

alter table soulgolf_v2.course_packs enable row level security;
alter table soulgolf_v2.catalogue enable row level security;
revoke all on all tables in schema soulgolf_v2 from public, anon, authenticated, service_role;

insert into soulgolf_v2.catalogue(singleton,revision,course_revisions,course_count,hole_count)
values(true,repeat('0',64),'{}'::jsonb,0,0) on conflict do nothing;

create or replace function public.soulgolf_v2_catalogue_status()
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('revision',revision,'courses',course_revisions,
    'courseCount',course_count,'holeCount',hole_count,'publishedAt',published_at)
  from soulgolf_v2.catalogue where singleton
$$;

-- Each staged revision is immutable. A retry must supply identical content.
create or replace function public.soulgolf_v2_stage_course_packs(p_packs jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare item jsonb; decoded jsonb; id uuid; rev text; sha text; body text; holes integer;
        staged integer:=0;
begin
  if jsonb_typeof(p_packs) is distinct from 'array' or jsonb_array_length(p_packs) not between 1 and 20 then
    raise exception 'Invalid V2 course pack batch' using errcode='22023';
  end if;
  for item in select value from jsonb_array_elements(p_packs) loop
    if coalesce(item->>'courseId','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
       or coalesce(item->>'revision','') !~ '^[a-f0-9]{64}$'
       or coalesce(item->>'sha256','') !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(item->'payload') is distinct from 'string' then
      raise exception 'Invalid V2 course pack identity' using errcode='22023';
    end if;
    id:=(item->>'courseId')::uuid; rev:=item->>'revision'; sha:=item->>'sha256'; body:=item->>'payload';
    if octet_length(body) not between 1 and 512000 then
      raise exception 'Invalid V2 course pack size' using errcode='22023';
    end if;
    decoded:=body::jsonb;
    if decoded->>'schema' is distinct from 'soulgolf-national-course-pack-v1'
       or decoded->'identity'->>'publicCourseId' is distinct from id::text
       or decoded->>'revision' is distinct from rev
       or decoded->'geometry'->>'license' is distinct from 'ODbL-1.0'
       or decoded->'geometry'->>'sourceURL' is distinct from 'https://www.openstreetmap.org/copyright'
       or coalesce(decoded->'identity'->>'physicalHoles','') not in ('9','18')
       or jsonb_typeof(decoded->'geometry'->'holes') is distinct from 'array'
       or coalesce(decoded->>'scorecardStatus','') not in ('published','missing','review-needed') then
      raise exception 'Invalid V2 course pack provenance' using errcode='22023';
    end if;
    holes:=(decoded->'identity'->>'physicalHoles')::integer;
    if jsonb_array_length(decoded->'geometry'->'holes')<>holes
       or (decoded->>'scorecardStatus'='published' and
          (decoded->'scorecard'->>'provider' is distinct from 'ClubScorecard' or decoded->'scorecard'->>'id' is distinct from id::text))
       or (decoded->>'scorecardStatus'<>'published' and decoded->'scorecard' is distinct from 'null'::jsonb) then
      raise exception 'Invalid V2 course pack contents' using errcode='22023';
    end if;
    insert into soulgolf_v2.course_packs(course_id,revision,payload_sha256,hole_count,payload)
      values(id,rev,sha,holes,body) on conflict do nothing;
    if not exists (select 1 from soulgolf_v2.course_packs p where p.course_id=id and p.revision=rev
      and p.payload_sha256=sha and p.payload=body) then
      raise exception 'V2 course revision content conflict' using errcode='23505';
    end if;
    staged:=staged+1;
  end loop;
  return jsonb_build_object('staged',staged);
end
$$;

-- All references must exist before the single active publication changes.
create or replace function public.soulgolf_v2_publish_catalogue(p_expected text,p_revision text,p_courses jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare previous soulgolf_v2.catalogue%rowtype; total integer; found_count integer; total_holes integer;
begin
  if coalesce(p_expected,'') !~ '^[a-f0-9]{64}$' or coalesce(p_revision,'') !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_courses) is distinct from 'object' then
    raise exception 'Invalid V2 catalogue publication' using errcode='22023';
  end if;
  select count(*) into total from jsonb_each(p_courses);
  if total not between 1 and 50000 or exists (
       select 1 from jsonb_each(p_courses) as e(key,value)
       where e.key !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
          or jsonb_typeof(e.value) is distinct from 'string'
          or (e.value #>> '{}') !~ '^[a-f0-9]{64}$') then
    raise exception 'Invalid V2 catalogue course references' using errcode='22023';
  end if;
  select * into previous from soulgolf_v2.catalogue c where singleton for update;
  if previous.revision=p_revision and previous.course_revisions=p_courses then
    return jsonb_build_object('result','unchanged','revision',previous.revision,'courseCount',previous.course_count,'holeCount',previous.hole_count);
  end if;
  if previous.revision<>p_expected or previous.revision=p_revision then
    return jsonb_build_object('result','conflict','revision',previous.revision);
  end if;
  select count(*),coalesce(sum(p.hole_count),0) into found_count,total_holes
    from jsonb_each_text(p_courses) e join soulgolf_v2.course_packs p
    on p.course_id=e.key::uuid and p.revision=e.value;
  if found_count<>total then
    raise exception 'V2 catalogue references an unstaged course revision' using errcode='23503';
  end if;
  update soulgolf_v2.catalogue set revision=p_revision,course_revisions=p_courses,course_count=total,
    hole_count=total_holes,published_at=clock_timestamp() where singleton;
  return jsonb_build_object('result','published','revision',p_revision,'courseCount',total,'holeCount',total_holes);
end
$$;

-- Previous revisions remain available for an already-started round on an eligible layout.
create or replace function public.soulgolf_v2_read_course(p_course_id uuid,p_revision text default null)
returns text language sql stable security definer set search_path=''
as $$
  select p.payload from soulgolf_v2.catalogue c join soulgolf_v2.course_packs p
    on p.course_id=p_course_id and p.revision=coalesce(p_revision,c.course_revisions->>p_course_id::text)
  where c.singleton and c.course_revisions ? p_course_id::text
$$;

revoke all on function public.soulgolf_v2_catalogue_status() from public, anon, authenticated;
revoke all on function public.soulgolf_v2_stage_course_packs(jsonb) from public, anon, authenticated;
revoke all on function public.soulgolf_v2_publish_catalogue(text,text,jsonb) from public, anon, authenticated;
revoke all on function public.soulgolf_v2_read_course(uuid,text) from public, anon, authenticated;
grant execute on function public.soulgolf_v2_catalogue_status() to service_role;
grant execute on function public.soulgolf_v2_stage_course_packs(jsonb) to service_role;
grant execute on function public.soulgolf_v2_publish_catalogue(text,text,jsonb) to service_role;
grant execute on function public.soulgolf_v2_read_course(uuid,text) to service_role;

commit;
