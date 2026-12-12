-- READ ONLY — Soulanova Development project rhkaerduobytsmezllpe.
with expected(table_name) as (values
 ('soulgolf_device_course_cache_bindings'),
 ('soulgolf_device_cache_challenges'),
 ('soulgolf_device_cache_binding_update_challenges'),
 ('soulgolf_device_course_cache_registration_challenges')
), constraint_checks as (
 select e.table_name,c.convalidated,pg_catalog.pg_get_constraintdef(c.oid) as definition
 from expected e left join pg_catalog.pg_constraint c on c.conrelid=pg_catalog.to_regclass('public.'||e.table_name)
   and c.contype='c' and c.conkey=(select array[a.attnum]::smallint[] from pg_catalog.pg_attribute a
     where a.attrelid=c.conrelid and a.attname='public_id' and not a.attisdropped)
   and pg_catalog.pg_get_constraintdef(c.oid) like '%2XS4FGGP%'
), function_checks as (
 select p.oid::regprocedure::text as signature,pg_catalog.pg_get_functiondef(p.oid) as definition
 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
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
select 'expected_fixed_check_constraints' as check_name,
       count(*) filter(where convalidated and definition like '%2XS4FGGP%')=4 as ok,
       count(*) as observed
from constraint_checks
union all
select 'expected_atomic_rpcs_with_fixed_guard',count(*)=2 and bool_and(definition like '%p_public_id is distinct from ''2XS4FGGP''%'),count(*)
from function_checks
union all
select 'existing_public_ids_fit_dynamic_contract',coalesce(bool_and(invalid_ids=0),false),count(*)
from row_checks;
