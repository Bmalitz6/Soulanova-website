import Foundation
import CryptoKit

struct CaseEnvelope: Decodable {
    let name: String
    let accept: Bool
    let envelope: [String: AnyCodable]
    let context: ContextValue
}
struct ContextValue: Decodable {
    let now, afterSequence, pairGeneration, pairRevision, roundRevision, afterPairRevision, afterRoundRevision: Int64
    let memberScope, phoneInstallationScope, watchInstallationScope, pairingBindingSHA256, roundId: String
    let courseId, teeId, holeId: String
    let seenDigests: [String]?
    func native() -> GolfLicensedScorecardV2.Context {
        .init(now: now, afterSequence: afterSequence, pairGeneration: pairGeneration, pairRevision: pairRevision,
              roundRevision: roundRevision, afterPairRevision: afterPairRevision, afterRoundRevision: afterRoundRevision,
              memberScope: memberScope, phoneInstallationScope: phoneInstallationScope,
              watchInstallationScope: watchInstallationScope, pairingBindingSHA256: pairingBindingSHA256, roundId: roundId,
              courseId: courseId, teeId: teeId, holeId: holeId, seenDigests: Set(seenDigests ?? []))
    }
}
struct AnyCodable: Decodable {
    let value: Any
    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let value = try? container.decode(String.self) { self.value = value }
        else if let value = try? container.decode(Int64.self) { self.value = value }
        else if let value = try? container.decode(Double.self) { self.value = value }
        else if let value = try? container.decode(Bool.self) { self.value = value }
        else if let value = try? container.decode([String: AnyCodable].self) { self.value = value.mapValues(\.value) }
        else if let value = try? container.decode([AnyCodable].self) { self.value = value.map(\.value) }
        else if container.decodeNil() { self.value = NSNull() }
        else { throw DecodingError.dataCorruptedError(in: container, debugDescription: "unsupported value") }
    }
}
struct Input: Decodable { let pin, certificateDERBase64: String; let cases: [CaseEnvelope] }

guard CommandLine.arguments.count == 2,
      let bytes = try? Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
      let input = try? JSONDecoder().decode(Input.self, from: bytes),
      let certificate = Data(base64Encoded: input.certificateDERBase64), certificate.base64EncodedString() == input.certificateDERBase64 else {
    fatalError("FIXTURE_INVALID")
}
var failures: [String] = []
for item in input.cases {
    let envelope = item.envelope.mapValues(\.value)
    let actual = GolfLicensedScorecardV2.decode(envelope, certificateDER: certificate, pinnedCertificateSHA256: input.pin, context: item.context.native()) != nil
    if actual != item.accept { failures.append(item.name) }
}
if failures.isEmpty { print("PASS: \(input.cases.count)") }
else { fputs("FAIL: \(failures.joined(separator: ","))\n", stderr); exit(1) }

