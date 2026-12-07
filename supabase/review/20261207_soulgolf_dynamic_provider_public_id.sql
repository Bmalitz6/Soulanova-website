-- REVIEW ONLY — Soulanova Development project rhkaerduobytsmezllpe.
-- Additive compatibility correction for the Session 5 dynamic provider PublicId contract.
-- No hosted execution is authorized by this file. No licensed course payload is stored.
begin;

do $migration$
declare
  item record;
  fixed_constraint text;
  fixed_constraint_count integer;
  definition text;
  updated_definition text;
  old_guard constant text := 'p_public_id is distinct from ''2XS4FGGP''';
  new_guard constant text := 'p_public_id is null or p_public_id !~ ''^[-A-Za-z0-9_:]{1,150}$''';
begin
  for item in select * from (values
    ('soulgolf_device_course_cache_bindings','sg_device_course_cache_bindings_public_id_format'),
    ('soulgolf_device_cache_challenges','sg_device_cache_challenges_public_id_format'),
    ('soulgolf_device_cache_binding_update_challenges','sg_cache_binding_update_challenges_public_id_format'),
    ('soulgolf_device_course_cache_registration_challenges','sg_course_cache_registration_challenges_public_id_format')
  ) as expected(table_name,new_constraint_name)
  loop
    select count(*),min(c.conname::text) into fixed_constraint_count,fixed_constraint
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_attribute a on a.attrelid=c.conrelid and a.attname='public_id' and not a.attisdropped
    where c.conrelid=pg_catalog.to_regclass('public.'||item.table_name)
      and c.contype='c' and c.conkey=array[a.attnum]::smallint[]
      and pg_catalog.pg_get_constraintdef(c.oid) like '%2XS4FGGP%';
    if fixed_constraint_count <> 1 then
      raise exception 'expected exactly one fixed PublicId constraint on %, found %',item.table_name,fixed_constraint_count;
    end if;
    if exists (
      select 1 from pg_catalog.pg_constraint c
      where c.conrelid=pg_catalog.to_regclass('public.'||item.table_name)
        and c.conname=item.new_constraint_name
    ) then
      raise exception 'dynamic PublicId constraint already exists on %',item.table_name;
    end if;
    execute pg_catalog.format('alter table public.%I drop constraint %I',item.table_name,fixed_constraint);
    execute pg_catalog.format('alter table public.%I add constraint %I check (public_id ~ %L)',
      item.table_name,item.new_constraint_name,'^[-A-Za-z0-9_:]{1,150}$');
  end loop;

  foreach definition in array array[
    'public.consume_soulgolf_device_cache_binding_update(text,uuid,text,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)',
    'public.register_soulgolf_device_course_cache_binding(text,uuid,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)'
  ] loop
    -- Preserve each installed function verbatim except its fixed-course guard.
    definition := pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(definition));
    if definition is null or pg_catalog.strpos(definition,old_guard)=0 then
      raise exception 'expected fixed PublicId guard not found in RPC';
    end if;
    updated_definition := pg_catalog.replace(definition,old_guard,new_guard);
    if updated_definition=definition or pg_catalog.strpos(updated_definition,old_guard)>0 then
      raise exception 'dynamic PublicId guard replacement was incomplete';
    end if;
    execute updated_definition;
  end loop;
end;
$migration$;

commit;
