import Foundation
import Security
import CryptoKit
import WatchConnectivity

/// A server-verifiable app-level pairing observation. Apple exposes paired,
/// installed and reachable state to the iPhone, but no server-verifiable Watch
/// hardware identifier. Trust therefore comes from the Watch proof of key
/// possession plus this live WCSession observation, later attested by the
/// already-enrolled iPhone Secure Enclave identity.
final class SoulGolfPairedWatch {
    struct Pair {
        let watchInstallation: String
        let verifiedAt: Int64
        let receiverCommit: String
        let challengeSHA256: String // short-lived Watch nonce; retained for existing challenge consumers
        let pairingBindingSHA256: String // stable hash of Watch scope/key/receiver build
        let watchPublicKeyX963Base64: String
        let watchPublicKeyX963SHA256: String
        let watchProofSHA256: String
        let watchProofPayloadBase64: String
        let watchProofSignatureBase64: String
        let roundId: String?
        let publicId: String?
        let holeNumber: Int?
    }
    enum ReadinessState {
        case ready(Pair)
        case failed(SoulGolfV3PairingReadiness.Failure)
    }
    private static let lock = NSLock()
    private static var observed: Pair?
    private static var consumedProofs = Set<String>()

    /// Safe readiness metadata for owner diagnostics; never returns keys or proof bytes.
    static func observationStatus(now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> String {
        lock.lock(); defer { lock.unlock() }
        guard let value = observed else { return "proof-not-received-or-accepted" }
        if now < value.verifiedAt { return "device-clock-before-proof" }
        if now - value.verifiedAt > 120_000 { return "signed-proof-stale" }
        return "signed-proof-fresh"
    }

    private static func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    private static func exact(_ object: [String: Any], _ keys: [String]) -> Bool { Set(object.keys) == Set(keys) }

    static func receive(_ message: [String: Any], session: WCSession, now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> Bool {
        #if os(iOS)
        guard session === WCSession.default, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable,
              message["type"] as? String == "soulgolf-watch-installation-v2", message["schema"] as? Int == 2,
              let scope = message["watchInstallationScope"] as? String, scope.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil,
              let receiver = message["receiverNativeIntegrationCommit"] as? String, receiver.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              let proof = message["watchProof"] as? [String: Any], exact(proof, ["algorithm", "payloadBase64", "signatureBase64"]),
              proof["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = proof["payloadBase64"] as? String, payloadText.utf8.count <= 8192,
              let payload = Data(base64Encoded: payloadText), !payload.isEmpty, payload.base64EncodedString() == payloadText,
              let signatureText = proof["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), !signature.isEmpty, signature.base64EncodedString() == signatureText,
              let value = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
              exact(value, ["schemaVersion", "watchInstallationScope", "receiverNativeIntegrationCommit", "nonceBase64", "issuedAt", "expiresAt", "publicKeyX963Base64", "publicKeyX963SHA256"]),
              value["schemaVersion"] as? String == "soulgolf.watch-installation-proof.v2",
              value["watchInstallationScope"] as? String == scope,
              value["receiverNativeIntegrationCommit"] as? String == receiver,
              let nonceText = value["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText), nonce.count == 32, nonce.base64EncodedString() == nonceText,
              let challengeHash = message["challengeSHA256"] as? String, challengeHash == hash(nonce),
              let issuedAt = value["issuedAt"] as? Int64, let expiresAt = value["expiresAt"] as? Int64,
              issuedAt <= now, now < expiresAt, expiresAt - issuedAt == 120_000,
              let publicText = value["publicKeyX963Base64"] as? String, let point = Data(base64Encoded: publicText), point.count == 65, point.first == 0x04, point.base64EncodedString() == publicText,
              let pointHash = value["publicKeyX963SHA256"] as? String, pointHash == hash(point) else { return false }
        let bindingData = Data("soulgolf.watch-pair-binding.v1\n\(scope)\n\(receiver)\n\(pointHash)".utf8)
        let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeyClass as String: kSecAttrKeyClassPublic, kSecAttrKeySizeInBits as String: 256]
        guard let publicKey = SecKeyCreateWithData(point as CFData, attributes as CFDictionary, nil),
              SecKeyVerifySignature(publicKey, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil) else { return false }
        // The message carries hashes only as hints; recompute the stable binding locally.
        let binding = hash(bindingData)
        let proofDigest = hash(payload + signature)
        lock.lock(); defer { lock.unlock() }
        guard !consumedProofs.contains(proofDigest) else { return false }
        consumedProofs.insert(proofDigest)
        if consumedProofs.count > 512 { consumedProofs.removeAll(keepingCapacity: true); consumedProofs.insert(proofDigest) }
        observed = Pair(watchInstallation: scope, verifiedAt: now, receiverCommit: receiver, challengeSHA256: challengeHash, pairingBindingSHA256: binding,
                        watchPublicKeyX963Base64: publicText, watchPublicKeyX963SHA256: pointHash, watchProofSHA256: proofDigest,
                        watchProofPayloadBase64: payloadText, watchProofSignatureBase64: signatureText,
                        roundId: message["roundId"] as? String, publicId: message["publicId"] as? String, holeNumber: message["holeNumber"] as? Int)
        return true
        #else
        return false
        #endif
    }

    /// Evaluates the live WCSession state and signed installation proof under
    /// one lock so a transient callback cannot turn a precise failure into a
    /// generic binding mismatch between two separate reads.
    static func readinessState(now: Int64 = Int64(Date().timeIntervalSince1970 * 1000), requireReachable: Bool = true) -> ReadinessState {
        #if os(iOS)
        lock.lock(); defer { lock.unlock() }
        let session = WCSession.default
        if let failure = SoulGolfV3PairingReadiness.failure(sessionSupported: WCSession.isSupported(), activated: session.activationState == .activated,
              paired: session.isPaired, appInstalled: session.isWatchAppInstalled, reachable: requireReachable ? session.isReachable : true,
              verifiedAt: observed?.verifiedAt, watchScope: observed?.watchInstallation,
              pairingBinding: observed?.pairingBindingSHA256, now: now) {
            return .failed(failure)
        }
        guard let value = observed else { return .failed(.proofNotReceived) }
        return .ready(value)
        #else
        return .failed(.sessionUnsupported)
        #endif
    }
    static func current(now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> Pair? {
        if case let .ready(pair) = readinessState(now: now) { return pair }
        return nil
    }
    /// Returns a sanitized reason for a missing live pairing observation. It
    /// deliberately distinguishes a temporary WCSession/proof state from an
    /// invalid scope or binding digest; callers must never relax the latter.
    static func currentReadinessFailure(now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> SoulGolfV3PairingReadiness.Failure? {
        if case let .failed(failure) = readinessState(now: now) { return failure }
        return nil
    }
    static func clear() { lock.lock(); observed = nil; lock.unlock() }
}
