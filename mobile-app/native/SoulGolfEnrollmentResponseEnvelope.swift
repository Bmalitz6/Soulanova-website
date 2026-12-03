import Foundation
import Security
import CryptoKit
import CoreFoundation

/// Predicate-by-predicate validation for the public enrollment commit response.
/// This is deliberately separate from signed-profile validation: the response
/// envelope and the signed profile have different contracts and failure codes.
enum SoulGolfEnrollmentResponseEnvelope {
    struct Failure: Error {
        let category: String
        let code: Int
    }

    struct Context {
        let installationScope: String
        let publicKeyX963SHA256: String
        let trustedCADER: Data
        let peerLeafSHA256: String?
        let nowMilliseconds: Int64
    }

    struct Validated {
        let object: [String: Any]
        let certificateDER: Data
        let profileEnvelope: [String: Any]
        let profilePayload: Data
        let profileSignature: Data
        let certificateExpiresAt: Int64
        let enrollmentExpiresAt: Int64
        let enrollmentId: String
    }

    private static let responseKeys: Set<String> = [
        "schemaVersion", "signedProfile", "clientCertificateDERBase64", "caCertificateDERBase64",
        "enrollmentId", "installationScope", "publicKeyX963SHA256", "clientCertificateSHA256",
        "profileSHA256", "enrollmentExpiresAt", "certificateExpiresAt", "providerRequests",
        "paidRequestsAuthorized"
    ]
    private static let envelopeKeys: Set<String> = ["algorithm", "payloadBase64", "signatureBase64"]

    private static func reject(_ category: String, _ code: Int) -> Failure {
        Failure(category: category, code: code)
    }

    private static func integer(_ value: Any?) -> Int64? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        let value = number.doubleValue
        let integer = number.int64Value
        guard value.isFinite, value.rounded(.towardZero) == value, Double(integer) == value else { return nil }
        return integer
    }

    private static func canonicalBase64(_ value: Any?, maximumBytes: Int) -> Data? {
        guard let text = value as? String, text.utf8.count <= maximumBytes * 2,
              let data = Data(base64Encoded: text), data.count <= maximumBytes,
              data.base64EncodedString() == text else { return nil }
        return data
    }

    private static func sha256(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    static func validate(_ data: Data, context: Context) throws -> Validated {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw reject("response_payload_not_json_object", 101)
        }
        guard Set(object.keys) == responseKeys else { throw reject("response_top_level_keys_invalid", 102) }
        guard object["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.response.v1" else {
            throw reject("response_schema_version_invalid", 103)
        }
        guard integer(object["providerRequests"]) == 0 else { throw reject("response_provider_requests_invalid", 104) }
        guard integer(object["paidRequestsAuthorized"]) == 0 else { throw reject("response_paid_requests_authorized_invalid", 105) }
        guard object["installationScope"] as? String == context.installationScope else {
            throw reject("response_installation_binding_mismatch", 106)
        }
        guard object["publicKeyX963SHA256"] as? String == context.publicKeyX963SHA256 else {
            throw reject("response_public_key_binding_mismatch", 107)
        }
        guard let caDER = canonicalBase64(object["caCertificateDERBase64"], maximumBytes: 16_384) else {
            throw reject("response_ca_der_encoding_invalid", 108)
        }
        guard caDER == context.trustedCADER else { throw reject("response_ca_binding_mismatch", 109) }
        guard let certificateDER = canonicalBase64(object["clientCertificateDERBase64"], maximumBytes: 16_384) else {
            throw reject("response_client_certificate_encoding_invalid", 110)
        }
        guard let profileEnvelope = object["signedProfile"] as? [String: Any] else {
            throw reject("response_signed_profile_envelope_invalid", 111)
        }
        guard Set(profileEnvelope.keys) == envelopeKeys else { throw reject("response_signed_profile_keys_invalid", 112) }
        guard profileEnvelope["algorithm"] as? String == "ECDSA-SHA256" else {
            throw reject("response_signed_profile_algorithm_invalid", 113)
        }
        guard let profilePayload = canonicalBase64(profileEnvelope["payloadBase64"], maximumBytes: 32_768) else {
            throw reject("response_signed_profile_payload_encoding_invalid", 114)
        }
        guard let profileSignature = canonicalBase64(profileEnvelope["signatureBase64"], maximumBytes: 1_024) else {
            throw reject("response_signed_profile_signature_encoding_invalid", 115)
        }
        guard object["clientCertificateSHA256"] as? String == sha256(certificateDER) else {
            throw reject("response_client_certificate_hash_mismatch", 116)
        }
        guard object["profileSHA256"] as? String == sha256(profilePayload) else {
            throw reject("response_profile_payload_hash_mismatch", 117)
        }
        guard let certificateExpiresAt = integer(object["certificateExpiresAt"]) else {
            throw reject("response_certificate_expiry_type_invalid", 118)
        }
        guard let enrollmentExpiresAt = integer(object["enrollmentExpiresAt"]) else {
            throw reject("response_enrollment_expiry_type_invalid", 119)
        }
        guard enrollmentExpiresAt > context.nowMilliseconds else { throw reject("response_enrollment_expired", 121) }
        guard certificateExpiresAt > context.nowMilliseconds else { throw reject("response_certificate_expired", 120) }
        guard certificateExpiresAt <= enrollmentExpiresAt else {
            throw reject("response_certificate_outlives_enrollment", 122)
        }
        guard let enrollmentId = object["enrollmentId"] as? String,
              enrollmentId.range(of: "^[A-Za-z0-9_:.-]{1,150}$", options: .regularExpression) != nil else {
            throw reject("response_enrollment_id_invalid", 123)
        }
        guard let peerLeafSHA256 = context.peerLeafSHA256 else { throw reject("response_server_leaf_binding_unavailable", 124) }
        guard peerLeafSHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else {
            throw reject("response_server_leaf_binding_invalid", 125)
        }
        return Validated(object: object, certificateDER: certificateDER, profileEnvelope: profileEnvelope,
                         profilePayload: profilePayload, profileSignature: profileSignature,
                         certificateExpiresAt: certificateExpiresAt, enrollmentExpiresAt: enrollmentExpiresAt,
                         enrollmentId: enrollmentId)
    }
}
