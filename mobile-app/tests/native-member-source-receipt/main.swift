import Foundation

let legacyKeys = ["schemaVersion", "environment", "providerId", "sourceClass", "licenseEvidence", "publicId",
    "memberId", "requestId", "sourceDataSHA256", "acquiredAt", "courseExpiresAt", "deviceRetentionMs",
    "membershipRevision", "providerAuthorization", "serverPersistence", "phoneCache",
    "watchDelivery", "watchPersistence", "noAITransfer"]
let legacy: [String: Any] = Dictionary(uniqueKeysWithValues: legacyKeys.map { ($0, true) })
let digest = String(repeating: "a", count: 64)
let publicId = "SYNTHETIC-EXACT-COURSE"
let identity: [String: Any] = [
    "schemaVersion": "soulgolf.normalized-course-identity.v1", "source": "STRACKA_SIGNED_DISCOVERY",
    "providerId": "STRACKA_GI", "publicId": publicId, "displayName": "Synthetic course",
    "normalizedName": "synthetic course", "locality": ["countryCode": "US"],
    "normalizedLocality": ["countryCode": "us"], "identitySHA256": digest
]
var current = legacy
current["normalizedCourseIdentity"] = identity
current["discoveryReceiptSHA256"] = digest
current["discoveryQuerySHA256"] = digest
precondition(SoulGolfCourseSourceReceiptFields.accepts(legacy, publicId: publicId))
precondition(!SoulGolfCourseSourceReceiptFields.accepts(legacy, publicId: publicId, submittedDiscoverySHA256: digest))
precondition(SoulGolfCourseSourceReceiptFields.accepts(current, publicId: publicId))
precondition(SoulGolfCourseSourceReceiptFields.accepts(current, publicId: publicId, submittedDiscoverySHA256: digest))
precondition(!SoulGolfCourseSourceReceiptFields.accepts(current, publicId: publicId, submittedDiscoverySHA256: String(repeating: "b", count: 64)))
precondition(!SoulGolfCourseSourceReceiptFields.accepts(current, publicId: "OTHER-COURSE"))
var incomplete = current
incomplete.removeValue(forKey: "discoveryQuerySHA256")
precondition(!SoulGolfCourseSourceReceiptFields.accepts(incomplete, publicId: publicId))
current["unrecognizedField"] = 0
precondition(!SoulGolfCourseSourceReceiptFields.accepts(current, publicId: publicId))
print("Signed source receipt shape checks passed")
