import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('synthetic fixtures and signed real-course packets share direct WCSession message transport only', () => {
  const module = read('ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const deviceCache = read('native/SoulGolfDeviceCacheAccess.swift');
  const watch = read('../watchos/SoulWalkWatchConnectivity.swift');
  const synthetic = module.slice(module.indexOf('func sendGolfScorecardV2('), module.indexOf('func ', module.indexOf('func sendGolfScorecardV2(') + 5));
  const licensed = deviceCache.slice(deviceCache.indexOf('func directV3Send('), deviceCache.indexOf('func commit('));
  const transport = module.slice(module.indexOf('enum SoulGolfReachableWatchTransport'), module.indexOf('private final class SoulGolfPingCompletionGate'));

  assert.match(synthetic, /SoulGolfReachableWatchTransport\.send\(payload/);
  assert.match(licensed, /SoulGolfReachableWatchTransport\.send\(message/);
  assert.match(transport, /session\.sendMessage\(payload/);
  assert.doesNotMatch(transport + licensed, /transferUserInfo|updateApplicationContext|transferFile/,
    'licensed course facts remain direct and volatile rather than queued or persisted');
  assert.match(synthetic, /sourceClass.*SYNTHETIC_FIXTURE/,
    'the synthetic sender remains fixture-only');
  assert.match(licensed, /verifyAuthorization\(signedAuthorization/);
  assert.match(licensed, /verifyTransportProof\(phoneProof/);
  assert.match(watch, /receiveDirectCacheWatchV3/);
  assert.match(watch, /receiveScorecardV2/);
});

test('both sender paths delegate reachability once to the shared transport while retaining sender-specific proof checks', () => {
  const module = read('ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const deviceCache = read('native/SoulGolfDeviceCacheAccess.swift');
  const synthetic = module.slice(module.indexOf('func sendGolfScorecardV2('), module.indexOf('func ', module.indexOf('func sendGolfScorecardV2(') + 5));
  const licensed = deviceCache.slice(deviceCache.indexOf('func directV3Send('), deviceCache.indexOf('func commit('));
  const transport = module.slice(module.indexOf('enum SoulGolfReachableWatchTransport'), module.indexOf('private final class SoulGolfPingCompletionGate'));

  assert.equal((transport.match(/session\.isReachable/g) ?? []).length, 1);
  assert.match(transport, /session\.sendMessage\(payload/);
  assert.doesNotMatch(synthetic, /WCSession\.default\.isReachable/);
  assert.doesNotMatch(licensed, /session\.isReachable/);
  assert.match(synthetic, /sourceClass.*SYNTHETIC_FIXTURE/);
  assert.match(licensed, /verifyAuthorization\(signedAuthorization/);
  assert.match(licensed, /verifyTransportProof\(phoneProof/);
});
