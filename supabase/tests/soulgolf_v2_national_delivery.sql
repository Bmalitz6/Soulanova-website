-- Run in the Development project. The synthetic catalogue changes are rolled back.
begin;
do $$
declare
  first_id uuid:='ffffffff-ffff-4fff-8fff-ffffffffffff';
  second_id uuid:='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  a text:=repeat('a',64); b text:=repeat('b',64); c text:=repeat('c',64); d text:=repeat('d',64);
  before_status jsonb; body text; next_body text; second_body text; entries jsonb;
begin
  if has_function_privilege('anon','public.soulgolf_v2_read_course(uuid,text)','execute')
    or has_function_privilege('authenticated','public.soulgolf_v2_read_course_by_identity(text,text,text,text)','execute')
    or has_function_privilege('authenticated','public.soulgolf_v2_publish_catalogue(text,text,jsonb)','execute')
    or has_schema_privilege('authenticated','soulgolf_v2','usage')
    or not has_function_privilege('service_role','public.soulgolf_v2_read_course(uuid,text)','execute') then
    raise exception 'Unexpected V2 data privilege';
  end if;
  before_status:=public.soulgolf_v2_catalogue_status();
  body:=jsonb_build_object('schema','soulgolf-national-course-pack-v1','revision',a,
    'identity',jsonb_build_object('publicCourseId',first_id,'physicalHoles',9,'name','Rivér Bend Golf Club',
      'city','Fixture City','state','NY','countryCode','US','postalCode','12701'),'geometry',
    jsonb_build_object('license','ODbL-1.0','sourceURL','https://www.openstreetmap.org/copyright','holes',
      (select jsonb_agg(i) from generate_series(1,9) i)),'scorecardStatus','missing','scorecard',null)::text;
  next_body:=(body::jsonb||jsonb_build_object('revision',b))::text;
  second_body:=(body::jsonb||jsonb_build_object('revision',c,'identity',
    (body::jsonb->'identity')||jsonb_build_object('publicCourseId',second_id)))::text;
  entries:=jsonb_build_array(jsonb_build_object('courseId',first_id,'revision',a,'sha256',a,'payload',body),
    jsonb_build_object('courseId',first_id,'revision',b,'sha256',b,'payload',next_body),
    jsonb_build_object('courseId',second_id,'revision',c,'sha256',c,'payload',second_body));
  if public.soulgolf_v2_stage_course_packs(entries)->>'staged'<>'3' then raise exception 'Stage failed'; end if;
  perform public.soulgolf_v2_stage_course_packs(entries);
  if public.soulgolf_v2_read_course(first_id,null) is not null then raise exception 'Unpublished data visible'; end if;
  if public.soulgolf_v2_publish_catalogue(before_status->>'revision',a,jsonb_build_object(first_id::text,a))->>'result'<>'published' then
    raise exception 'Publish failed'; end if;
  if public.soulgolf_v2_read_course(first_id,null) is distinct from body then raise exception 'Read failed'; end if;
  if public.soulgolf_v2_read_course_by_identity('riverbendgolfclub','fixturecity','NY','12701') is distinct from body
    or public.soulgolf_v2_read_course_by_identity('riverbendgolfclub','fixturecity','NY','12702') is not null then
    raise exception 'Identity lookup did not match the active edition and exact ZIP';
  end if;
  if public.soulgolf_v2_publish_catalogue(before_status->>'revision',b,jsonb_build_object(first_id::text,b))->>'result'<>'conflict' then
    raise exception 'Stale publish succeeded'; end if;
  begin
    perform public.soulgolf_v2_publish_catalogue(a,d,jsonb_build_object(first_id::text,d));
    raise exception 'Unstaged publication succeeded';
  exception when foreign_key_violation then null;
  end;
  if public.soulgolf_v2_publish_catalogue(a,b,jsonb_build_object(first_id::text,b,second_id::text,c))->>'courseCount'<>'2' then
    raise exception 'Updated catalogue failed'; end if;
  if public.soulgolf_v2_read_course(first_id,null) is distinct from next_body or public.soulgolf_v2_read_course(first_id,a) is distinct from body then
    raise exception 'Revision selection failed'; end if;
  if public.soulgolf_v2_read_course_by_identity('riverbendgolfclub','fixturecity','NY','12701') is not null then
    raise exception 'Duplicate published course matched';
  end if;
  perform public.soulgolf_v2_publish_catalogue(b,c,jsonb_build_object(second_id::text,c));
  if public.soulgolf_v2_read_course(first_id,a) is not null then raise exception 'Withdrawn course visible'; end if;
end $$;
select 'V2 catalogue privilege, staging, atomic publication and revision checks passed' as result;
rollback;
