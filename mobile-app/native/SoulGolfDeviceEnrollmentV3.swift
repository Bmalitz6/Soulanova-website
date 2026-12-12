import Foundation
import Security
import CryptoKit
import CoreFoundation
import UIKit

enum SoulGolfEnrollmentNativeError {
    static let domain = "SoulGolfDeviceEnrollment.Native"
    private static let codes: [String: Int] = [
        "enrollment_preflight":2107,"enrollment_ca_validation":2108,"enrollment_existing_profile_check":2109,
        "enrollment_pending_journal_validation":2110,"enrollment_key_generation":2111,"enrollment_csr_creation":2112,
        "enrollment_pending_journal_persistence":2113,"enrollment_challenge_transport":2114,
        "enrollment_challenge_http":2115,"enrollment_http_cache_policy":2116,"enrollment_challenge_validation":2117,
        "enrollment_device_proof_signing":2118,"enrollment_commit_transport":2119,"enrollment_commit_http":2120,
        "enrollment_certificate_import":2121,"enrollment_certificate_binding":2122,
        "enrollment_signed_profile_validation":2123,"enrollment_profile_persistence":2124,
        "enrollment_tls_host_validation":2125,"enrollment_tls_server_trust":2126,
        "enrollment_tls_challenge_rejected":2127,"enrollment_response_validation":2128,
        "enrollment_interrupted":2129,"enrollment_native_preparation":2130
    ]

    static func wrap(_ error: Error, operation: String, httpStatus: Int? = nil) -> NSError {
        let prior=error as NSError
        if prior.domain == domain, prior.userInfo["soulGolfOperation"] != nil { return prior }
        var actualOperation=operation, status=httpStatus
        var underlyingDomain: String?=prior.domain
        var underlyingCode: Int?=prior.code
        var serverCode: String?
        if let failure=error as? SoulGolfDeviceEnrollmentV3.SecurityFailure {
            actualOperation=failure.operation;underlyingDomain=failure.domain;underlyingCode=failure.code
        } else if let failure=error as? SoulGolfDeviceEnrollmentV3.Failure {
            switch failure {
            case .transport(let op,let d,let c,let s):actualOperation=op;underlyingDomain=d;underlyingCode=c;status=s ?? status
            case .http(let op,let s,let responseCode):
                actualOperation=op;underlyingDomain="NSHTTPURLResponse";underlyingCode=s;status=s
                serverCode=responseCode
            case .trust(let op,let d,let c):actualOperation=op;underlyingDomain=d;underlyingCode=c
            case .closed:actualOperation=operation
            case .response:actualOperation="enrollment_response_validation"
            case .challenge:actualOperation="enrollment_challenge_validation"
            case .proof:actualOperation="enrollment_device_proof_signing"
            case .profile:actualOperation="enrollment_signed_profile_validation"
            case .certificate:actualOperation="enrollment_certificate_import"
            case .keychain:actualOperation="enrollment_pending_journal_persistence"
            case .interrupted:actualOperation="enrollment_interrupted"
            }
        }
        let code=codes[actualOperation] ?? codes[operation] ?? 2130
        var info:[String:Any]=["soulGolfOperation":actualOperation,"soulGolfErrorDomain":underlyingDomain ?? prior.domain,
                              "soulGolfErrorCode":underlyingCode ?? prior.code,"soulGolfEnrollmentFailureCode":code]
        if let status, (100...599).contains(status) { info["soulGolfHTTPStatus"]=status }
        if let serverCode, SoulGolfDeviceEnrollmentV3.safeServerCodes.contains(serverCode) { info["soulGolfServerCode"]=serverCode }
        if let failure=error as? SoulGolfDeviceEnrollmentV3.SecurityFailure,
           SoulGolfDeviceEnrollmentV3.safeValidationCategories.contains(failure.category) {
            info["soulGolfValidationCategory"]=failure.category
        }
        return NSError(domain:domain,code:code,userInfo:info)
    }
}

