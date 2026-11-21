import Foundation
import Security
import CryptoKit
import WatchConnectivity

// Platform-authenticated counterpart identity only. No JavaScript pairing flags or new phone key.
final class SoulGolfPairedWatch {
    struct Pair { let watchInstallation: String; let verifiedAt: Int64; let receiverCommit: String; let challengeSHA256: String;let roundId:String?;let publicId:String?;let holeNumber:Int? }
    private static let lock = NSLock()
    private static var observed: Pair?
    static func receive(_ message: [String: Any], session: WCSession) -> Bool {
        #if os(iOS)
        guard session === WCSession.default, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable,
              message["type"] as? String == "soulgolf-watch-installation-v1", message["schema"] as? Int == 1,
              let challenge = message["challengeSHA256"] as? String, challenge.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              let receiver = message["receiverNativeIntegrationCommit"] as? String, receiver.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              let scope = message["watchInstallationScope"] as? String, scope.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil else { return false }
        lock.lock(); defer { lock.unlock() }; observed = Pair(watchInstallation: scope, verifiedAt: Int64(Date().timeIntervalSince1970 * 1000), receiverCommit: receiver, challengeSHA256: challenge,roundId:message["roundId"] as? String,publicId:message["publicId"] as? String,holeNumber:message["holeNumber"] as? Int); return true
        #else
        return false
        #endif
    }
    static func current() -> Pair? {
        #if os(iOS)
        lock.lock(); defer { lock.unlock() }; let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable, let value = observed,
              Int64(Date().timeIntervalSince1970 * 1000) >= value.verifiedAt else { return nil }; return value
        #else
        return nil
        #endif
    }
    static func clear() { lock.lock(); observed = nil; lock.unlock() }
}
