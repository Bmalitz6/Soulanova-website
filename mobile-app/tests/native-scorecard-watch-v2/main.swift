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

let syntheticIdentity = (member: "11111111-1111-4111-8111-111111111111", phone: "fixture-phone-owner", watch: "watch-fixture", pairing: String(repeating: "a", count: 64))
var syntheticHoles: [GolfScorecardV2Snapshot] = []
for number in 1...18 {
    let row = GolfScorecardV2Snapshot(messageId: "fixture-round-\(number)", sequence: number,
        memberId: syntheticIdentity.member, phoneInstallationScope: syntheticIdentity.phone,
        watchInstallationScope: syntheticIdentity.watch, pairingBindingSHA256: syntheticIdentity.pairing,
        courseId: "fixture-course", courseName: "Fictional Test Course", teeId: "fixture-tee-blue", teeName: "Blue",
        holeId: "fixture-hole-\(number)", holeNumber: number, par: number == 3 ? 3 : 4,
        scorecardDistance: Double(300 + number * 5), distanceUnit: "yd", observedAt: 1_700_000_000_000,
        sourceExpiresAt: 1_700_000_300_000, permissionExpiresAt: 1_700_000_120_000)
    syntheticHoles = GolfScorecardV2Snapshot.appending(row, to: syntheticHoles)
}
guard syntheticHoles.count == 18, syntheticHoles.map(\.holeNumber) == Array(1...18),
      GolfScorecardV2Snapshot.appending(syntheticHoles[0], to: syntheticHoles).count == 1 else {
    fputs("FAIL: synthetic-18-hole-scorecard-series\n", stderr); exit(1)
}
print("PASS: synthetic 18-hole scorecard stays ordered and resets on replay")
