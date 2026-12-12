import assert from 'node:assert/strict';
import test from 'node:test';
import { garminHoleMapPayload } from '../../../mobile-app/soulgolf/garminHoleMapPayload.ts';

const now = 1_800_000_000_000;
const selection = { courseId: 'synthetic-course', holeNumber: 1 };
const layer = {
  ...selection, scope: 'active-hole', expiresAt: now + 300_000,
  attribution: '© OpenStreetMap contributors · ODbL 1.0',
  shapes: [{ kind: 'hole', closed: false, points: [
    { latitude: 41.1, longitude: -74.2 }, { latitude: 41.102, longitude: -74.199 },
  ] }],
};

test('converts a matched open hole outline to screen coordinates and preserves expiry', () => {
  const payload = garminHoleMapPayload(layer, selection, now);
  assert.deepEqual(payload, {
    v: 1, action: 'show', hole: 1, expiresAt: now / 1000 + 300,
    outline: [[31, 100], [69, 0]], closed: false,
  });
});

test('rejects expired, wrong-hole and unattributed geometry', () => {
  assert.equal(garminHoleMapPayload(layer, { ...selection, holeNumber: 2 }, now), null);
  assert.equal(garminHoleMapPayload({ ...layer, expiresAt: now }, selection, now), null);
  assert.equal(garminHoleMapPayload({ ...layer, attribution: 'STRACKA' }, selection, now), null);
});
