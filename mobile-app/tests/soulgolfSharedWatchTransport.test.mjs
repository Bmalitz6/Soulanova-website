import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('SoulWalk snapshots omit unavailable optionals and remain valid WCSession property lists', () => {
  const watch = read('../watchos/SoulWalkWatchConnectivity.swift');
  const helper = watch.match(/func soulWalkWatchConnectivitySnapshot\([\s\S]*?\n\}/)?.[0];
  assert.ok(helper, 'the production snapshot property-list builder must remain directly testable');
  const harness = `import Foundation\n${helper}\n` +
    `let sparse = soulWalkWatchConnectivitySnapshot(sessionID: "round", revision: 1, state: "active", origin: "apple-watch", startedAt: nil, seconds: 4, steps: nil, miles: nil, heartRate: nil, activeCalories: nil, status: "", updatedAt: "now")\n` +
    `guard PropertyListSerialization.propertyList(sparse, isValidFor: .binary), sparse["startedAt"] == nil, sparse["steps"] == nil, sparse["miles"] == nil, sparse["heartRate"] == nil, sparse["activeCalories"] == nil else { fatalError("sparse snapshot is not WCSession-safe") }\n` +
    `let complete = soulWalkWatchConnectivitySnapshot(sessionID: "round", revision: 2, state: "active", origin: "apple-watch", startedAt: "then", seconds: 5, steps: 8, miles: 0.2, heartRate: 91, activeCalories: 12.5, status: "ok", updatedAt: "now")\n` +
    `guard PropertyListSerialization.propertyList(complete, isValidFor: .binary), complete["steps"] as? Int == 8, complete["heartRate"] as? Double == 91 else { fatalError("complete snapshot lost values") }`;
  execFileSync('swift', ['-e', harness], {encoding:'utf8', stdio:'pipe'});

  const builder = watch.slice(watch.indexOf('private func snapshot()'), watch.indexOf('private func publishSnapshot()'));
  assert.match(builder, /soulWalkWatchConnectivitySnapshot\(/);
  assert.doesNotMatch(builder, /NSNull\(\)/);
});

test('the shared iPhone delegate receives Watch workout snapshots and returns a reply', () => {
  const iphone = read('ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const watch = read('../watchos/SoulWalkWatchConnectivity.swift');
  const receive = iphone.slice(iphone.indexOf('func session(_ session: WCSession, didReceiveMessage message:'), iphone.indexOf('func session(_ session: WCSession, didReceiveApplicationContext'));
  assert.match(receive, /message\["type"\] as\? String == "snapshot"/);
  assert.match(receive, /self\.receive\(message, transport: "message"\)/);
  assert.match(receive, /replyHandler\(\["accepted": accepted\]\)/);
  assert.match(watch, /session\(_ session: WCSession, didReceiveMessage message: \[String : Any\], replyHandler:/);
});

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
