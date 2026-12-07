import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = new URL('../supabase/review/', import.meta.url);
const read = name => readFile(new URL(name, base), 'utf8');
const tables = [
  'soulgolf_device_course_cache_bindings',
  'soulgolf_device_cache_challenges',
  'soulgolf_device_cache_binding_update_challenges',
  'soulgolf_device_course_cache_registration_challenges',
];

test('dynamic PublicId migration replaces only the four Stony-only constraints', async () => {
  const sql = await read('20261207_soulgolf_dynamic_provider_public_id.sql');
  assert.match(sql, /^-- REVIEW ONLY/m);
  assert.match(sql, /begin;[\s\S]*commit;/i);
  for (const table of tables) {
    assert.match(sql, new RegExp(`'${table}'`));
  }
  assert.match(sql, /c\.conkey=array\[a\.attnum\]::smallint\[\]/);
  assert.match(sql, /min\(c\.conname::text\)/);
  assert.match(sql, /alter table public\.%I drop constraint %I/);
  assert.match(sql, /add constraint %I check \(public_id ~ %L\)/);
  assert.match(sql, /\^\[-A-Za-z0-9_:\]\{1,150\}\$/);
  assert.match(sql, /expected exactly one fixed PublicId constraint/);
  assert.equal((sql.match(/pg_catalog\.pg_get_functiondef/g) || []).length, 1);
  assert.equal((sql.match(/public\.(?:consume_soulgolf_device_cache_binding_update|register_soulgolf_device_course_cache_binding)\(/g) || []).length, 2);
  assert.match(sql, /p_public_id is distinct from ''2XS4FGGP''/);
  assert.match(sql, /p_public_id is null or p_public_id !~ ''\^\[-A-Za-z0-9_:\]\{1,150\}\$''/);
  assert.match(sql, /raise exception 'expected fixed PublicId guard not found in RPC'/);
  assert.doesNotMatch(sql, /drop table|truncate|delete from|update public\./i);
  assert.doesNotMatch(sql, /stracka_payload|course_geometry|licensed_course_rows/i);
});

test('preflight is read-only and checks exact current fixed constraints, RPC guards, and row compatibility', async () => {
  const sql = await read('20261207_soulgolf_dynamic_provider_public_id.preflight.sql');
  assert.match(sql, /^-- READ ONLY/m);
  assert.match(sql, /2XS4FGGP/);
  assert.match(sql, /expected_atomic_rpcs_with_fixed_guard/);
  assert.match(sql, /existing_public_ids_fit_dynamic_contract/);
  assert.match(sql, /pg_get_constraintdef/);
  assert.doesNotMatch(sql, /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i);
});

test('postflight verifies dynamic schema/RPC contract and service-role-only execution', async () => {
  const sql = await read('20261207_soulgolf_dynamic_provider_public_id.postflight.sql');
  assert.match(sql, /^-- READ ONLY/m);
  assert.match(sql, /dynamic_public_id_constraints/);
  assert.match(sql, /atomic_rpcs_no_fixed_course_guard/);
  assert.match(sql, /service_role_only_rpc_execution/);
  assert.match(sql, /existing_public_ids_fit_dynamic_contract/);
  assert.match(sql, /has_function_privilege\('service_role',oid,'EXECUTE'\)/);
  assert.match(sql, /has_function_privilege\('anon',oid,'EXECUTE'\)/);
  assert.match(sql, /has_function_privilege\('authenticated',oid,'EXECUTE'\)/);
  assert.doesNotMatch(sql, /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i);
});

test('rollback refuses to reinstate Stony-only checks after another provider ID is stored', async () => {
  const sql = await read('20261207_soulgolf_dynamic_provider_public_id.rollback.sql');
  const migration = await read('20261207_soulgolf_dynamic_provider_public_id.sql');
  assert.match(sql, /^-- REVIEW ONLY/m);
  assert.match(sql, /where public_id <> %L/);
  assert.match(sql, /rollback refused: non-Stony provider identity exists/);
  assert.match(sql, /p_public_id is null or p_public_id !~/);
  assert.match(sql, /p_public_id is distinct from ''2XS4FGGP''/);
  assert.match(sql, /begin;[\s\S]*commit;/i);
  for (const genericName of [
    'sg_device_course_cache_bindings_public_id_format',
    'sg_device_cache_challenges_public_id_format',
    'sg_cache_binding_update_challenges_public_id_format',
    'sg_course_cache_registration_challenges_public_id_format',
  ]) {
    assert.match(migration, new RegExp(`'${genericName}'`));
    assert.match(sql, new RegExp(`drop constraint ${genericName}`));
  }
  for (const restoredName of [
    'sg_device_course_cache_bindings_public_id_check',
    'sg_device_cache_challenges_public_id_check',
    'sg_cache_binding_update_challenges_public_id_check',
    'sg_course_cache_registration_challenges_public_id_check',
  ]) assert.match(sql, new RegExp(`add constraint ${restoredName}`));
});
