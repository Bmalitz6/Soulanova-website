import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the Watch keeps the newest round and validates every numbered hole image and its yardage', () => {
  const screen = read('../watchos/SoulGolfVerifiedRoundScreen.swift');
  const card = screen.slice(screen.indexOf('struct SoulGolfManualWatchCard:'), screen.indexOf('struct SoulGolfManualWatchScreen:'));
  const preview = screen.slice(screen.indexOf('struct SoulGolfRiverbendWatchPreview:'), screen.indexOf('private struct SoulGolfRiverbendWatchMap:'));
  const image = read('../watchos/SoulGolfWatchHoleImage.swift').split('struct SoulGolfWatchHoleImageView:')[0]
    .replace('import SwiftUI\nimport ImageIO', 'import Foundation');
  const fixture = `
let now = Int64(Date().timeIntervalSince1970 * 1000)
let pinehills = UUID().uuidString
let otterkill = UUID().uuidString
func payload(token: String, course: String, tee: String, hole: Int, delay: Int64 = 0, count: Int = 18) -> [String: Any] {
    let photo: [String: Any] = [
        "extent": [0, 0, 300, 600], "pixelSize": [320, 640],
        "frame": [132, 155], "rotation": 20
    ]
    let image: [String: Any] = [
        "source": "golfbert", "hole": hole, "track": [[0.5, 0.8], [0.45, 0.2]],
        "target": [0.55, 0.5], "photo": photo
    ]
    let data = try! JSONSerialization.data(withJSONObject: image)
    return [
        "type": "soulgolf-manual-card-v1", "token": token, "count": count, "hole": hole,
        "strokes": 0, "putts": 0, "penalties": 0, "courseName": course, "teeName": tee, "yards": 467,
        "expiresAt": now + 25_000 + delay, "displayExpiresAt": now + 21_603_000,
        "holeImage": String(decoding: data, as: UTF8.self),
        "displayYardage": ["greenYards": 182, "greenFrom": "ball", "targetYards": 285]
    ]
}
for hole in 1...18 {
    let delivered = payload(token: pinehills, course: "Pinehills", tee: "Gold", hole: hole)
    precondition(PropertyListSerialization.propertyList(delivered, isValidFor: .binary))
    let card = SoulGolfManualWatchCard(delivered)!
    precondition(card.hole == hole && card.holeImage?.hole == hole && card.teeName == "Gold")
    precondition(card.holeImage?.target == [0.55, 0.5] && card.displayYardage?.target == 285)
    precondition(card.displayYardage?.green == 182 && card.displayYardage?.label == "Ball to green")
    precondition(card.holeImage?.photo?.url?.host == "imagery.nationalmap.gov")
    precondition(card.expiresAt.timeIntervalSinceNow <= 30)
    precondition(card.displayExpiresAt.timeIntervalSinceNow <= 6 * 60 * 60)
    var wrongHole = delivered
    wrongHole["hole"] = hole == 18 ? 1 : hole + 1
    precondition(SoulGolfManualWatchCard(wrongHole)?.holeImage == nil)
}
let old = SoulGolfManualWatchCard(payload(token: pinehills, course: "Pinehills", tee: "Gold", hole: 3))!
let current = SoulGolfManualWatchCard(payload(token: otterkill, course: "Otterkill", tee: "White", hole: 1, delay: 250))!
let simultaneous = SoulGolfManualWatchCard(payload(token: pinehills, course: "Pinehills", tee: "Blue", hole: 2, delay: 250))!
precondition(current.canReplace(old) && !old.canReplace(current) && !simultaneous.canReplace(current))
precondition(!current.hasSameDelivery(as: old) && current.hasSameDelivery(as: current))
precondition(current.courseName == "Otterkill" && current.teeName == "White")
precondition(SoulGolfManualWatchCard(payload(token: otterkill, course: "Nine holes", tee: "White", hole: 10, count: 9)) == nil)
var scorecard = payload(token: otterkill, course: "Scorecard", tee: "White", hole: 1, count: 9)
scorecard.removeValue(forKey: "holeImage")
scorecard.removeValue(forKey: "displayYardage")
precondition(SoulGolfManualWatchCard(scorecard)?.holeImage == nil)
precondition(SoulGolfManualWatchCard(scorecard)?.displayYardage == nil)
`;
  execFileSync('swift', ['-e', [image, preview, card, fixture].join('\n')], {encoding:'utf8', stdio:'pipe'});
});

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
