import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertSoulWalkOnce,
  isIsolatedSoulWalkTestWritesEnabled,
  saveSoulWalkThenRefresh,
  soulWalkSaveErrorMessage,
} from '../soulwalkPersistence.ts';

const owner = 'test-user-id';
const baseRow = (overrides = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  user_id: owner,
  week_number: 4,
  walk_mode: 'outdoor',
  fitness_level: 'beginner',
  duration_minutes: 20,
  distance_miles: 1.234,
  distance_source: 'outdoor_gps',
  steps: 4445,
  steps_source: 'manual',
  treadmill_speed_mph: null,
  treadmill_incline_percent: null,
  source: 'ios',
  ...overrides,
});

function memoryApi() {
  const rows = new Map();
  let insertCalls = 0;
  return {
    rows,
    get insertCalls() { return insertCalls; },
    currentUser: async () => ({ id: owner }),
    insert: async row => {
      insertCalls += 1;
      if (rows.has(row.id)) return { error: { code: '23505', message: 'duplicate key' } };
      rows.set(row.id, structuredClone(row));
      return { error: null };
    },
    findById: async (id, userId) => {
      const row = rows.get(id);
      return row?.user_id === userId ? { id: row.id, user_id: row.user_id } : null;
    },
  };
}

function lifecycleState() {
  const state = { saving: false, saved: false, message: '', inputSteps: '4445' };
  const transitions = [];
  return {
    state,
    transitions,
    callbacks: {
      setSaving: value => { state.saving = value; transitions.push({ ...state }); },
      onInserted: () => { state.saved = true; state.message = 'Walk saved.'; return true; },
      onInsertFailed: error => { state.message = soulWalkSaveErrorMessage(error); },
      onHistoryRefreshFailed: () => { state.message = 'Walk saved, but history could not refresh.'; },
    },
  };
}

test('outdoor completed walk preserves and reads back 4,445 manual steps', async () => {
  const api = memoryApi();
  const row = baseRow();
  const state = lifecycleState();
  const readback = [];
  const result = await saveSoulWalkThenRefresh(
    () => insertSoulWalkOnce(row, owner, api),
    async () => { readback.push(...api.rows.values()); return true; },
    state.callbacks
  );
  assert.equal(result, 'saved');
  assert.equal(readback.length, 1);
  assert.equal(readback[0].steps, 4445);
  assert.equal(readback[0].walk_mode, 'outdoor');
  assert.equal(readback[0].distance_source, 'outdoor_gps');
  assert.equal(state.state.saving, false);
  assert.equal(state.state.saved, true);
});

test('treadmill walk retains manual distance and never stores GPS distance', async () => {
  const api = memoryApi();
  const row = baseRow({
    id: '00000000-0000-4000-8000-000000000002',
    walk_mode: 'treadmill',
    fitness_level: 'advanced',
    distance_miles: 2.5,
    distance_source: 'treadmill_manual',
    treadmill_speed_mph: 4.3,
    treadmill_incline_percent: 6,
  });
  await insertSoulWalkOnce(row, owner, api);
  const [saved] = api.rows.values();
  assert.equal(saved.walk_mode, 'treadmill');
  assert.equal(saved.distance_miles, 2.5);
  assert.equal(saved.distance_source, 'treadmill_manual');
  assert.equal(saved.steps, 4445);
});

test('concurrent duplicate submissions with one stable ID retain only one walk', async () => {
  const api = memoryApi();
  const row = baseRow();
  const [first, second] = await Promise.all([
    insertSoulWalkOnce(row, owner, api),
    insertSoulWalkOnce(row, owner, api),
  ]);
  assert.equal(first, undefined);
  assert.equal(second, undefined);
  assert.equal(api.rows.size, 1);
  assert.equal(api.insertCalls, 2);
});

test('failed insert clears loading and preserves entered values without refreshing history', async () => {
  const state = lifecycleState();
  let refreshed = false;
  const result = await saveSoulWalkThenRefresh(
    async () => { throw { status: 403, message: 'permission denied' }; },
    async () => { refreshed = true; return true; },
    state.callbacks
  );
  assert.equal(result, 'failed');
  assert.equal(refreshed, false);
  assert.equal(state.state.saving, false);
  assert.equal(state.state.saved, false);
  assert.equal(state.state.inputSteps, '4445');
  assert.match(state.state.message, /denied this walk insert/i);
});

test('Save spinner ends before a slow history refresh settles', async () => {
  let finishRefresh;
  const slowRefresh = new Promise(resolve => { finishRefresh = resolve; });
  const state = lifecycleState();
  const operation = saveSoulWalkThenRefresh(async () => {}, () => slowRefresh, state.callbacks);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.state.saved, true);
  assert.equal(state.state.saving, false);
  assert.equal(state.transitions.some(item => item.saving), true);
  finishRefresh(true);
  assert.equal(await operation, 'saved');
});

test('expired authentication reports sign-in guidance and clears loading', async () => {
  const api = memoryApi();
  api.currentUser = async () => null;
  const state = lifecycleState();
  const result = await saveSoulWalkThenRefresh(
    () => insertSoulWalkOnce(baseRow(), owner, api),
    async () => true,
    state.callbacks
  );
  assert.equal(result, 'failed');
  assert.equal(state.state.saving, false);
  assert.match(state.state.message, /sign-in is missing or expired/i);
});

test('network failure is actionable and retains entered steps for same-ID retry', async () => {
  const state = lifecycleState();
  const result = await saveSoulWalkThenRefresh(
    async () => { throw new TypeError('Network request failed'); },
    async () => true,
    state.callbacks
  );
  assert.equal(result, 'failed');
  assert.equal(state.state.saving, false);
  assert.equal(state.state.inputSteps, '4445');
  assert.match(state.state.message, /connection failed or timed out/i);
});

test('history failure is reported separately after the walk has been saved', async () => {
  const state = lifecycleState();
  const result = await saveSoulWalkThenRefresh(
    async () => {},
    async () => false,
    state.callbacks
  );
  assert.equal(result, 'saved');
  assert.equal(state.state.saved, true);
  assert.equal(state.state.saving, false);
  assert.match(state.state.message, /Walk saved, but history could not refresh/);
});

test('development write override requires explicit flag and matching non-production project ref', () => {
  const base = {
    development: true,
    enabled: 'true',
    supabaseUrl: 'https://soulwalk-test-123.supabase.co',
    expectedTestProjectRef: 'soulwalk-test-123',
  };
  assert.equal(isIsolatedSoulWalkTestWritesEnabled(base), true);
  assert.equal(isIsolatedSoulWalkTestWritesEnabled({ ...base, development: false }), false);
  assert.equal(isIsolatedSoulWalkTestWritesEnabled({ ...base, enabled: 'false' }), false);
  assert.equal(isIsolatedSoulWalkTestWritesEnabled({ ...base, expectedTestProjectRef: 'different-ref' }), false);
  assert.equal(isIsolatedSoulWalkTestWritesEnabled({
    ...base,
    supabaseUrl: 'https://dscbavbnlubfmfhudqwy.supabase.co',
    expectedTestProjectRef: 'dscbavbnlubfmfhudqwy',
  }), false);
});