let syntheticPoint = Data([0x04] + Array(repeating: 0x11, count: 64))
let ephemeralChallengeHash = String(repeating: "c", count: 64)
let syntheticWatchScope = "watch-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
guard let stablePairingBinding = GolfScorecardV2Snapshot.pairingBindingSHA256(watchInstallationScope: syntheticWatchScope,
    receiverNativeIntegrationCommit: String(repeating: "b", count: 40), publicKeyX963: syntheticPoint),
    stablePairingBinding == "f0e9a361a410e87fb9b0cc71605283a090f1994ee0c6ba85d32fabb9bded9c8d",
    stablePairingBinding != ephemeralChallengeHash,
    GolfScorecardV2Snapshot.pairingBindingSHA256(watchInstallationScope: syntheticWatchScope,
        receiverNativeIntegrationCommit: String(repeating: "b", count: 40), publicKeyX963: Data(repeating: 0x11, count: 65)) == nil else {
    fputs("FAIL: stable pairing binding validation\n", stderr); exit(1)
}
let syntheticIdentity = (member: "11111111-1111-4111-8111-111111111111", phone: "fixture-phone-owner", watch: syntheticWatchScope, pairing: stablePairingBinding)
let fixturePars = [4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4]
let fixtureYards = [325,340,155,430,360,335,145,455,350,345,440,160,365,330,375,150,465,355]
let nowMS = Int64(Date().timeIntervalSince1970 * 1000)
var syntheticHoles: [GolfScorecardV2Snapshot] = []
var syntheticSeen = Set<String>()
var firstSyntheticMessage: [String: Any]?
for number in 1...18 {
    let messageId = "fixture-round-\(number)"
    let permission: [String: Any] = ["mode":"SYNTHETIC_TEST_ONLY", "permissionId":"fixture-permission-\(messageId)",
        "recipientMemberId":syntheticIdentity.member, "recipientPhoneInstallationScope":syntheticIdentity.phone,
        "recipientWatchInstallationScope":syntheticIdentity.watch, "recipientPairingBindingSHA256":syntheticIdentity.pairing,
        "courseId":"fixture-course-soulanova-18", "teeId":"fixture-tee-blue", "holeId":"fixture-hole-\(number)",
        "allowedFields":GolfScorecardV2Snapshot.allowedFields, "expiresAt":nowMS+120_000]
    let message: [String: Any] = ["type":"soulgolf.watch.scorecard.v2", "schemaVersion":2, "action":"upsert",
        "sourceClass":"SYNTHETIC_FIXTURE", "messageId":messageId, "sequence":number,
        "issuedAt":nowMS, "observedAt":nowMS, "sourceExpiresAt":nowMS+300_000,
        "recipient":["memberId":syntheticIdentity.member, "phoneInstallationScope":syntheticIdentity.phone,
            "watchInstallationScope":syntheticIdentity.watch, "pairingBindingSHA256":syntheticIdentity.pairing],
        "course":["id":"fixture-course-soulanova-18", "name":"Fictional Test Course"],
        "tee":["id":"fixture-tee-blue", "name":"Blue"],
        "hole":["id":"fixture-hole-\(number)", "number":number, "par":fixturePars[number-1],
            "scorecardDistance":Double(fixtureYards[number-1]), "distanceUnit":"yd"], "permission":permission]
    let row = GolfScorecardV2Snapshot.decode(message, now:nowMS, after:number-1, seen:syntheticSeen,
        expectedWatchScope:syntheticIdentity.watch, expectedPairingBindingSHA256:syntheticIdentity.pairing)
    guard let row else { fputs("FAIL: synthetic receiver rejected fixture hole \(number)\n", stderr); exit(1) }
    firstSyntheticMessage = firstSyntheticMessage ?? message
    syntheticHoles = GolfScorecardV2Snapshot.appending(row, to: syntheticHoles)
    syntheticSeen.insert(messageId)
}
guard syntheticHoles.count == 18, syntheticHoles.map(\.holeNumber) == Array(1...18),
      GolfScorecardV2Snapshot.appending(syntheticHoles[0], to: syntheticHoles).count == 1 else {
    fputs("FAIL: synthetic-18-hole-scorecard-series\n", stderr); exit(1)
}
// WCSession reachability/activation callbacks must compare stable paired-key
// bindings, never the independent short-lived challenge hash. A callback with
// the same paired identity must leave every received row visible; a changed or
// unavailable identity invalidates it. The owner can leave the scorecard via
// the explicit Watch mode control.
var retainedSyntheticHoles = syntheticHoles
for _ in 0..<3 {
    if GolfScorecardV2PairingBinding.changed(stored: stablePairingBinding, current: stablePairingBinding) {
        retainedSyntheticHoles.removeAll()
    }
    precondition(retainedSyntheticHoles.map(\.holeNumber) == Array(1...18))
}
precondition(GolfScorecardV2PairingBinding.changed(stored: stablePairingBinding, current: ephemeralChallengeHash))
precondition(GolfScorecardV2PairingBinding.changed(stored: stablePairingBinding, current: nil))
retainedSyntheticHoles.removeAll() // explicit dismissal
precondition(retainedSyntheticHoles.isEmpty)
guard GolfScorecardV2Snapshot.decode(firstSyntheticMessage!, now:nowMS, after:0, seen:[], expectedWatchScope:syntheticIdentity.watch,
    expectedPairingBindingSHA256:ephemeralChallengeHash) == nil else {
    fputs("FAIL: ephemeral challenge hash accepted as stable pairing identity\n", stderr); exit(1)
}
var licensedFactAttempt = firstSyntheticMessage!
var alteredCourse = licensedFactAttempt["course"] as! [String: Any]
alteredCourse["name"] = "Stony Ford"
licensedFactAttempt["course"] = alteredCourse
guard GolfScorecardV2Snapshot.decode(licensedFactAttempt, now:nowMS, after:0, seen:[], expectedWatchScope:syntheticIdentity.watch,
    expectedPairingBindingSHA256:syntheticIdentity.pairing) == nil,
    GolfScorecardV2Snapshot.decode(firstSyntheticMessage!, now:nowMS, after:0, seen:[], expectedWatchScope:"watch-other",
        expectedPairingBindingSHA256:syntheticIdentity.pairing) == nil else {
    fputs("FAIL: synthetic fixture accepted a licensed label or wrong Watch\n", stderr); exit(1)
}
print("PASS: stable binding differs from ephemeral challenge hash")
print("PASS: synthetic 18-hole receiver sequence, fixed fictional facts, identity rejection and replay reset")
