import Foundation

/// Shared shape checks for the signed receipt after signature verification.
enum SoulGolfCourseSourceReceiptFields {
    private static let legacy: Set<String> = [
        "schemaVersion", "environment", "providerId", "sourceClass", "licenseEvidence", "publicId",
        "memberId", "requestId", "sourceDataSHA256", "acquiredAt", "courseExpiresAt", "deviceRetentionMs",
        "membershipRevision", "providerAuthorization", "serverPersistence", "phoneCache",
        "watchDelivery", "watchPersistence", "noAITransfer"
    ]
    private static let discovery = legacy.union(["discoveryReceiptSHA256", "discoveryQuerySHA256", "normalizedCourseIdentity"])

    static func accepts(_ payload: [String: Any], publicId: String, submittedDiscoverySHA256: String? = nil) -> Bool {
        let keys = Set(payload.keys)
        if keys == legacy { return submittedDiscoverySHA256 == nil }
        guard keys == discovery,
              let receiptHash = payload["discoveryReceiptSHA256"] as? String, isDigest(receiptHash),
              submittedDiscoverySHA256 == nil || submittedDiscoverySHA256 == receiptHash,
              isDigest(payload["discoveryQuerySHA256"]),
              let identity = payload["normalizedCourseIdentity"] as? [String: Any],
              Set(identity.keys) == Set(["schemaVersion", "source", "providerId", "publicId", "displayName",
                                         "normalizedName", "locality", "normalizedLocality", "identitySHA256"]),
              identity["schemaVersion"] as? String == "soulgolf.normalized-course-identity.v1",
              identity["source"] as? String == "STRACKA_SIGNED_DISCOVERY",
              identity["providerId"] as? String == "STRACKA_GI",
              identity["publicId"] as? String == publicId,
              let name = identity["displayName"] as? String, !name.isEmpty, name.utf8.count <= 640,
              identity["normalizedName"] is String,
              let locality = identity["locality"] as? [String: String],
              let normalized = identity["normalizedLocality"] as? [String: String],
              Set(locality.keys).isSubset(of: ["city", "regionCode", "countryCode", "postalCode"]),
              Set(locality.keys) == Set(normalized.keys),
              isDigest(identity["identitySHA256"]) else { return false }
        return true
    }

    private static func isDigest(_ value: Any?) -> Bool {
        guard let value = value as? String, value.utf8.count == 64 else { return false }
        return value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
}