/// Authenticated first-time Development device enrollment. This client never
/// exports a private key, issues course permissions, or invokes a provider.
/// Challenge/commit artifacts are retained locally so the identical proof can
/// recover a lost public response without creating a second enrollment.
final class SoulGolfDeviceEnrollmentV3: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    static let origin = "https://golf-dev.soulanova.com"
    static let path = "/device/enrollment-v3"
    static let developmentProject = "rhkaerduobytsmezllpe"
    static let enrollmentCASHA256 = "82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b"
    static let profileService = "com.soulanova.golf.gps.native-review.v1"
    fileprivate static let safeServerCodes: Set<String> = [
        "CHALLENGE_EXPIRED", "DEVICE_PROOF_INVALID", "SIGNED_CHALLENGE_SIGNATURE_INVALID",
        "SIGNED_CHALLENGE_PAYLOAD_INVALID", "ENTITLEMENT_REQUIRED", "MEMBER_SESSION_INVALID",
        "ENROLLMENT_ALREADY_EXISTS", "ENROLLMENT_CONFLICT", "DEVICE_ENROLLMENT_UNAVAILABLE"
    ]
    fileprivate static let safeValidationCategories: Set<String> = [
        "response_payload_not_json_object","response_top_level_keys_invalid","response_schema_version_invalid",
        "response_provider_requests_invalid","response_paid_requests_authorized_invalid",
        "response_installation_binding_mismatch","response_public_key_binding_mismatch",
        "response_ca_der_encoding_invalid","response_ca_binding_mismatch",
        "response_client_certificate_encoding_invalid","response_signed_profile_envelope_invalid",
        "response_signed_profile_keys_invalid","response_signed_profile_algorithm_invalid",
        "response_signed_profile_payload_encoding_invalid","response_signed_profile_signature_encoding_invalid",
        "response_client_certificate_hash_mismatch","response_profile_payload_hash_mismatch",
        "response_certificate_expiry_type_invalid","response_enrollment_expiry_type_invalid",
        "response_certificate_expired","response_enrollment_expired","response_certificate_outlives_enrollment",
        "response_enrollment_id_invalid","response_server_leaf_binding_unavailable","response_server_leaf_binding_invalid",
        "profile_payload_not_json","profile_key_set_invalid","profile_schema_invalid","profile_revision_invalid",
        "profile_enrollment_id_mismatch","profile_project_mismatch","profile_member_binding_mismatch",
        "profile_installation_binding_mismatch","profile_public_key_binding_mismatch","profile_certificate_hash_mismatch",
        "profile_ca_binding_mismatch","profile_origin_mismatch","profile_tls_mode_mismatch",
        "profile_server_leaf_pin_mismatch","profile_enrollment_expiry_mismatch","profile_certificate_expiry_mismatch",
        "profile_issued_at_invalid","profile_enrollment_ttl_exceeded","profile_certificate_ttl_exceeded",
        "profile_ca_signature_invalid"
    ]
    // Keep first-time V3 recovery separate from the older manual/synthetic
    // enrollment record. A new protocol attempt must never overwrite it.
    static let pendingService = "com.soulanova.golf.gps.device-enrollment-v3.pending.v1"
    static let identityLabel = "com.soulanova.golf.gps.client-identity.v1"

    enum Failure: Error {
        case closed, response, challenge, proof, profile, certificate, keychain, interrupted
        case transport(operation: String, domain: String, code: Int, httpStatus: Int?)
        case http(operation: String, status: Int, serverCode: String?)
        case trust(operation: String, domain: String, code: Int)
    }
    struct SecurityFailure: Error {
        let operation:String
        let domain:String
        let code:Int
        let category:String
        init(operation:String,domain:String,code:Int,category:String="") {
            self.operation=operation;self.domain=domain;self.code=code;self.category=category
        }
    }

    typealias Completion = (Result<[String: Any], Error>) -> Void

    private let member: String
    private var token: String
    private let privateKey: SecKey
    private let point: Data
    private let csr: Data
    private let caDER: Data
    private let completion: Completion
    private let endpoint = URL(string: origin + path)!
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var response = Data()
    private var status = 0
    private var acceptedResponse = false
    private var responseFailure: Error?
    private var responseHTTPStatus: Int?
    private var currentOperation="enrollment_preflight"
    private var phase = "challenge"
    private var challengePayload: [String: Any]?
    private var challengeBytes: Data?
    private var signedChallenge: [String: Any]?
    private var deviceProof: [String: Any]?
    private var enrollmentScope = ""
    private var csrDigest = ""
    private var pointDigest = ""
    private var idempotencyKey = ""
    private var challengeExpiresAt: Int64 = 0
    private var peerLeafSHA256: String?
    private var finished = false
    private var recoverCommittedAttempt = false
    private var didRefreshExpiredChallenge = false

    init(member: String, token: String, privateKey: SecKey, point: Data, csr: Data, caDER: Data,
         completion: @escaping Completion) {
        self.member = member; self.token = token; self.privateKey = privateKey
        self.point = point; self.csr = csr; self.caDER = caDER; self.completion = completion
        super.init()
    }

    private func sha(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    private func canonicalBase64(_ value: Any?, limit: Int) -> Data? {
        guard let text = value as? String, text.utf8.count <= limit * 2,
              let data = Data(base64Encoded: text), data.count <= limit,
              data.base64EncodedString() == text else { return nil }
        return data
    }
    private func integer(_ value: Any?) -> Int64? {
        guard let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return nil }
        let d = n.doubleValue, i = n.int64Value
        return d.isFinite && d.rounded(.towardZero) == d && Double(i) == d ? i : nil
    }
    private func random(_ count: Int) throws -> Data {
        var data = Data(count: count)
        let status = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, count, $0.baseAddress!) }
        guard status == errSecSuccess else { throw Failure.closed }
        return data
    }
    private func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
    private func envelope(_ value: Any?) -> ([String: Any], Data, Data)? {
        guard let e = value as? [String: Any], Set(e.keys) == Set(["algorithm", "payloadBase64", "signatureBase64"]),
              e["algorithm"] as? String == "ECDSA-SHA256",
              let payload = canonicalBase64(e["payloadBase64"], limit: 32768),
              let signature = canonicalBase64(e["signatureBase64"], limit: 1024) else { return nil }
        return (e, payload, signature)
    }
    private func caCertificate() throws -> SecCertificate {
        guard sha(caDER) == Self.enrollmentCASHA256,
              let cert = SecCertificateCreateWithData(nil, caDER as CFData) else { throw Failure.challenge }
        return cert
    }
    private func verify(_ envelopeValue: Any, ca: SecCertificate) throws -> (Data, [String: Any]) {
        guard let (_, payload, signature) = envelope(envelopeValue),
              let publicKey = SecCertificateCopyKey(ca),
              SecKeyVerifySignature(publicKey, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let object = try JSONSerialization.jsonObject(with: payload) as? [String: Any] else { throw Failure.challenge }
        return (payload, object)
    }
    private func submit(_ body: [String: Any], phase: String) throws {
        currentOperation=phase == "challenge" ? "enrollment_challenge_transport" : "enrollment_commit_transport"
        guard !finished, UIApplication.shared.applicationState == .active,
              let session, let bytes = try? JSONSerialization.data(withJSONObject: body, options: [.sortedKeys, .withoutEscapingSlashes]),
              bytes.count <= 32768 else { throw Failure.interrupted }
        self.phase = phase; response.removeAll(keepingCapacity: false)
        responseFailure = nil; responseHTTPStatus = nil
        status = 0; acceptedResponse = false
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 20)
        request.httpMethod = "POST"; request.httpBody = bytes
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("private, no-store, max-age=0", forHTTPHeaderField: "Cache-Control")
        task = session.dataTask(with: request)
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_request_created",code:phase == "challenge" ? "enrollment_challenge_request_created":"enrollment_commit_request_created",route:"profile_renewal",operation:currentOperation)
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_dispatch_started",code:phase == "challenge" ? "enrollment_challenge_dispatched":"enrollment_commit_dispatched",route:"profile_renewal",operation:currentOperation)
        // This means URLSession accepted the task for dispatch; it does not
        // claim that an HTTP request reached the gateway. The response/TLS
        // callbacks below record that boundary separately.
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_request_sent",code:phase == "challenge" ? "enrollment_challenge_task_resumed":"enrollment_commit_task_resumed",route:"profile_renewal",operation:currentOperation)
        task?.resume()
    }

    func start(pending: [String: Any]?) {
        do {
            currentOperation="enrollment_preflight"
            guard member.range(of: "^[0-9a-fA-F-]{36}$", options: .regularExpression) != nil,
                  token.utf8.count <= 16384, !token.isEmpty, !token.contains("\r"), !token.contains("\n"),
                  endpoint.scheme == "https", endpoint.host == "golf-dev.soulanova.com",
                  UIApplication.shared.applicationState == .active else { throw Failure.closed }
            currentOperation="enrollment_ca_validation"
            _ = try caCertificate()
            if let pending {
                currentOperation="enrollment_pending_journal_validation"
                guard pending["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.pending.v1",
                      pending["memberScope"] as? String == member else { throw Failure.response }
            }
            if let pending, pending["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.pending.v1",
               pending["memberScope"] as? String == member,
               let install = pending["installationScope"] as? String,
               let csrText = pending["csrDERBase64"] as? String,
               let csrDigest = pending["csrSHA256"] as? String,
               let pointDigest = pending["publicKeyX963SHA256"] as? String,
               let idempotency = pending["idempotencyKey"] as? String {
                currentOperation="enrollment_pending_journal_validation"
                guard let publicKey = SecKeyCopyPublicKey(privateKey),
                      let actualPoint = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?,
                      point.count == 65, point.first == 4, actualPoint == point,
                      sha(point) == pointDigest,
                      install == "GPS-" + pointDigest.prefix(32) else { throw Failure.closed }
                self.enrollmentScope = install; self.csrDigest = csrDigest
                self.pointDigest = pointDigest; self.idempotencyKey = idempotency
                guard let csr = canonicalBase64(csrText, limit: 24000), sha(csr) == csrDigest else { throw Failure.closed }
                if let signed = pending["signedChallenge"], let proof = pending["deviceProof"] as? [String: Any],
                   let attempted = pending["commitAttempted"] as? Bool {
                    let verified = try verify(signed, ca: caCertificate())
                    let challenge = verified.1
                    let challengeKeys: Set<String> = ["schemaVersion","challengeId","nonceBase64","memberScope","installationScope",
                        "publicKeyX963SHA256","csrSHA256","entitlementRevision","policyRevision","issuedAt","expiresAt"]
                    guard Set(challenge.keys) == challengeKeys,
                          challenge["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.challenge.v1",
                          challenge["memberScope"] as? String == member,
                          challenge["installationScope"] as? String == enrollmentScope,
                          challenge["publicKeyX963SHA256"] as? String == pointDigest,
                          challenge["csrSHA256"] as? String == csrDigest,
                          let nonce = canonicalBase64(challenge["nonceBase64"], limit:32), nonce.count == 32,
                          let challengeID = challenge["challengeId"] as? String,
                          challengeID.range(of:"^[A-Za-z0-9_-]{24,120}$",options:.regularExpression) != nil,
                          let issued = integer(challenge["issuedAt"]), let expires = integer(challenge["expiresAt"]),
                          let entitlementRevision = integer(challenge["entitlementRevision"]), entitlementRevision > 0,
                          let policyRevision = integer(challenge["policyRevision"]), policyRevision > 0,
                          expires > issued, expires - issued <= 60000,
                          proof["challengeId"] as? String == challenge["challengeId"] as? String,
                          proof["challengePayloadSHA256"] as? String == sha(verified.0),
                          proof["nonceSHA256"] as? String == sha(nonce),
                          proof["memberScope"] as? String == member,
                          proof["installationScope"] as? String == enrollmentScope,
                          proof["publicKeyX963SHA256"] as? String == pointDigest,
                          proof["csrSHA256"] as? String == csrDigest,
                          integer(proof["issuedAt"]) == issued, integer(proof["expiresAt"]) == expires,
                          integer(proof["entitlementRevision"]) == entitlementRevision,
                          integer(proof["policyRevision"]) == policyRevision,
                          proof["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.device-proof.v1",
                          proof["canonicalization"] as? String == "sorted-keys-utf8-v1",
                          proof["purpose"] as? String == "soulgolf.device-enrollment-v3",
                          let signature = canonicalBase64(proof["signatureDerBase64"],limit:1024),
                          proof.keys.contains("signatureDerBase64") else { throw Failure.challenge }
                    var unsignedProof = proof
                    unsignedProof.removeValue(forKey:"signatureDerBase64")
                    let proofBytes = try JSONSerialization.data(withJSONObject:unsignedProof,options:[.sortedKeys,.withoutEscapingSlashes])
                    currentOperation="enrollment_pending_journal_validation"
                    guard let proofVerifier=SecKeyCopyPublicKey(privateKey) else {
                        throw SecurityFailure(operation:currentOperation,domain:"SoulGolfDeviceEnrollmentV3.ProofVerification",code:1)
                    }
                    var proofVerificationError:Unmanaged<CFError>?
                    guard SecKeyVerifySignature(proofVerifier,.ecdsaSignatureMessageX962SHA256,proofBytes as CFData,signature as CFData,&proofVerificationError) else {
                        if let error=proofVerificationError?.takeRetainedValue() {
                            throw SecurityFailure(operation:currentOperation,domain:CFErrorGetDomain(error) as String,code:CFErrorGetCode(error))
                        }
                        throw SecurityFailure(operation:currentOperation,domain:"SoulGolfDeviceEnrollmentV3.ProofVerification",code:2)
                    }
                    self.signedChallenge = signed as? [String: Any]; self.deviceProof = proof
                    self.challengePayload = challenge; self.challengeBytes = verified.0
                    self.challengeExpiresAt = integer(challenge["expiresAt"]) ?? 0
                    if attempted { recoverCommittedAttempt = true }
                }
                if pending["commitAttempted"] as? Bool == true && !recoverCommittedAttempt { throw Failure.response }
            } else {
                currentOperation="enrollment_key_generation"
                let privateKey = self.privateKey
                guard let publicKey = SecKeyCopyPublicKey(privateKey),
                      let actualPoint = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?, actualPoint == point,
                      point.count == 65, point.first == 4 else { throw Failure.closed }
                self.pointDigest = sha(point); self.enrollmentScope = "GPS-" + pointDigest.prefix(32)
                self.csrDigest = sha(csr)
                self.idempotencyKey = base64URL(try random(24))
            }
            let configuration = URLSessionConfiguration.ephemeral
            configuration.urlCache = nil; configuration.httpCookieStorage = nil; configuration.urlCredentialStorage = nil
            configuration.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
            let created = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
            self.session = created
            if recoverCommittedAttempt, let savedCSR = canonicalBase64(pending?["csrDERBase64"], limit:24000) {
                submitCommit(csr:savedCSR)
            } else {
                currentOperation="enrollment_csr_creation"
                let body: [String: Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.request.v1","action":"challenge",
                    "installationScope":enrollmentScope,"publicKeyX963Base64":point.base64EncodedString(),
                    "csrDERBase64":csr.base64EncodedString(),"csrSHA256":csrDigest,"idempotencyKey":idempotencyKey]
                let saved: [String: Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.pending.v1",
                    "memberScope":member,"installationScope":enrollmentScope,
                    "csrDERBase64":csr.base64EncodedString(),"csrSHA256":csrDigest,
                    "publicKeyX963SHA256":pointDigest,"idempotencyKey":idempotencyKey,
                    "commitAttempted":false]
                currentOperation="enrollment_pending_journal_persistence"
                try persistPending(saved)
                try submit(body, phase: "challenge")
            }
        } catch { finish(.failure(error)) }
    }

    private func submitCommit(csr: Data) {
        // Proof signing is completed by challengeResponse before this method.
        // This method validates expiry, persists the exact signed proof, then
        // submits its idempotent commit; report those stages independently.
        currentOperation="enrollment_challenge_validation"
        guard let signedChallenge, let deviceProof, let challengePayload,
              let expiry = integer(challengePayload["expiresAt"]), expiry == challengeExpiresAt,
              expiry > Int64(Date().timeIntervalSince1970 * 1000) || recoverCommittedAttempt else {
            finish(.failure(Failure.challenge)); return
        }
        let challengeId = challengePayload["challengeId"] as? String ?? ""
        let pending: [String: Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.pending.v1",
            "memberScope":member,"installationScope":enrollmentScope,
            "csrDERBase64":csr.base64EncodedString(),"csrSHA256":csrDigest,
            "publicKeyX963SHA256":pointDigest,"idempotencyKey":idempotencyKey,
            "signedChallenge":signedChallenge,"deviceProof":deviceProof,"challengeExpiresAt":challengeExpiresAt,
            "commitAttempted":true]
        do {
            try persistPending(pending)
            currentOperation="enrollment_commit_transport"
            try submit(["schemaVersion":"soulgolf.device-enrollment-v3.request.v1","action":"commit",
                "installationScope":enrollmentScope,"challengeId":challengeId,"signedChallenge":signedChallenge,
                "csrDERBase64":csr.base64EncodedString(),"deviceProof":deviceProof], phase:"commit")
        } catch { finish(.failure(error)) }
    }

    private func persistPending(_ object: [String: Any]) throws {
        currentOperation="enrollment_pending_journal_persistence"
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]), data.count <= 65536 else {
            throw SecurityFailure(operation:currentOperation,domain:"SoulGolfDeviceEnrollmentV3.PendingJournal",code:1)
        }
        let q: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:Self.pendingService,kSecAttrAccount as String:member]
        let attrs: [String: Any] = [kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let result = SecItemUpdate(q as CFDictionary, attrs as CFDictionary)
        if result == errSecItemNotFound {
            let addStatus=SecItemAdd(q.merging(attrs, uniquingKeysWith: { _, b in b }) as CFDictionary, nil)
            guard addStatus==errSecSuccess else {
                throw SecurityFailure(operation:currentOperation,domain:NSOSStatusErrorDomain,code:Int(addStatus))
            }
        } else if result != errSecSuccess {
            throw SecurityFailure(operation:currentOperation,domain:NSOSStatusErrorDomain,code:Int(result))
        }
    }

    private func challengeResponse(_ data: Data) throws {
        currentOperation="enrollment_challenge_validation"
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              Set(object.keys) == Set(["schemaVersion","signedChallenge","providerRequests","paidRequestsAuthorized"]),
              object["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.challenge-response.v1",
              integer(object["providerRequests"]) == 0, integer(object["paidRequestsAuthorized"]) == 0,
              let envelope = self.envelope(object["signedChallenge"]) else { throw Failure.challenge }
        let verified = try verify(envelope.0, ca: caCertificate())
        let p = verified.1
        let keys: Set<String> = ["schemaVersion","challengeId","nonceBase64","memberScope","installationScope",
            "publicKeyX963SHA256","csrSHA256","entitlementRevision","policyRevision","issuedAt","expiresAt"]
        guard Set(p.keys) == keys, p["schemaVersion"] as? String == "soulgolf.device-enrollment-v3.challenge.v1",
              p["memberScope"] as? String == member, p["installationScope"] as? String == enrollmentScope,
              p["publicKeyX963SHA256"] as? String == pointDigest, p["csrSHA256"] as? String == csrDigest,
              let nonce = canonicalBase64(p["nonceBase64"], limit: 32), nonce.count == 32,
              let issued = integer(p["issuedAt"]), let expires = integer(p["expiresAt"]),
              let entitlement = integer(p["entitlementRevision"]), entitlement > 0,
              let policy = integer(p["policyRevision"]), policy > 0,
              issued <= Int64(Date().timeIntervalSince1970 * 1000), expires > Int64(Date().timeIntervalSince1970 * 1000),
              expires > issued, expires - issued <= 60000,
              let challengeId = p["challengeId"] as? String, challengeId.range(of:"^[A-Za-z0-9_-]{24,120}$",options:.regularExpression) != nil else { throw Failure.challenge }
        self.signedChallenge = envelope.0; self.challengePayload = p; self.challengeBytes = envelope.1
        self.challengeExpiresAt = expires
        let unsigned: [String: Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.device-proof.v1",
            "canonicalization":"sorted-keys-utf8-v1","purpose":"soulgolf.device-enrollment-v3",
            "challengeId":challengeId,"challengePayloadSHA256":sha(envelope.1),"nonceSHA256":sha(nonce),
            "memberScope":member,"installationScope":enrollmentScope,"publicKeyX963SHA256":pointDigest,
            "csrSHA256":csrDigest,"entitlementRevision":entitlement,"policyRevision":policy,
            "issuedAt":issued,"expiresAt":expires]
        currentOperation="enrollment_device_proof_signing"
        let proofBytes = try JSONSerialization.data(withJSONObject: unsigned, options: [.sortedKeys, .withoutEscapingSlashes])
        let algorithm = SecKeyAlgorithm.ecdsaSignatureMessageX962SHA256
        guard SecKeyIsAlgorithmSupported(privateKey, .sign, algorithm) else {
            throw SecurityFailure(operation: currentOperation, domain: "SoulGolfDeviceEnrollmentV3.KeyCapability", code: 1)
        }
        var signingError: Unmanaged<CFError>?
        guard let signature = SecKeyCreateSignature(privateKey, algorithm, proofBytes as CFData, &signingError) as Data? else {
            if let error = signingError?.takeRetainedValue() {
                throw SecurityFailure(operation: currentOperation,
                    domain: CFErrorGetDomain(error) as String, code: CFErrorGetCode(error))
            }
            throw Failure.proof
        }
        guard let publicKey = SecKeyCopyPublicKey(privateKey),
              SecKeyVerifySignature(publicKey, algorithm, proofBytes as CFData, signature as CFData, nil) else {
            throw Failure.proof
        }
        var proof = unsigned; proof["signatureDerBase64"] = signature.base64EncodedString()
        self.deviceProof = proof
        guard let csr = pendingCSR() else { throw Failure.response }
        submitCommit(csr: csr)
    }

    private func pendingCSR() -> Data? {
        var result: CFTypeRef?
        let q: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:Self.pendingService,
            kSecAttrAccount as String:member,kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data,
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              object["installationScope"] as? String == enrollmentScope else { return nil }
        return canonicalBase64(object["csrDERBase64"], limit:24000)
    }

    private func successResponse(_ data: Data) throws -> [String: Any] {
        currentOperation="enrollment_response_validation"
        let context = SoulGolfEnrollmentResponseEnvelope.Context(installationScope: enrollmentScope,
            publicKeyX963SHA256: pointDigest, trustedCADER: caDER, peerLeafSHA256: peerLeafSHA256,
            nowMilliseconds: Int64(Date().timeIntervalSince1970 * 1000))
        let response: SoulGolfEnrollmentResponseEnvelope.Validated
        do {
            response = try SoulGolfEnrollmentResponseEnvelope.validate(data, context: context)
        } catch let failure as SoulGolfEnrollmentResponseEnvelope.Failure {
            throw SecurityFailure(operation: currentOperation, domain: "SoulGolfDeviceEnrollmentV3.ResponseValidation",
                                  code: failure.code, category: failure.category)
        }
        let object = response.object
        let certBytes = response.certificateDER
        let profileEnvelope = (response.profileEnvelope, response.profilePayload, response.profileSignature)
        let certExpiry = response.certificateExpiresAt
        let enrollmentExpiry = response.enrollmentExpiresAt
        let enrollmentId = response.enrollmentId
        let ca = try caCertificate()
        func rejectProfile(_ category:String,_ code:Int) -> SecurityFailure {
            SecurityFailure(operation:"enrollment_signed_profile_validation",domain:"SoulGolfDeviceEnrollmentV3.ProfileValidation",code:code,category:category)
        }
        guard let profile = try? JSONSerialization.jsonObject(with: profileEnvelope.1) as? [String: Any] else {
            throw rejectProfile("profile_payload_not_json",1)
        }
        let required: Set<String> = ["schemaVersion","profileRevision","enrollmentId","origin","developmentProjectRef",
            "issuedAt","enrollmentExpiresAt","certificateExpiresAt","caDERBase64","serverCertificateSHA256",
            "tlsTrust","clientCertificateSHA256","memberScope","installationScope","publicKeyX963SHA256"]
        guard Set(profile.keys) == required else { throw rejectProfile("profile_key_set_invalid",2) }
        guard profile["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2" else { throw rejectProfile("profile_schema_invalid",3) }
        guard integer(profile["profileRevision"]) == 1 else { throw rejectProfile("profile_revision_invalid",4) }
        guard profile["enrollmentId"] as? String == enrollmentId else { throw rejectProfile("profile_enrollment_id_mismatch",5) }
        guard profile["developmentProjectRef"] as? String == Self.developmentProject else { throw rejectProfile("profile_project_mismatch",6) }
        guard profile["memberScope"] as? String == member else { throw rejectProfile("profile_member_binding_mismatch",7) }
        guard profile["installationScope"] as? String == enrollmentScope else { throw rejectProfile("profile_installation_binding_mismatch",8) }
        guard profile["publicKeyX963SHA256"] as? String == pointDigest else { throw rejectProfile("profile_public_key_binding_mismatch",9) }
        guard profile["clientCertificateSHA256"] as? String == sha(certBytes) else { throw rejectProfile("profile_certificate_hash_mismatch",10) }
        guard profile["caDERBase64"] as? String == caDER.base64EncodedString() else { throw rejectProfile("profile_ca_binding_mismatch",11) }
        guard profile["origin"] as? String == Self.origin else { throw rejectProfile("profile_origin_mismatch",12) }
        guard profile["tlsTrust"] as? String == "system-pki-hostname-validated+signed-leaf-sha256" else { throw rejectProfile("profile_tls_mode_mismatch",13) }
        guard profile["serverCertificateSHA256"] as? String == peerLeafSHA256 else { throw rejectProfile("profile_server_leaf_pin_mismatch",14) }
        guard integer(profile["enrollmentExpiresAt"]) == enrollmentExpiry else { throw rejectProfile("profile_enrollment_expiry_mismatch",15) }
        guard integer(profile["certificateExpiresAt"]) == certExpiry else { throw rejectProfile("profile_certificate_expiry_mismatch",16) }
        guard let profileIssued = integer(profile["issuedAt"]),profileIssued <= Int64(Date().timeIntervalSince1970 * 1000) else {
            throw rejectProfile("profile_issued_at_invalid",17)
        }
        guard enrollmentExpiry <= profileIssued + 90 * 86400000 else { throw rejectProfile("profile_enrollment_ttl_exceeded",18) }
        guard certExpiry <= profileIssued + 90 * 86400000 else { throw rejectProfile("profile_certificate_ttl_exceeded",19) }
        guard let signer = SecCertificateCopyKey(ca),
              SecKeyVerifySignature(signer,.ecdsaSignatureMessageX962SHA256,profileEnvelope.1 as CFData,profileEnvelope.2 as CFData,nil) else {
            throw rejectProfile("profile_ca_signature_invalid",20)
        }
        currentOperation="enrollment_certificate_import"
        guard let cert = SecCertificateCreateWithData(nil, certBytes as CFData),
              let certKey = SecCertificateCopyKey(cert),
              let certPoint = SecKeyCopyExternalRepresentation(certKey,nil) as Data?, certPoint == point,
              let certValidity = try? SoulGolfDerivedWatchPermission.certificateValidity(certBytes),
              certValidity.notBefore <= Int64(Date().timeIntervalSince1970 * 1000),
              certValidity.notAfter == certExpiry, certExpiry <= enrollmentExpiry,
              enrollmentExpiry <= Int64(Date().timeIntervalSince1970 * 1000) + 90 * 86400000,
              trustedClientCertificate(cert, ca:ca, certificateDER:certBytes) else { throw Failure.certificate }
        return ["profile":profile,"signedProfile":profileEnvelope.0,"clientCertificateDER":certBytes,
                "enrollmentId":enrollmentId,"certificateSHA256":sha(certBytes)]
    }

    private struct DERReader {
        struct Item { let tag: UInt8; let content: Range<Int> }
        let bytes: [UInt8]
        let end: Int
        var offset: Int
        init(_ bytes: [UInt8], _ range: Range<Int>? = nil) { self.bytes=bytes;self.offset=range?.lowerBound ?? 0;self.end=range?.upperBound ?? bytes.count }
        mutating func take(_ expected: UInt8? = nil) throws -> Item {
            guard offset < end else { throw Failure.certificate }
            let tag=bytes[offset];offset += 1
            guard (expected == nil || tag == expected),offset < end else { throw Failure.certificate }
            let first=bytes[offset];offset += 1
            var length=Int(first)
            if first & 0x80 != 0 {
                let count=Int(first & 0x7f)
                guard count > 0,count <= 3,count <= end-offset,bytes[offset] != 0 else { throw Failure.certificate }
                length=0
                for _ in 0..<count { length=length*256+Int(bytes[offset]);offset += 1 }
                guard length >= 128 else { throw Failure.certificate }
            }
            guard length <= end-offset else { throw Failure.certificate }
            let range=offset..<(offset+length);offset += length
            return Item(tag:tag,content:range)
        }
    }
    private func clientAuthOnly(_ certificateDER: Data) -> Bool {
        do {
            let bytes=[UInt8](certificateDER);var top=DERReader(bytes)
            let root=try top.take(0x30);guard top.offset==top.end else{return false}
            var certificate=DERReader(bytes,root.content);let tbs=try certificate.take(0x30)
            _=try certificate.take(0x30);_=try certificate.take(0x03)
            guard certificate.offset==certificate.end else{return false}
            var fields=DERReader(bytes,tbs.content)
            if fields.offset<fields.end,bytes[fields.offset]==0xa0{_=try fields.take(0xa0)}
            _=try fields.take(0x02);_=try fields.take(0x30);_=try fields.take(0x30)
            _=try fields.take(0x30);_=try fields.take(0x30);_=try fields.take(0x30)
            var extendedKeyUsage: [[UInt8]]?
            while fields.offset<fields.end {
                let optional=try fields.take()
                guard optional.tag==0x81 || optional.tag==0x82 || optional.tag==0xa3 else{return false}
                guard optional.tag==0xa3 else{continue}
                var explicit=DERReader(bytes,optional.content);let sequence=try explicit.take(0x30)
                guard explicit.offset==explicit.end else{return false}
                var extensions=DERReader(bytes,sequence.content)
                while extensions.offset<extensions.end {
                    let entry=try extensions.take(0x30);var item=DERReader(bytes,entry.content)
                    let oid=try item.take(0x06)
                    let oidBytes=Array(bytes[oid.content])
                    if oidBytes == [0x55,0x1d,0x25] {
                        guard extendedKeyUsage == nil else{return false}
                        if item.offset<item.end,bytes[item.offset]==0x01{_=try item.take(0x01)}
                        let value=try item.take(0x04);guard item.offset==item.end else{return false}
                        var inner=DERReader(bytes,value.content);let usages=try inner.take(0x30)
                        guard inner.offset==inner.end else{return false}
                        var usageReader=DERReader(bytes,usages.content);var usageOIDs=[[UInt8]]()
                        while usageReader.offset<usageReader.end {
                            let usage=try usageReader.take(0x06);usageOIDs.append(Array(bytes[usage.content]))
                        }
                        extendedKeyUsage=usageOIDs
                    }
                }
            }
            return extendedKeyUsage == [[0x2b,0x06,0x01,0x05,0x05,0x07,0x03,0x02]]
        } catch { return false }
    }
    private func trustedClientCertificate(_ cert: SecCertificate, ca: SecCertificate, certificateDER: Data) -> Bool {
        var trust: SecTrust?
        guard SecTrustCreateWithCertificates(cert,SecPolicyCreateBasicX509(),&trust) == errSecSuccess,
              let trust, SecTrustSetAnchorCertificates(trust,[ca] as CFArray) == errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust,true) == errSecSuccess,
              SecTrustSetNetworkFetchAllowed(trust,false) == errSecSuccess,
              SecTrustEvaluateWithError(trust,nil),clientAuthOnly(certificateDER) else { return false }
        return true
    }

    private func receive() {
        guard let task else { return }; task.resume()
    }
    private func finish(_ result: Result<[String: Any], Error>) {
        guard !finished else { return }; finished = true
        task = nil; session?.finishTasksAndInvalidate(); session = nil
        response.removeAll(keepingCapacity: false)
        switch result {
        case .success(let value):completion(.success(value))
        case .failure(let error):completion(.failure(SoulGolfEnrollmentNativeError.wrap(error,operation:currentOperation,httpStatus:responseHTTPStatus)))
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard session === self.session, challenge.protectionSpace.host == endpoint.host else {
            currentOperation="enrollment_tls_host_validation"
            responseFailure = Failure.trust(operation: currentOperation, domain: "SoulGolfDeviceEnrollment.Native", code: 2121)
            completionHandler(.cancelAuthenticationChallenge,nil); return
        }
        switch challenge.protectionSpace.authenticationMethod {
        case NSURLAuthenticationMethodServerTrust:
            currentOperation="enrollment_tls_server_trust"
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_challenge",code:"server_trust",route:"profile_renewal",operation:currentOperation)
            guard let trust = challenge.protectionSpace.serverTrust else {
                responseFailure = Failure.trust(operation: currentOperation, domain: "SoulGolfDeviceEnrollment.Native", code: 2122)
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_rejected",code:"server_trust_unavailable",route:"profile_renewal",operation:currentOperation,errorDomain:"SoulGolfDeviceEnrollment.Native",errorCode:2122)
                completionHandler(.cancelAuthenticationChallenge,nil); return
            }
            var trustError: CFError?
            guard SecTrustEvaluateWithError(trust,&trustError),let leaf = SecTrustGetCertificateAtIndex(trust,0) else {
                let error: NSError
                if let trustError { error = trustError as NSError }
                else { error = NSError(domain: "SoulGolfDeviceEnrollment.Native", code: 2122) }
                responseFailure = Failure.trust(operation: currentOperation, domain: error.domain, code: error.code)
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_rejected",code:"system_server_trust_rejected",route:"profile_renewal",operation:currentOperation,errorDomain:error.domain,errorCode:error.code)
                completionHandler(.cancelAuthenticationChallenge,nil); return
            }
            peerLeafSHA256 = sha(SecCertificateCopyData(leaf) as Data)
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_verified",code:"system_server_trust_accepted",route:"profile_renewal",operation:currentOperation)
            completionHandler(.useCredential,URLCredential(trust:trust))
        case NSURLAuthenticationMethodClientCertificate:
            // The Development issuer authenticates first-time enrollment with
            // the member JWT and signed CSR. Do not offer any Keychain identity.
            currentOperation="enrollment_optional_client_certificate_omitted"
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_challenge",code:"optional_client_certificate_omitted",route:"profile_renewal",operation:currentOperation)
            completionHandler(.useCredential,nil)
        default:
            currentOperation="enrollment_tls_challenge_rejected"
            responseFailure = Failure.trust(operation: currentOperation, domain: "SoulGolfDeviceEnrollment.Native", code: 2123)
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_rejected",code:"unsupported_authentication_challenge",route:"profile_renewal",operation:currentOperation,errorDomain:"SoulGolfDeviceEnrollment.Native",errorCode:2123)
            completionHandler(.cancelAuthenticationChallenge,nil)
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard session === self.session,let http=response as? HTTPURLResponse else { completionHandler(.cancel); return }
        status=http.statusCode; responseHTTPStatus=http.statusCode
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_response",code:phase == "challenge" ? "enrollment_challenge_http_response":"enrollment_commit_http_response",route:"profile_renewal",httpStatus:http.statusCode,operation:phase == "challenge" ? "enrollment_challenge_http":"enrollment_commit_http")
        let cache=(http.value(forHTTPHeaderField:"Cache-Control") ?? "").lowercased()
        guard http.statusCode == 200 else {
            currentOperation=phase == "challenge" ? "enrollment_challenge_http" : "enrollment_commit_http"
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_rejected",code:phase == "challenge" ? "enrollment_challenge_status_rejected":"enrollment_commit_status_rejected",route:"profile_renewal",httpStatus:http.statusCode,operation:currentOperation)
            completionHandler(.allow);return
        }
        guard cache.contains("private"),cache.contains("no-store"),cache.contains("max-age=0") else { currentOperation="enrollment_http_cache_policy";responseFailure = Failure.http(operation: currentOperation, status: http.statusCode,serverCode:nil); completionHandler(.cancel);return }
        acceptedResponse=true;completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard session === self.session,response.count + data.count <= 65536 else { dataTask.cancel();return }
        response.append(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard session === self.session,!finished else { return }
        do {
            if let responseFailure { throw responseFailure }
            if let error {
                let value = error as NSError
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_transport_failed",code:phase == "challenge" ? "enrollment_challenge_transport_failed":"enrollment_commit_transport_failed",route:"profile_renewal",httpStatus:responseHTTPStatus,operation:phase == "challenge" ? "enrollment_challenge_transport":"enrollment_commit_transport",errorDomain:value.domain,errorCode:value.code)
                throw Failure.transport(operation: phase == "challenge" ? "enrollment_challenge_transport" : "enrollment_commit_transport", domain: value.domain, code: value.code, httpStatus: responseHTTPStatus)
            }
            if status != 200 {
                let object=(try? JSONSerialization.jsonObject(with:response)) as? [String:Any]
                let rawCode=object?["code"] as? String
                let serverCode=rawCode.flatMap { Self.safeServerCodes.contains($0) ? $0 : nil }
                let operation=phase == "challenge" ? "enrollment_challenge_http" : "enrollment_commit_http"
                if phase == "commit",serverCode == "CHALLENGE_EXPIRED",!didRefreshExpiredChallenge {
                    didRefreshExpiredChallenge=true
                    try submitFreshChallengeAfterExpiredProof()
                    return
                }
                throw Failure.http(operation:operation,status:status,serverCode:serverCode)
            }
            guard acceptedResponse else { throw Failure.response }
            if phase == "challenge" {
                try challengeResponse(response)
            } else {
                let result = try successResponse(response)
                finish(.success(result))
            }
        } catch { finish(.failure(error)) }
    }

    /// If the issuer confirms the persisted challenge expired and has no
    /// recoverable committed artifacts, safely continue this same enrollment
    /// with a fresh challenge. Keep the existing key, CSR, installation and
    /// member binding; replace only the pending challenge journal. This is
    /// bounded to one fresh challenge per start() invocation.
    private func submitFreshChallengeAfterExpiredProof() throws {
        guard didRefreshExpiredChallenge,phase == "commit",
              UIApplication.shared.applicationState == .active else { throw Failure.interrupted }
        recoverCommittedAttempt=false
        signedChallenge=nil;deviceProof=nil;challengePayload=nil;challengeBytes=nil
        challengeExpiresAt=0
        idempotencyKey=base64URL(try random(24))
        let body:[String:Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.request.v1","action":"challenge",
            "installationScope":enrollmentScope,"publicKeyX963Base64":point.base64EncodedString(),
            "csrDERBase64":csr.base64EncodedString(),"csrSHA256":csrDigest,"idempotencyKey":idempotencyKey]
        let pending:[String:Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.pending.v1",
            "memberScope":member,"installationScope":enrollmentScope,"csrDERBase64":csr.base64EncodedString(),
            "csrSHA256":csrDigest,"publicKeyX963SHA256":pointDigest,"idempotencyKey":idempotencyKey,
            "commitAttempted":false]
        try persistPending(pending)
        try submit(body,phase:"challenge")
    }
}
