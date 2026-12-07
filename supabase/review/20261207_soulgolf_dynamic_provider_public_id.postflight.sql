-- READ ONLY — Soulanova Development project rhkaerduobytsmezllpe.
with expected(table_name,constraint_name) as (values
 ('soulgolf_device_course_cache_bindings','sg_device_course_cache_bindings_public_id_format'),
 ('soulgolf_device_cache_challenges','sg_device_cache_challenges_public_id_format'),
 ('soulgolf_device_cache_binding_update_challenges','sg_cache_binding_update_challenges_public_id_format'),
 ('soulgolf_device_course_cache_registration_challenges','sg_course_cache_registration_challenges_public_id_format')
), constraint_checks as (
 select e.table_name,c.convalidated,pg_catalog.pg_get_constraintdef(c.oid) as definition
 from expected e left join pg_catalog.pg_constraint c
   on c.conrelid=pg_catalog.to_regclass('public.'||e.table_name) and c.conname=e.constraint_name and c.contype='c'
), function_checks as (
 select p.oid,p.oid::regprocedure::text as signature,pg_catalog.pg_get_functiondef(p.oid) as definition
 from pg_catalog.pg_proc p
 where p.oid in (
   pg_catalog.to_regprocedure('public.consume_soulgolf_device_cache_binding_update(text,uuid,text,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)'),
   pg_catalog.to_regprocedure('public.register_soulgolf_device_course_cache_binding(text,uuid,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint)')
 )
), row_checks as (
 select 'soulgolf_device_course_cache_bindings'::text as table_name,
   count(*) filter(where public_id !~ '^[-A-Za-z0-9_:]{1,150}$') as invalid_ids from public.soulgolf_device_course_cache_bindings
 union all select 'soulgolf_device_cache_challenges',count(*) filter(where public_id !~ '^[-A-Za-z0-9_:]{1,150}$') from public.soulgolf_device_cache_challenges
 union all select 'soulgolf_device_cache_binding_update_challenges',count(*) filter(where public_id !~ '^[-A-Za-z0-9_:]{1,150}$') from public.soulgolf_device_cache_binding_update_challenges
 union all select 'soulgolf_device_course_cache_registration_challenges',count(*) filter(where public_id !~ '^[-A-Za-z0-9_:]{1,150}$') from public.soulgolf_device_course_cache_registration_challenges
)
select 'dynamic_public_id_constraints' as check_name,
       count(*)=4 and bool_and(convalidated and position('[-A-Za-z0-9_:' in definition)>0 and definition not like '%2XS4FGGP%') as ok,
       count(*) as observed
from constraint_checks
union all
select 'atomic_rpcs_no_fixed_course_guard',count(*)=2 and bool_and(definition not like '%p_public_id is distinct from ''2XS4FGGP''%'
         and definition like '%p_public_id is null or p_public_id !~%'),count(*)
from function_checks
union all
select 'service_role_only_rpc_execution',count(*)=2 and bool_and(
         pg_catalog.has_function_privilege('service_role',oid,'EXECUTE')
         and not pg_catalog.has_function_privilege('anon',oid,'EXECUTE')
         and not pg_catalog.has_function_privilege('authenticated',oid,'EXECUTE')
       ),count(*)
from function_checks
union all
select 'existing_public_ids_fit_dynamic_contract',coalesce(bool_and(invalid_ids=0),false),count(*)
from row_checks;
