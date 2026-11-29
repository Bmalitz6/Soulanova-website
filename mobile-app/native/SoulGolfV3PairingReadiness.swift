import Foundation

/// Data-free pairing gate shared by the V3 snapshot path and focused tests.
/// Temporary transport/proof states are distinguishable from an invalid stable
/// binding; every non-ready result remains fail-closed.
enum SoulGolfV3PairingReadiness {
    enum Failure: String {
        case sessionUnsupported = "session-unsupported"
        case sessionNotActivated = "session-not-activated"
        case watchNotPaired = "watch-not-paired"
        case watchAppNotInstalled = "watch-app-not-installed"
        case watchUnreachable = "watch-unreachable"
        case proofNotReceived = "proof-not-received"
        case deviceClockBeforeProof = "device-clock-before-proof"
        case proofStale = "proof-stale"
        case invalidWatchScope = "invalid-watch-scope"
        case invalidPairingBinding = "invalid-pairing-binding"

        var transient: Bool {
            switch self {
            case .sessionNotActivated, .watchUnreachable, .proofNotReceived, .proofStale: return true
            default: return false
            }
        }
    }

    static func failure(sessionSupported: Bool, activated: Bool, paired: Bool, appInstalled: Bool,
                        reachable: Bool, verifiedAt: Int64?, watchScope: String?, pairingBinding: String?,
                        now: Int64) -> Failure? {
        guard sessionSupported else { return .sessionUnsupported }
        guard activated else { return .sessionNotActivated }
        guard paired else { return .watchNotPaired }
        guard appInstalled else { return .watchAppNotInstalled }
        guard reachable else { return .watchUnreachable }
        guard let verifiedAt else { return .proofNotReceived }
        guard now >= verifiedAt else { return .deviceClockBeforeProof }
        guard now - verifiedAt <= 120_000 else { return .proofStale }
        guard watchScope?.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil else { return .invalidWatchScope }
        guard pairingBinding?.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return .invalidPairingBinding }
        return nil
    }
}
