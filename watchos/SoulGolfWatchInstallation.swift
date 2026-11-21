import Foundation
import Security
import CryptoKit
import WatchConnectivity

// Genuine recipient identity, generated on this Watch and never synchronized or supplied by the Mac.
enum SoulGolfWatchInstallation {
    private static let service = "com.soulanova.golf.watch-installation.v1"
    private static let lock = NSLock()
    struct Request:Codable { let sha:String;let issuedAt:Int64;let roundId:String;let publicId:String;let hole:Int;let watchInstallation:String;let receiverCommit:String;var consumed=false }
    private static var request:Request?
    private static var pending: (sha: String, issuedAt: Int64)?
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
              ["2XS4FGGP","2FYFPX7Z"].contains(request.publicId),(1...18).contains(request.hole),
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
        guard session===WCSession.default,session.activationState == .activated,session.isCompanionAppInstalled,session.isReachable,(1...18).contains(hole),["2XS4FGGP","2FYFPX7Z"].contains(publicId),roundId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let scope=scope(),let commit=Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeReceiverIntegrationCommit") as? String,commit.range(of:"^[a-f0-9]{40}$",options:.regularExpression) != nil else{return nil}
        var nonce=Data(count:32);guard nonce.withUnsafeMutableBytes({SecRandomCopyBytes(kSecRandomDefault,32,$0.baseAddress!)})==errSecSuccess else{return nil}
        let sha=SHA256.hash(data:nonce).map{String(format:"%02x",$0)}.joined(),now=Int64(Date().timeIntervalSince1970*1000)
        let value=Request(sha:sha,issuedAt:now,roundId:roundId,publicId:publicId,hole:hole,watchInstallation:scope,receiverCommit:commit)
        lock.lock();guard requestKeychain(value) else{lock.unlock();return nil};request=value;lock.unlock()
        return["type":"soulgolf-watch-installation-v1","schema":1,"watchInstallationScope":scope,"receiverNativeIntegrationCommit":commit,"challengeSHA256":sha,"roundId":roundId,"publicId":publicId,"holeNumber":hole]
    }
    static func announce(_ session: WCSession) {
        guard session === WCSession.default, session.activationState == .activated, session.isReachable,
              let value = scope(), let commit = Bundle.main.object(forInfoDictionaryKey: "SoulGolfNativeReceiverIntegrationCommit") as? String,
              commit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil else { return }
        var nonce = Data(count: 32)
        guard nonce.withUnsafeMutableBytes({ SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }) == errSecSuccess else { return }
        let hash = SHA256.hash(data: nonce).map { String(format: "%02x", $0) }.joined()
        lock.lock(); pending = (hash, Int64(Date().timeIntervalSince1970 * 1000)); lock.unlock()
        session.sendMessage(["challengeSHA256": hash, "type": "soulgolf-watch-installation-v1", "schema": 1, "watchInstallationScope": value, "receiverNativeIntegrationCommit": commit], replyHandler: { _ in }, errorHandler: { _ in })
    }
}
