import Foundation
import Security
import CryptoKit
import CoreFoundation

/// Device-local, cache-derived evidence for Session 5's scorecard Watch V2 resolver.
/// Challenge and proof bytes are signed JSON payloads; server verification uses the
/// enrolled phone certificate and the issuer's one-use challenge record.
enum SoulGolfDeviceLocalScorecardProof {
    enum Failure: Error { case closed }
    struct Source {
        let memberScope, phoneInstallationScope, watchInstallationScope, pairingBindingSHA256, roundId, publicId: String
        let sourceNormalizedSHA256, sourcePermissionSHA256, sourceAcquisitionSHA256: String
        let phoneCertificateSHA256, phonePublicKeyX963SHA256: String
        let sourceFetchedAt, sourceExpiresAt, accessValidUntil: Int64
        let courseId: Any; let courseName: String
        let teeId: Any; let teeName: String
        let holeId: Any; let holeNumber, par: Int
        let scorecardDistance: Double; let distanceUnit: String
    }
    struct Prepared { let payload: Data; let challengeId, challengeDigest: String; let expiresAt: Int64 }

    private static let challengeSchema = "soulgolf.device-local-scorecard-proof-challenge.v1"
    static let proofSchema = "soulgolf.device-local-scorecard-proof.v1"
    private static let fields = ["course.id", "course.name", "tee.id", "tee.name", "hole.id", "hole.number", "hole.par", "hole.scorecardDistance", "hole.distanceUnit"]
    private static func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    private static func exact(_ value: [String: Any], _ keys: [String]) -> Bool { Set(value.keys) == Set(keys) }
    private static func identifier(_ value: String) -> Bool {
        value.utf8.count <= 150 && value.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil
    }
    private static func scalar(_ value: Any?) -> Bool {
        guard let value else { return false }
        if let text = value as? String { return !text.isEmpty && text.utf8.count <= 150 && text.rangeOfCharacter(from: .controlCharacters) == nil }
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return false }
        return number.doubleValue.isFinite && number.doubleValue.rounded(.towardZero) == number.doubleValue && abs(number.doubleValue) <= 9_007_199_254_740_991
    }
    private static func sameJSON(_ lhs: Any?, _ rhs: Any?) -> Bool {
        guard let lhs, let rhs, JSONSerialization.isValidJSONObject([lhs]), JSONSerialization.isValidJSONObject([rhs]),
              let a = try? JSONSerialization.data(withJSONObject: lhs, options: [.fragmentsAllowed, .sortedKeys]),
              let b = try? JSONSerialization.data(withJSONObject: rhs, options: [.fragmentsAllowed, .sortedKeys]) else { return false }
        return a == b
    }

    static func prepare(source s: Source, signedChallenge: [String: Any], issuerKey: SecKey, now: Int64, consumedChallenges: Set<String>) throws -> Prepared {
        guard exact(signedChallenge, ["algorithm", "payloadBase64", "signatureBase64"]),
              signedChallenge["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = signedChallenge["payloadBase64"] as? String,
              payloadText.utf8.count <= 16_384,
              let challengeBytes = Data(base64Encoded: payloadText), !challengeBytes.isEmpty,
              challengeBytes.count <= 8192, challengeBytes.base64EncodedString() == payloadText,
              let signatureText = signedChallenge["signatureBase64"] as? String,
              signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), signature.base64EncodedString() == signatureText,
              SecKeyVerifySignature(issuerKey, .ecdsaSignatureMessageX962SHA256, challengeBytes as CFData, signature as CFData, nil),
              let challenge = try? JSONSerialization.jsonObject(with: challengeBytes) as? [String: Any],
              exact(challenge, ["schemaVersion", "challengeId", "nonceBase64", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "pairingBindingSHA256", "roundId", "publicId", "courseId", "teeId", "holeId", "sourceNormalizedSHA256", "sourceAccessValidUntil", "issuedAt", "expiresAt"]),
              challenge["schemaVersion"] as? String == challengeSchema,
              let challengeId = challenge["challengeId"] as? String, challengeId.range(of: "^[A-Za-z0-9_-]{16,120}$", options: .regularExpression) != nil,
              let nonceText = challenge["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText), nonce.count == 32, nonce.base64EncodedString() == nonceText,
              let issued = challenge["issuedAt"] as? Int64, let challengeExpiry = challenge["expiresAt"] as? Int64,
              issued <= now + 3_000, now >= issued, challengeExpiry > now, challengeExpiry - issued <= 60_000,
              challenge["memberScope"] as? String == s.memberScope,
              challenge["phoneInstallationScope"] as? String == s.phoneInstallationScope,
              challenge["phoneCertificateSHA256"] as? String == s.phoneCertificateSHA256,
              challenge["watchInstallationScope"] as? String == s.watchInstallationScope,
              challenge["pairingBindingSHA256"] as? String == s.pairingBindingSHA256,
              challenge["roundId"] as? String == s.roundId, challenge["publicId"] as? String == s.publicId,
              sameJSON(challenge["courseId"], s.courseId), sameJSON(challenge["teeId"], s.teeId), sameJSON(challenge["holeId"], s.holeId),
              challenge["sourceNormalizedSHA256"] as? String == s.sourceNormalizedSHA256,
              challenge["sourceAccessValidUntil"] as? Int64 == s.accessValidUntil,
              s.publicId == "2XS4FGGP", [s.memberScope,s.phoneInstallationScope,s.watchInstallationScope,s.roundId].allSatisfy(identifier),
              scalar(s.courseId), scalar(s.teeId), scalar(s.holeId),
              !s.courseName.isEmpty, s.courseName.utf8.count <= 150, s.courseName.rangeOfCharacter(from: .controlCharacters) == nil,
              !s.teeName.isEmpty, s.teeName.utf8.count <= 150, s.teeName.rangeOfCharacter(from: .controlCharacters) == nil,
              [s.sourceNormalizedSHA256, s.sourcePermissionSHA256, s.sourceAcquisitionSHA256, s.pairingBindingSHA256, s.phoneCertificateSHA256, s.phonePublicKeyX963SHA256].allSatisfy({ $0.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }),
              s.sourceFetchedAt >= 0, s.sourceFetchedAt <= issued, s.sourceExpiresAt > now, s.accessValidUntil > now,
              s.holeNumber >= 1, s.holeNumber <= 18, s.par >= 3, s.par <= 6,
              s.scorecardDistance.isFinite, s.scorecardDistance > 0, s.scorecardDistance <= 1000,
              ["yd", "m"].contains(s.distanceUnit), !consumedChallenges.contains(hash(challengeBytes)) else { throw Failure.closed }
        let proof: [String: Any] = [
            "schemaVersion": proofSchema,
            "canonicalization": "sorted-keys-utf8-v1",
            "purpose": "soulgolf.scorecard-watch.v2.device-local-proof",
            "challengeId": challengeId,
            "challengeNonceSHA256": hash(nonce),
            "challengePayloadSHA256": hash(challengeBytes),
            "challengeIssuedAt": issued,
            "challengeExpiresAt": challengeExpiry,
            "issuedAt": now,
            "expiresAt": min(challengeExpiry, s.sourceExpiresAt, s.accessValidUntil),
            "memberScope": s.memberScope,
            "phoneInstallationScope": s.phoneInstallationScope,
            "phoneCertificateSHA256": s.phoneCertificateSHA256,
            "phonePublicKeyX963SHA256": s.phonePublicKeyX963SHA256,
            "watchInstallationScope": s.watchInstallationScope,
            "pairingBindingSHA256": s.pairingBindingSHA256,
            "roundId": s.roundId,
            "publicId": s.publicId,
            "sourceNormalizedSHA256": s.sourceNormalizedSHA256,
            "sourcePermissionSHA256": s.sourcePermissionSHA256,
            "sourceAcquisitionSHA256": s.sourceAcquisitionSHA256,
            "sourceFetchedAt": s.sourceFetchedAt,
            "sourceExpiresAt": s.sourceExpiresAt,
            "sourceAccessValidUntil": s.accessValidUntil,
            "course": ["id": s.courseId, "name": s.courseName],
            "tee": ["id": s.teeId, "name": s.teeName],
            "hole": ["id": s.holeId, "number": s.holeNumber, "par": s.par, "scorecardDistance": s.scorecardDistance, "distanceUnit": s.distanceUnit],
            "allowedFields": fields,
            "deviceLocalSource": true,
            "watchPersistence": false,
            "serverPersistence": false,
            "providerRequests": 0,
            "paidRequestsAuthorized": 0
        ]
        let bytes = try JSONSerialization.data(withJSONObject: proof, options: [.sortedKeys])
        guard bytes.count <= 16_384 else { throw Failure.closed }
        return Prepared(payload: bytes, challengeId: challengeId, challengeDigest: hash(challengeBytes), expiresAt: min(challengeExpiry, s.sourceExpiresAt, s.accessValidUntil))
    }

    static func sign(_ prepared: Prepared, identity: SecIdentity, expectedCertificateSHA256: String, expectedPublicKeyX963SHA256: String, requireSecureEnclave: Bool = true) throws -> [String: String] {
        var certificate: SecCertificate?, privateKey: SecKey?
        guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate,
              hash(SecCertificateCopyData(certificate) as Data) == expectedCertificateSHA256,
              let certificateKey = SecCertificateCopyKey(certificate),
              let point = SecKeyCopyExternalRepresentation(certificateKey, nil) as Data?,
              point.count == 65, point.first == 0x04, hash(point) == expectedPublicKeyX963SHA256,
              SecIdentityCopyPrivateKey(identity, &privateKey) == errSecSuccess, let privateKey,
              let attributes = SecKeyCopyAttributes(privateKey) as? [String: Any],
              attributes[kSecAttrKeyType as String] as? String == (kSecAttrKeyTypeECSECPrimeRandom as String),
              (attributes[kSecAttrKeySizeInBits as String] as? NSNumber)?.intValue == 256,
              !requireSecureEnclave || attributes[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String,
              let signature = SecKeyCreateSignature(privateKey, .ecdsaSignatureMessageX962SHA256, prepared.payload as CFData, nil) as Data? else { throw Failure.closed }
        return ["algorithm": "ECDSA-SHA256", "payloadBase64": prepared.payload.base64EncodedString(), "signatureBase64": signature.base64EncodedString()]
    }

    static func verify(_ envelope: [String: Any], phoneKey: SecKey) -> [String: Any]? {
        guard exact(envelope, ["algorithm", "payloadBase64", "signatureBase64"]), envelope["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = envelope["payloadBase64"] as? String, let payload = Data(base64Encoded: payloadText), payload.count <= 16_384,
              payload.base64EncodedString() == payloadText, let signatureText = envelope["signatureBase64"] as? String,
              let signature = Data(base64Encoded: signatureText), signature.base64EncodedString() == signatureText,
              SecKeyVerifySignature(phoneKey, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let value = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
              exact(value, ["schemaVersion", "canonicalization", "purpose", "challengeId", "challengeNonceSHA256", "challengePayloadSHA256", "challengeIssuedAt", "challengeExpiresAt", "issuedAt", "expiresAt", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "phonePublicKeyX963SHA256", "watchInstallationScope", "pairingBindingSHA256", "roundId", "publicId", "sourceNormalizedSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceFetchedAt", "sourceExpiresAt", "sourceAccessValidUntil", "course", "tee", "hole", "allowedFields", "deviceLocalSource", "watchPersistence", "serverPersistence", "providerRequests", "paidRequestsAuthorized"]),
              value["schemaVersion"] as? String == proofSchema,
              value["canonicalization"] as? String == "sorted-keys-utf8-v1",
              value["purpose"] as? String == "soulgolf.scorecard-watch.v2.device-local-proof",
              value["publicId"] as? String == "2XS4FGGP",
              let course = value["course"] as? [String: Any], exact(course, ["id", "name"]), scalar(course["id"]), course["name"] as? String != nil,
              let tee = value["tee"] as? [String: Any], exact(tee, ["id", "name"]), scalar(tee["id"]), tee["name"] as? String != nil,
              let hole = value["hole"] as? [String: Any], exact(hole, ["id", "number", "par", "scorecardDistance", "distanceUnit"]), scalar(hole["id"]),
              let number = hole["number"] as? Int, (1...18).contains(number), let par = hole["par"] as? Int, (3...6).contains(par),
              let distance = hole["scorecardDistance"] as? Double, distance.isFinite, distance > 0, distance <= 1000,
              ["yd", "m"].contains(hole["distanceUnit"] as? String ?? ""),
              value["deviceLocalSource"] as? Bool == true, value["watchPersistence"] as? Bool == false,
              value["serverPersistence"] as? Bool == false, value["providerRequests"] as? Int == 0,
              value["paidRequestsAuthorized"] as? Int == 0 else { return nil }
        return value
    }
}
