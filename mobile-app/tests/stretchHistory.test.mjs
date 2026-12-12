import test from 'node:test';
import assert from 'node:assert/strict';
import { appendStretchCompletion, loadStretchHistory } from '../stretchHistory.ts';

const old = { routineId: 'upper', title: 'Upper Body', completedAt: '2026-11-08T12:00:00Z', movementCount: 4 };
const next = { routineId: 'full', title: 'Full Body', completedAt: '2026-11-08T13:00:00Z', movementCount: 8, completionId: 'completion-1' };
function storage() {
  const data = new Map([['member:A', JSON.stringify([old])]]); let failRead = false, failWrite = false, writes = 0;
  return { data, get writes() { return writes; }, readFailure(v) { failRead = v; }, writeFailure(v) { failWrite = v; },
    async getItem(key) { if (failRead) throw new Error('Storage unreadable'); return data.get(key) ?? null; },
    async setItem(key, value) { if (failWrite) throw new Error('Write failed'); data.set(key, value); writes++; } };
}
test('initial and completion-time read failures never overwrite stored history', async () => {
  const s = storage(); s.readFailure(true); const original = s.data.get('member:A');
  await assert.rejects(loadStretchHistory(s, 'member:A'));
  await assert.rejects(appendStretchCompletion(s, 'member:A', next));
  assert.equal(s.writes, 0); assert.equal(s.data.get('member:A'), original);
});
test('retry after failed read appends to recovered history and preserves legacy entries', async () => {
  const s = storage(); s.readFailure(true); await assert.rejects(appendStretchCompletion(s, 'member:A', next));
  s.readFailure(false); assert.deepEqual(await appendStretchCompletion(s, 'member:A', next), [next, old]);
});
test('malformed JSON, nonarray and malformed entries all fail closed', async () => {
  for (const raw of ['bad json', '{}', '[null]', '[{"title":"missing fields"}]']) {
    const s = storage(); s.data.set('member:A', raw);
    await assert.rejects(appendStretchCompletion(s, 'member:A', next)); assert.equal(s.data.get('member:A'), raw); assert.equal(s.writes, 0);
  }
});
test('concurrent/repeated finishes use one completion ID and write only once', async () => {
  const s = storage(); await Promise.all(Array.from({ length: 5 }, () => appendStretchCompletion(s, 'member:A', next)));
  assert.deepEqual(await loadStretchHistory(s, 'member:A'), [next, old]); assert.equal(s.writes, 1);
});
test('two queued distinct completions preserve both and members remain separate', async () => {
  const s = storage(), other = { ...next, completionId: 'completion-2' };
  await Promise.all([appendStretchCompletion(s, 'member:A', next), appendStretchCompletion(s, 'member:A', other), appendStretchCompletion(s, 'member:B', next)]);
  assert.deepEqual(await loadStretchHistory(s, 'member:A'), [other, next, old]);
  assert.deepEqual(await loadStretchHistory(s, 'member:B'), [next]);
});
test('uncertain write followed by same-ID retry does not duplicate a completion', async () => {
  const s = storage(), write = s.setItem.bind(s); let first = true;
  s.setItem = async (key, value) => { await write(key, value); if (first) { first = false; throw new Error('Write outcome uncertain'); } };
  await assert.rejects(appendStretchCompletion(s, 'member:A', next));
  assert.deepEqual(await appendStretchCompletion(s, 'member:A', next), [next, old]); assert.equal(s.writes, 1);
});
test('write failure keeps original bytes and does not poison the next retry', async () => {
  const s = storage(), original = s.data.get('member:A'); s.writeFailure(true);
  await assert.rejects(appendStretchCompletion(s, 'member:A', next)); assert.equal(s.data.get('member:A'), original);
  s.writeFailure(false); assert.deepEqual(await appendStretchCompletion(s, 'member:A', next), [next, old]);
});
