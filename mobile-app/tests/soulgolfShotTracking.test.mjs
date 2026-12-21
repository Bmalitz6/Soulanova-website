import test from 'node:test';
import assert from 'node:assert/strict';
import { programVisualSource } from './support/programVisualSource.mjs';

const core = programVisualSource().load('soulgolf/shotTracking.ts');
const now = 1800000000000;
const roundId = 'phone:1800000000000:abcdef';
const club = { id: 'driver', name: 'Driver' };
const fix = (latitude, time = now, accuracy = 3) => ({
  latitude, longitude: -74, timestamp: time, accuracy,
});
const start = () => core.startGpsShot(roundId, 4, club, fix(41), now);

test('GPS mark and ball position yield a point-to-point shot with recorded accuracy', () => {
  const pending = start();
  const shot = core.finishGpsShot(pending, fix(41.0015, now + 40_000), undefined, now + 40_000);
  assert.equal(shot.id, pending.id);
  assert.equal(shot.roundId, roundId);
  assert.equal(shot.hole, 4);
  assert.equal(shot.distanceSource, 'gps');
  assert.ok(shot.distanceYards > 180 && shot.distanceYards < 185);
  assert.equal(shot.accuracyYards, 7);
  assert.equal(shot.measuredSpeedMph, undefined);
  assert.equal(shot.latitude, undefined);
});

test('GPS rejects mocked, stale, distant and indistinguishably close readings', () => {
  assert.throws(() => core.startGpsShot(roundId, 1, club, { ...fix(41), mocked: true }, now), /Simulated/);
  assert.throws(() => core.startGpsShot(roundId, 1, club, fix(41, now, 21), now), /accuracy/);
  const pending = start();
  assert.throws(() => core.finishGpsShot(pending, fix(41.001, now), undefined, now + 1), /fresh GPS/);
  assert.throws(() => core.finishGpsShot(pending, fix(41.001, now + 1), undefined, now + 20_000), /stale/);
  assert.throws(() => core.finishGpsShot(pending, fix(41.000001, now + 2), undefined, now + 2), /too close/);
  assert.throws(() => core.finishGpsShot(pending, fix(41.02, now + 3), undefined, now + 3), /outside/);
});

test('simulator entry and club averages keep GPS, carry, total, measured, and estimated data distinct', () => {
  const pending = start();
  const outdoor = core.finishGpsShot(pending, fix(41.0015, now + 30_000), undefined, now + 30_000);
  const carry = core.simulatorShot(roundId, 4, club, 'simulator-carry', 221, 100, now);
  const total = core.simulatorShot(roundId, 4, club, 'simulator-total', 245, 102, now);
  const watch = { ...total, id: 'c8f46835-4331-4f38-9560-01549722a715', device: 'watch', wristRate: 15, estimatedSpeedMph: 96 };
  const [stats] = core.clubShotStatistics([outdoor, carry, watch]);
  assert.deepEqual(stats.gps, { count: 1, average: outdoor.distanceYards });
  assert.deepEqual(stats.simulatorCarry, { count: 1, average: 221 });
  assert.deepEqual(stats.simulatorTotal, { count: 1, average: 245 });
  assert.deepEqual(stats.measuredSpeed, { count: 2, average: 101 });
  assert.deepEqual(stats.estimatedSpeed, { count: 1, average: 96 });
  assert.equal(stats.calibrationSamples, 1);
  assert.throws(() => core.simulatorShot(roundId, 4, club, 'simulator-total', undefined, undefined, now), /Enter a distance/);
  assert.throws(() => core.parseShotValue('NaN', 'speed', 1, 200), /Enter speed/);
  assert.equal(core.parseShotValue('102.5', 'speed', 1, 200), 102.5);
});

test('completed shot is idempotent and removes only its own marked position', () => {
  const pending = start();
  const other = core.startGpsShot('phone:1800000100000:second', 1, club, fix(40), now);
  const log = { schemaVersion: 1, memberScope: 'member', revision: 2, pending: [pending, other], records: [] };
  const shot = core.finishGpsShot(pending, fix(41.0015, now + 20_000), undefined, now + 20_000);
  const updated = core.completeTrackedShot(log, shot);
  assert.equal(updated.records.length, 1);
  assert.equal(updated.pending.length, 1);
  assert.equal(updated.pending[0], other);
  assert.equal(core.completeTrackedShot(updated, shot), updated);
  assert.equal(log.records.length, 0);
  assert.equal(core.shotTrackingEnabled('production'), false);
  assert.equal(core.shotTrackingEnabled('production','true'), true);
  assert.equal(core.shotTrackingEnabled('v2-external-testflight'), true);
});
