-- READ ONLY. Open only in the Supabase Production project after confirming the
-- dashboard project ref is dscbavbnlubfmfhudqwy. This file makes no changes.

-- Relation, row-security, and force-row-security status (no member rows read).
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relkind,
  c.relrowsecurity as row_level_security_enabled,
  c.relforcerowsecurity as row_level_security_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'strength_workout_completions';

-- Column definitions.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'strength_workout_completions'
order by ordinal_position;

-- Constraints and their definitions.
select con.conname, con.contype, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
where con.conrelid = to_regclass('public.strength_workout_completions')
order by con.conname;

-- Existing table grants.
select grantee, privilege_type, is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'strength_workout_completions'
order by grantee, privilege_type;

-- Existing row policies (qual/with_check should constrain auth.uid() to user_id).
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'strength_workout_completions'
order by policyname;
