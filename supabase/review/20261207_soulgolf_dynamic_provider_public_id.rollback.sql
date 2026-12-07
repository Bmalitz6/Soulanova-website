-- REVIEW ONLY — guarded rollback for 20261207_soulgolf_dynamic_provider_public_id.sql.
-- Refuses rollback after any non-Stony PublicId has been persisted.
begin;

do $rollback$
declare
  definition text;
  updated_definition text;
  new_guard constant text := 'p_public_id is null or p_public_id !~ ''^[-A-Za-z0-9_:]{1,150}$''';
  old_guard constant text := 'p_public_id is distinct from ''2XS4FGGP''';
  table_name text;
  invalid_count bigint;
begin
  foreach table_name in array array[
    'soulgolf_device_course_cache_bindings',
    'soulgolf_device_cache_challenges',
    'soulgolf_device_cache_binding_update_challenges',
    'soulgolf_device_course_cache_registration_challenges'
  ] loop
    execute format('select count(*) from public.%I where public_id <> %L',table_name,'2XS4FGGP') into invalid_count;
    if invalid_count <> 0 then
      raise exception 'rollback refused: non-Stony provider identity exists in %',table_name;
    end if;
  end loop;

  foreach definition in array array[
    'public.consume_soulgolf_device_cache_binding_update(text,uuid,text,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)',
    'public.register_soulgolf_device_course_cache_binding(text,uuid,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)'
  ] loop
    definition := pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(definition));
    if definition is null or pg_catalog.strpos(definition,new_guard)=0 then
      raise exception 'rollback refused: expected dynamic PublicId guard missing from RPC';
    end if;
    updated_definition := pg_catalog.replace(definition,new_guard,old_guard);
    if updated_definition=definition or pg_catalog.strpos(updated_definition,new_guard)>0 then
      raise exception 'rollback refused: RPC guard restoration was incomplete';
    end if;
    execute updated_definition;
  end loop;

  alter table public.soulgolf_device_course_cache_bindings
    drop constraint sg_device_course_cache_bindings_public_id_format,
    add constraint sg_device_course_cache_bindings_public_id_check check (public_id = '2XS4FGGP');
  alter table public.soulgolf_device_cache_challenges
    drop constraint sg_device_cache_challenges_public_id_format,
    add constraint sg_device_cache_challenges_public_id_check check (public_id = '2XS4FGGP');
  alter table public.soulgolf_device_cache_binding_update_challenges
    drop constraint sg_cache_binding_update_challenges_public_id_format,
    add constraint sg_cache_binding_update_challenges_public_id_check check (public_id = '2XS4FGGP');
  alter table public.soulgolf_device_course_cache_registration_challenges
    drop constraint sg_course_cache_registration_challenges_public_id_format,
    add constraint sg_course_cache_registration_challenges_public_id_check check (public_id = '2XS4FGGP');
end;
$rollback$;

commit;
