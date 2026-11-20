import Foundation
import Security
import CryptoKit
import WatchConnectivity

// Genuine recipient identity, generated on this Watch and never synchronized or supplied by the Mac.
enum SoulGolfWatchInstallation {
    private static let service = "com.soulanova.golf.watch-installation.v1"
    private static let lock = NSLock()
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
