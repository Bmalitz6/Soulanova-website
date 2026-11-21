import Foundation

/// A short-lived, encrypted association established only after the phone has
/// verified the signed Watch permission. It lets the iPhone journal score-only
/// events from its paired Watch without putting course geometry in those events.
final class SoulGolfRoundBindingStore {
    struct Binding: Codable {
        let schemaVersion: Int
        let memberScope: String
        let publicId: String
        let roundId: String
        let sourceNormalizedSHA256: String
        let acceptEventsThrough: Int64
    }
    enum Failure: Error { case invalid, unavailable }
    private let vault: SoulGolfWatchVault
    init(directory: URL) throws {
        vault = try SoulGolfWatchVault(directory: directory, service: "com.soulanova.golf.round-binding.v1")
    }
    private func key(_ roundId: String) -> String { SoulGolfWatchVault.subject(["soulgolf-round-binding.v1", roundId]) }
    func register(memberScope: String, publicId: String, roundId: String, sourceHash: String, validThrough: Int64) throws {
        guard !memberScope.isEmpty, memberScope.utf8.count <= 200,
              ["2XS4FGGP", "2FYFPX7Z"].contains(publicId),
              roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              sourceHash.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              validThrough > 0 else { throw Failure.invalid }
        let binding = Binding(schemaVersion: 1, memberScope: memberScope, publicId: publicId,
                              roundId: roundId, sourceNormalizedSHA256: sourceHash,
                              acceptEventsThrough: validThrough)
        try vault.put(JSONEncoder().encode(binding), id: key(roundId))
    }
    func binding(roundId: String) throws -> Binding? {
        guard let bytes = try vault.get(key(roundId)) else { return nil }
        let value = try JSONDecoder().decode(Binding.self, from: bytes)
        guard value.schemaVersion == 1, value.roundId == roundId,
              !value.memberScope.isEmpty, ["2XS4FGGP", "2FYFPX7Z"].contains(value.publicId),
              value.sourceNormalizedSHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { throw Failure.invalid }
        return value
    }
    func remove(roundId: String) throws { try vault.remove(key(roundId)) }
}
