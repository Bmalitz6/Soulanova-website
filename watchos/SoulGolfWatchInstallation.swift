import Foundation
import Security
import CryptoKit
import WatchConnectivity

// Genuine recipient identity, generated on this Watch and never synchronized or supplied by the Mac.
enum SoulGolfWatchInstallation {
    private static let service = "com.soulanova.golf.watch-installation.v1"
    private static let signingTag = Data("com.soulanova.golf.watch-pairing-signing-key.v2".utf8)
    private static let lock = NSLock()
    struct Request:Codable { let sha:String;let issuedAt:Int64;let roundId:String;let publicId:String;let hole:Int;let watchInstallation:String;let receiverCommit:String;var consumed=false }
    private static var request:Request?
    private static var pending: (sha: String, issuedAt: Int64)?
    private static func signingKey() -> SecKey? {
        let query: [String: Any] = [kSecClass as String: kSecClassKey, kSecAttrApplicationTag as String: signingTag,
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeyClass as String: kSecAttrKeyClassPrivate,
            kSecReturnRef as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecSuccess, let item, CFGetTypeID(item) == SecKeyGetTypeID() { return unsafeBitCast(item, to: SecKey.self) }
        guard status == errSecItemNotFound else { return nil }
        let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeySizeInBits as String: 256, kSecAttrIsPermanent as String: true,
            kSecAttrApplicationTag as String: signingTag,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var error: Unmanaged<CFError>?
        guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else { return nil }
        return key
    }
    /// Read-only stable recipient binding. Unlike signingKey(), this never creates
    /// an identity: scorecard reception fails closed if the paired key is missing.
    static func pairingBindingSHA256() -> String? {
        guard let scope = existingScope() else { return nil }
        return pairingBindingSHA256(watchInstallationScope: scope)
    }
    /// Read-only lookup used by signed licensed receivers. It must never create a
    /// replacement identity as a side effect of receiving a message.
    static func existingScope() -> String? {
        lock.lock(); defer { lock.unlock() }
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "installation", kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data, let value = String(data: data, encoding: .utf8),
              value.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil else { return nil }
        return value
    }
    static func pairingBindingSHA256(watchInstallationScope scope: String) -> String? {
        let query: [String: Any] = [kSecClass as String: kSecClassKey, kSecAttrApplicationTag as String: signingTag,
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeyClass as String: kSecAttrKeyClassPrivate,
            kSecReturnRef as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let item, CFGetTypeID(item) == SecKeyGetTypeID() else { return nil }
        let privateKey = unsafeBitCast(item, to: SecKey.self)
        guard let publicKey = SecKeyCopyPublicKey(privateKey),
              let point = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?,
              let commit = Bundle.main.object(forInfoDictionaryKey: "SoulGolfNativeReceiverIntegrationCommit") as? String else { return nil }
        return GolfScorecardV2Snapshot.pairingBindingSHA256(watchInstallationScope: scope,
            receiverNativeIntegrationCommit: commit, publicKeyX963: point)
    }
    private static func installationProof(scope: String, commit: String, nonce: Data, now: Int64) -> (String, [String: String])? {
        guard let privateKey = signingKey(), let publicKey = SecKeyCopyPublicKey(privateKey),
              nonce.count == 32,
              let point = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?, point.count == 65, point.first == 0x04 else { return nil }
        let pointHash = SHA256.hash(data: point).map { String(format: "%02x", $0) }.joined()
        let payload: [String: Any] = ["schemaVersion": "soulgolf.watch-installation-proof.v2", "watchInstallationScope": scope,
            "receiverNativeIntegrationCommit": commit, "nonceBase64": nonce.base64EncodedString(), "issuedAt": now,
            "expiresAt": now + 120_000, "publicKeyX963Base64": point.base64EncodedString(), "publicKeyX963SHA256": pointHash]
        guard let bytes = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]), bytes.count <= 8192,
              let signature = SecKeyCreateSignature(privateKey, .ecdsaSignatureMessageX962SHA256, bytes as CFData, nil) as Data? else { return nil }
        let proof = ["algorithm": "ECDSA-SHA256", "payloadBase64": bytes.base64EncodedString(), "signatureBase64": signature.base64EncodedString()]
        return (SHA256.hash(data: nonce).map { String(format: "%02x", $0) }.joined(), proof)
    }
    static func pendingChallenge() -> (sha: String, issuedAt: Int64)? { lock.lock(); defer { lock.unlock() }; return pending }
    static func scope() -> String? {
        lock.lock(); defer { lock.unlock() }
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "installation", kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var read = query; read[kSecReturnData as String] = true; read[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let result = SecItemCopyMatching(read as CFDictionary, &item)
        if result == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8), value.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil { return value }
        guard result == errSecItemNotFound else { return nil }
        let value = "watch-" + UUID().uuidString.lowercased(); var add = query; add[kSecValueData as String] = Data(value.utf8)
        guard SecItemAdd(add as CFDictionary, nil) == errSecSuccess else { return nil }; return value
    }
    private static func requestKeychain(_ value:Request?) -> Bool {
        let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"pending-watch-request",kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status=SecItemDelete(q as CFDictionary)
        guard status==errSecSuccess || status==errSecItemNotFound else{return false}
        guard let value,let data=try? JSONEncoder().encode(value),data.count<=2048 else{return value == nil}
        var add=q;add[kSecValueData as String]=data
        return SecItemAdd(add as CFDictionary,nil)==errSecSuccess
    }
    private static func readRequestKeychain()->Request? {
        let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"pending-watch-request",kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var value:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&value)==errSecSuccess,let data=value as? Data,data.count<=2048,let request=try? JSONDecoder().decode(Request.self,from:data),
              request.sha.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
              request.roundId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              request.publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,(1...18).contains(request.hole),
              request.watchInstallation.range(of:"^watch-[a-f0-9-]{36}$",options:.regularExpression) != nil,
              request.receiverCommit.range(of:"^[a-f0-9]{40}$",options:.regularExpression) != nil,
              Int64(Date().timeIntervalSince1970*1000)>=request.issuedAt,
              Int64(Date().timeIntervalSince1970*1000)-request.issuedAt<=120_000 else{return nil}
        return request
    }
    static func pendingRequest()->Request?{lock.lock();defer{lock.unlock()};if let request,Int64(Date().timeIntervalSince1970*1000)-request.issuedAt<=120_000{return request};return readRequestKeychain()}
    static func consume(_ sha:String)->Bool{lock.lock();defer{lock.unlock()};guard var candidate=request ?? readRequestKeychain(),candidate.sha==sha,!candidate.consumed else{return false};candidate.consumed=true;guard requestKeychain(candidate) else{return false};request=candidate;return true}
    static func clearRequest(){lock.lock();_ = requestKeychain(nil);request=nil;pending=nil;lock.unlock()}
    static func prepare(roundId:String,publicId:String,hole:Int,session:WCSession)->[String:Any]?{
        guard session===WCSession.default,session.activationState == .activated,session.isCompanionAppInstalled,session.isReachable,(1...18).contains(hole),publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,roundId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let scope=scope(),let commit=Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeReceiverIntegrationCommit") as? String,commit.range(of:"^[a-f0-9]{40}$",options:.regularExpression) != nil else{return nil}
        var nonce=Data(count:32);guard nonce.withUnsafeMutableBytes({SecRandomCopyBytes(kSecRandomDefault,32,$0.baseAddress!)})==errSecSuccess else{return nil}
        let sha=SHA256.hash(data:nonce).map{String(format:"%02x",$0)}.joined(),now=Int64(Date().timeIntervalSince1970*1000)
        let value=Request(sha:sha,issuedAt:now,roundId:roundId,publicId:publicId,hole:hole,watchInstallation:scope,receiverCommit:commit)
        lock.lock();guard requestKeychain(value) else{lock.unlock();return nil};request=value;lock.unlock()
        guard let signed = installationProof(scope: scope, commit: commit, nonce: nonce, now: now) else { return nil }
        return ["type":"soulgolf-watch-installation-v2", "schema":2, "watchInstallationScope":scope,
            "receiverNativeIntegrationCommit":commit, "challengeSHA256":sha, "roundId":roundId,
            "publicId":publicId, "holeNumber":hole, "watchProof":signed.1]
    }
    static func announce(_ session: WCSession) {
        guard session === WCSession.default, session.activationState == .activated, session.isReachable,
              let value = scope(), let commit = Bundle.main.object(forInfoDictionaryKey: "SoulGolfNativeReceiverIntegrationCommit") as? String,
              commit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil else { return }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        var nonce = Data(count: 32)
        guard nonce.withUnsafeMutableBytes({ SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }) == errSecSuccess,
              let signed = installationProof(scope: value, commit: commit, nonce: nonce, now: now) else { return }
        lock.lock(); pending = (signed.0, now); lock.unlock()
        session.sendMessage(["type":"soulgolf-watch-installation-v2", "schema":2,
            "watchInstallationScope":value, "receiverNativeIntegrationCommit":commit,
            "challengeSHA256":signed.0, "watchProof":signed.1], replyHandler: { _ in }, errorHandler: { error in
                Task { @MainActor in
                    SoulWalkWatchConnectivity.shared.recordNativeError(error, context: "Watch installation proof sendMessage")
                }
            })
    }
}
