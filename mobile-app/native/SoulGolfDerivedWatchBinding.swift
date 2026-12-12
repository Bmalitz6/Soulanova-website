import Foundation
import Security
import CryptoKit

// Called only after the native cache has reverified its source and refreshed authenticated member access.
// Does not accept geometry bytes, recipient flags, source hashes or verification booleans from JavaScript.
enum SoulGolfDerivedWatchBinding {
    enum Failure: Error { case closed }
    static func make(read: SoulGolfDeviceCourseCache.Read, access: SoulGolfDeviceCourseCache.Access,
                     sourcePermission: SoulGolfDeviceCourseCache.Permission, profile: [String: Any],
                     identity: SecIdentity, holeNumber: Int, roundId: String, sequence: Int,
                     now: Int64) throws -> [String: Any] {
        guard let pair = SoulGolfPairedWatch.current(), now >= pair.verifiedAt, now - pair.verifiedAt <= 120_000,
              (1...18).contains(holeNumber),pair.roundId==roundId,pair.publicId==read.record.publicId,pair.holeNumber==holeNumber, roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              sequence > 0, sequence <= 9_007_199_254_740_991,
              let sender = Bundle.main.object(forInfoDictionaryKey: "SoulGolfNativeIntegrationCommit") as? String,
              sender.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              pair.receiverCommit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              access.memberScope == read.record.memberScope, access.installationScope == read.record.installationScope,
              profile["memberScope"] as? String == read.record.memberScope,
              profile["installationScope"] as? String == read.record.installationScope,
              access.validUntil > now, access.checkedAt <= now, now-access.checkedAt <= 15_000, read.record.expiresAt > now, access.publicId == read.record.publicId,
              access.accountActive, access.memberActive, access.subscriptionActive,
              access.providerUpdateSequence == read.record.providerUpdateSequence,
              let root = try JSONSerialization.jsonObject(with: read.normalized) as? [String: Any],
              root["schemaVersion"] as? String == "soulgolf.complete-course-normalized.v1", root["publicId"] as? String == read.record.publicId,
              let holes = root["holes"] as? [[String: Any]], holes.count <= 500 else { throw Failure.closed }
        let selected = holes.filter { $0["holeNumber"] as? Int == holeNumber }
        guard selected.count == 1, let holeId = selected[0]["holeId"] as? Int, holeId > 0,
              let index = selected[0]["sourceRootHoleIndex"] as? Int, index >= 0, index < 500,
              sourcePermission.nativeIntegrationCommit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              sourcePermission.publicId == read.record.publicId, sourcePermission.acquisitionPolicySHA256 == read.record.acquisitionPolicySHA256, sourcePermission.associationSourceSHA256 == read.record.associationSourceSHA256,
              sourcePermission.memberScope == read.record.memberScope,
              sourcePermission.installationScope == read.record.installationScope,
              let enrollmentUntil = profile["enrollmentExpiresAt"] as? Int64, enrollmentUntil > now else { throw Failure.closed }
        var key: SecKey?
        guard SecIdentityCopyPrivateKey(identity, &key) == errSecSuccess, let key,
              let attrs = SecKeyCopyAttributes(key) as? [String: Any], attrs[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String else { throw Failure.closed }
        let hex: (Data) -> String = { SHA256.hash(data: $0).map { String(format: "%02x", $0) }.joined() }
        let pairBytes = Data((read.record.installationScope + ":" + pair.watchInstallation + ":" + (profile["clientCertificateSHA256"] as? String ?? "")).utf8)
        let payload: [String: Any] = [
            "schemaVersion": "soulgolf.native-watch-source-binding.v1", "purpose": "paired-watch-derived-course-view", "transport": "WatchConnectivity", "pairingState": "activated-paired-current",
            "memberScope": read.record.memberScope, "installationScope": read.record.installationScope, "watchInstallationScope": pair.watchInstallation,
            "pairingIDSHA256": hex(pairBytes), "challengeSHA256": pair.challengeSHA256, "roundId": roundId, "sequence": sequence,
            "minimumEntitlementSequence": access.sequence, "providerUpdateSequence": access.providerUpdateSequence,
            "publicId": read.record.publicId, "sourceNormalizedSHA256": read.record.normalizedSHA256,
            "originalFetchedAt": read.record.fetchedAt, "cacheExpiresAt": read.record.expiresAt,
            "nativeSourceMembershipVerified": true, "currentMemberVerified": true,
            "sourceNativeIntegrationCommit": sourcePermission.nativeIntegrationCommit,
            "senderNativeIntegrationCommit": sender, "receiverNativeIntegrationCommit": pair.receiverCommit,
            "issuedAt": now, "importBy": now + 120_000,
            "pairAuthorizationUntil": min(access.validUntil, enrollmentUntil, pair.verifiedAt + 28_800_000, read.record.expiresAt),
            // The normalized root has no verified GPS course/layout association. Tee-card IDs must not invent one.
            "selection": ["courseId": NSNull(), "layoutId": NSNull(), "holeId": holeId, "holeNumber": holeNumber, "sourceRootHoleIndex": index]
        ]
        let bytes = try JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
        guard bytes.count <= 16_384, let signature = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, bytes as CFData, nil) as Data? else { throw Failure.closed }
        return ["algorithm": "ECDSA-SHA256", "payloadBase64": bytes.base64EncodedString(), "signatureBase64": signature.base64EncodedString()]
    }
}
