import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecommendedStrengthWorkout,
  loadStrengthWorkoutHistory,
  normalizeStrengthWorkoutHistory,
  recordStrengthWorkoutCompletion,
  strengthWorkoutHistoryKey,
} from '../strengthWorkoutHistory.ts';

function memoryStorage() {
  const values = new Map();
  return {
    values,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
  };
}

test('completion history is scoped to each signed-in member and counts repeat completions', async () => {
  const storage = memoryStorage();
  await recordStrengthWorkoutCompletion(storage, 'member-a', 'beginner-foundations', '2026-11-06T12:00:00.000Z');
  await recordStrengthWorkoutCompletion(storage, 'member-a', 'beginner-foundations', '2026-11-07T12:00:00.000Z');
  await recordStrengthWorkoutCompletion(storage, 'member-b', 'beginner-foundations', '2026-11-06T13:00:00.000Z');
  const memberA = await loadStrengthWorkoutHistory(storage, 'member-a');
  const memberB = await loadStrengthWorkoutHistory(storage, 'member-b');
  assert.equal(memberA['beginner-foundations'].completedCount, 2);
  assert.equal(memberA['beginner-foundations'].lastCompletedAt, '2026-11-07T12:00:00.000Z');
  assert.equal(memberB['beginner-foundations'].completedCount, 1);
  assert.notEqual(strengthWorkoutHistoryKey('member-a'), strengthWorkoutHistoryKey('member-b'));
});

test('history normalization ignores invalid records and recommendations choose the next incomplete plan', () => {
  const history = normalizeStrengthWorkoutHistory({
    'beginner-01': { completedCount: 1, lastCompletedAt: '2026-11-01' },
    invalid: { completedCount: 0, lastCompletedAt: 'bad' },
    broken: null,
  });
  const plans = [{ id: 'beginner-01' }, { id: 'beginner-02' }, { id: 'beginner-03' }];
  assert.deepEqual(Object.keys(history), ['beginner-01']);
  assert.equal(getRecommendedStrengthWorkout(plans, history).id, 'beginner-02');
});

test('when all routines are completed, recommend the least recently completed workout', () => {
  const plans = [{ id: 'a' }, { id: 'b' }];
  const history = {
    a: { completedCount: 2, lastCompletedAt: '2026-11-03T10:00:00.000Z' },
    b: { completedCount: 1, lastCompletedAt: '2026-11-05T10:00:00.000Z' },
  };
  assert.equal(getRecommendedStrengthWorkout(plans, history).id, 'a');
});

test('storage read failures are surfaced and never overwritten as empty history', async () => {
  let writes = 0;
  const storage = {
    async getItem() { throw new Error('disk unavailable'); },
    async setItem() { writes += 1; },
  };
  await assert.rejects(
    loadStrengthWorkoutHistory(storage, 'member-a'),
    error => error.name === 'StrengthWorkoutHistoryReadError' && error.message.includes('could not be read'),
  );
  await assert.rejects(recordStrengthWorkoutCompletion(storage, 'member-a', 'beginner-foundations'));
  assert.equal(writes, 0);
});

test('invalid JSON is surfaced instead of presenting corrupted history as empty', async () => {
  const storage = { async getItem() { return '{broken'; }, async setItem() {} };
  await assert.rejects(loadStrengthWorkoutHistory(storage, 'member-a'), error =>
    error.name === 'StrengthWorkoutHistoryReadError' && error.message.includes('could not be decoded'));
});
