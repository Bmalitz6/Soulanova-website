import Foundation

func fail(_ text: String) -> Never { fputs("FAIL: \(text)\n", stderr); exit(1) }
guard CommandLine.arguments.count == 2,
      let data = try? Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
      let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let pin = root["pin"] as? String,
      let derText = root["certificateDERBase64"] as? String,
      let der = Data(base64Encoded: derText),
      let cases = root["cases"] as? [[String: Any]] else { fail("fixture-invalid") }
var failures = [String]()
for item in cases {
    guard let name = item["name"] as? String, let accept = item["accept"] as? Bool,
          let envelope = item["envelope"] as? [String: Any],
          let messageContext = item["context"] as? [String: Any],
          let expectedContext = item["expected"] as? [String: Any] else { fail("case-invalid") }
    func n(_ key: String) -> Int64? {
        guard let x = expectedContext[key] as? NSNumber else { return nil }; return x.int64Value
    }
    func s(_ key: String) -> String? { expectedContext[key] as? String }
    guard let now=n("now"), let afterSequence=n("afterSequence"), let generation=n("pairGeneration"),
          let pairRevision=n("pairRevision"), let roundRevision=n("roundRevision"),
          let afterPair=n("afterPairRevision"), let afterRound=n("afterRoundRevision"),
          let entitlementRevision=n("entitlementRevision"), let providerRevision=n("providerUpdateRevision"),
          let sourceExpiry=n("sourceExpiresAt"), let accessExpiry=n("accessValidUntil"),
          let pairExpiry=n("pairValidUntil"), let roundExpiry=n("roundValidUntil"),
          let entitlementExpiry=n("entitlementAccessUntil"), let expiry=n("expiresAt"),
          let member=s("memberScope"), let phone=s("phoneInstallationScope"), let watch=s("watchInstallationScope"),
          let pairing=s("pairingBindingSHA256"), let round=s("roundId"), let course=s("courseId"), let tee=s("teeId"),
          let holesHash=s("holesSnapshotSHA256"), let permissionHash=s("sourcePermissionSHA256"),
          let acquisitionHash=s("sourceAcquisitionSHA256"), let normalizedHash=s("sourceNormalizedSHA256"),
          let attributionEnvelopeHash=s("attributionEnvelopeSHA256"), let attributionEvidenceHash=s("attributionSourceEvidenceSHA256"),
          let seen=expectedContext["seenDigests"] as? [String] else { fail("context-invalid-\(name)") }
    let context = GolfLicensedScorecardV2.RoundContext(now:now, afterSequence:afterSequence,
        pairGeneration:generation, pairRevision:pairRevision, roundRevision:roundRevision,
        afterPairRevision:afterPair, afterRoundRevision:afterRound, entitlementRevision:entitlementRevision,
        providerUpdateRevision:providerRevision, sourceExpiresAt:sourceExpiry, accessValidUntil:accessExpiry,
        pairValidUntil:pairExpiry, roundValidUntil:roundExpiry, entitlementAccessUntil:entitlementExpiry,
        expiresAt:expiry, memberScope:member, phoneInstallationScope:phone, watchInstallationScope:watch,
        pairingBindingSHA256:pairing, roundId:round, courseId:course, teeId:tee,
        holesSnapshotSHA256:holesHash, sourcePermissionSHA256:permissionHash,
        sourceAcquisitionSHA256:acquisitionHash, sourceNormalizedSHA256:normalizedHash,
        attributionEnvelopeSHA256:attributionEnvelopeHash, attributionSourceEvidenceSHA256:attributionEvidenceHash,
        seenDigests:Set(seen))
    let actual = GolfLicensedScorecardV2.decodeRound18(envelope, transportContext:messageContext,
        certificateDER:der, pinnedCertificateSHA256:pin, context:context)
    if (actual != nil) != accept { failures.append(name); continue }
    if let actual {
        if actual.holes.count != 18 || actual.holes.map(\.number) != Array(1...18) ||
            actual.roundRevision != roundRevision || actual.sequence <= afterSequence ||
            actual.expiresAt != min(sourceExpiry, accessExpiry, pairExpiry, roundExpiry, entitlementExpiry) {
            failures.append("accepted-facts-\(name)")
        }
    }
}
if failures.isEmpty { print("PASS: \(cases.count) signed round18 receiver cases") }
else { fail(failures.joined(separator:",")) }
