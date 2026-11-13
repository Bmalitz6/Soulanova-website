import test from 'node:test';
import assert from 'node:assert/strict';
import { narrationSyncSeekTarget } from '../chairYogaSyncCore.ts';

test('narration stays in sync without seeking for small timing differences', () => {
  assert.equal(narrationSyncSeekTarget(8, 7.8, 15), null);
  assert.equal(narrationSyncSeekTarget(8, 8.35, 15), null);
});

test('large drift seeks to the video clock while keeping the source duration boundary', () => {
  assert.equal(narrationSyncSeekTarget(8, 6, 15), 8);
  assert.equal(narrationSyncSeekTarget(20, 6, 15), 15);
});

test('the short narration tail remains silent instead of repeatedly seeking at end of track', () => {
  assert.equal(narrationSyncSeekTarget(18.9, 18.89, 19), null);
});

test('invalid media clocks do not trigger seeks', () => {
  assert.equal(narrationSyncSeekTarget(Number.NaN, 0, 15), null);
  assert.equal(narrationSyncSeekTarget(2, -1, 15), null);
});
