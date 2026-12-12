import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPendingStrengthWorkoutCompletions,
  loadStrengthWorkoutHistory,
  mergeStrengthWorkoutHistory,
  recordStrengthWorkoutEvent,
} from '../strengthWorkoutHistory.ts';
import {
  loadMemberStrengthWorkoutHistory,
  makeStrengthWorkoutCompletion,
  syncPendingStrengthWorkoutCompletions,
} from '../strengthWorkoutSync.ts';

function memoryStorage() {
  const values = new Map();
  return {
    values,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
  };
}

function mockClient({ userId = '11111111-1111-4111-8111-111111111111', online = true, rows = [], supabaseUrl = DEVELOPMENT_URL, failUpsert = false } = {}) {
  const persisted = new Map(rows.map(row => [row.completion_id, row]));
  const calls = [];
  const client = {
    supabaseUrl,
    calls,
    persisted,
    auth: { async getSession() { return { data: { session: online ? { user: { id: userId } } : null }, error: null }; } },
    from(table) {
      assert.equal(table, 'strength_workout_completions');
      return {
        async upsert(row, options) {
          calls.push({ type: 'upsert', row, options });
          if (failUpsert) return { error: { message: 'offline' } };
          if (!persisted.has(row.completion_id)) persisted.set(row.completion_id, row);
          return { error: null };
        },
        select() {
          return {
            eq(column, value) {
              assert.equal(column, 'user_id');
              assert.equal(value, userId);
              return {
                async order() { return { data: [...persisted.values()].filter(row => row.user_id === value), error: null }; },
              };
            },
          };
        },
      };
    },
  };
  return client;
}

const DEVELOPMENT_URL = 'https://rhkaerduobytsmezllpe.supabase.co';
const PRODUCTION_URL = 'https://dscbavbnlubfmfhudqwy.supabase.co';

const completion = (overrides = {}) => makeStrengthWorkoutCompletion({
  completion_id: '7c25a623-a140-42e5-8c2a-e63924ae22cd',
  user_id: '11111111-1111-4111-8111-111111111111',
  workout_id: 'beginner-foundations',
  workout_title: 'Foundation Flow',
  difficulty: 'Beginner',
  duration_minutes: 18,
  completed_at: '2026-11-06T12:00:00.000Z',
  ...overrides,
});

test('offline completion stays in member storage and syncs once connectivity and session return', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  assert.equal(getPendingStrengthWorkoutCompletions(await loadStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111'), '11111111-1111-4111-8111-111111111111').length, 1);
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', mockClient({ online: false }), DEVELOPMENT_URL), 'signed-out');

  const client = mockClient();
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', client, DEVELOPMENT_URL), 'synced');
  assert.equal(client.persisted.size, 1);
  assert.equal(client.calls[0].options.onConflict, 'completion_id');
  assert.equal(client.calls[0].options.ignoreDuplicates, true);
  assert.equal(getPendingStrengthWorkoutCompletions(await loadStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111'), '11111111-1111-4111-8111-111111111111').length, 0);

  await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', client, DEVELOPMENT_URL);
  assert.equal(client.persisted.size, 1);
  assert.equal(client.calls.length, 1);
});

test('a remote network error keeps the local retry queue intact', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', mockClient({ failUpsert: true }), DEVELOPMENT_URL), 'pending');
  assert.equal(getPendingStrengthWorkoutCompletions(await loadStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111'), '11111111-1111-4111-8111-111111111111').length, 1);
  const retry = mockClient();
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', retry, DEVELOPMENT_URL), 'synced');
  assert.equal(retry.persisted.size, 1);
});

test('account switching never uploads one member queue under another session', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  const otherMember = mockClient({ userId: '22222222-2222-4222-8222-222222222222' });
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', otherMember, DEVELOPMENT_URL), 'wrong-member');
  assert.equal(otherMember.calls.length, 0);
  const loaded = await loadMemberStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111', otherMember, DEVELOPMENT_URL);
  assert.equal(loaded.cloudAvailable, false);
  assert.equal(loaded.history['beginner-foundations'].completedCount, 1);
});

test('production project clients cannot read or write the development-only completion table', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  const productionClient = mockClient({ supabaseUrl: 'https://dscbavbnlubfmfhudqwy.supabase.co' });
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', productionClient, DEVELOPMENT_URL), 'disabled');
  assert.equal(productionClient.calls.length, 0);
  const loaded = await loadMemberStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111', productionClient, DEVELOPMENT_URL);
  assert.equal(loaded.cloudAvailable, false);
  assert.equal(loaded.history['beginner-foundations'].completedCount, 1);
});

test('cloud merge adds cross-device records but does not double count the same stable event id', async () => {
  const local = {
    'beginner-foundations': {
      completedCount: 2,
      lastCompletedAt: '2026-11-06T12:00:00.000Z',
      completionIds: ['7c25a623-a140-42e5-8c2a-e63924ae22cd'],
    },
  };
  const merged = mergeStrengthWorkoutHistory(local, [
    completion(),
    completion({ completion_id: '1364e01b-ef4b-4148-9ef0-8db2af0b243e', completed_at: '2026-11-07T12:00:00.000Z' }),
  ]);
  assert.equal(merged['beginner-foundations'].completedCount, 3);
  assert.equal(merged['beginner-foundations'].lastCompletedAt, '2026-11-07T12:00:00.000Z');
});

test('cloud history is filtered to the restored signed-in member', async () => {
  const storage = memoryStorage();
  const client = mockClient({
    rows: [completion(), completion({ completion_id: 'd43038b7-24a4-4a4d-b84d-2130171501aa', user_id: '22222222-2222-4222-8222-222222222222' })],
  });
  const result = await loadMemberStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111', client, DEVELOPMENT_URL);
  assert.equal(result.cloudAvailable, true);
  assert.equal(result.history['beginner-foundations'].completedCount, 1);
  const offline = await loadMemberStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111', null, DEVELOPMENT_URL);
  assert.equal(offline.history['beginner-foundations'].completedCount, 1);
});

test('a completion retry with the same id does not increment local history twice', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  assert.equal((await loadStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111'))['beginner-foundations'].completedCount, 1);
});

test('production completion sync is enabled only when the configured expected project matches', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutEvent(storage, '11111111-1111-4111-8111-111111111111', completion());
  const client = mockClient({ supabaseUrl: PRODUCTION_URL });
  assert.equal(await syncPendingStrengthWorkoutCompletions(storage, '11111111-1111-4111-8111-111111111111', client, PRODUCTION_URL), 'synced');
  const loaded = await loadMemberStrengthWorkoutHistory(storage, '11111111-1111-4111-8111-111111111111', client, PRODUCTION_URL);
  assert.equal(loaded.cloudAvailable, true);
  assert.equal(loaded.history['beginner-foundations'].completedCount, 1);
});
