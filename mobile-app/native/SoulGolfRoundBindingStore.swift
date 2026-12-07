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
        // V2 direct-Watch bindings also retain the selected course/tee/hole so a
        // paired Watch can request Save & Next Hole without creating a new round.
        // These identifiers are account-bound score-navigation metadata only.
        let courseId: String?
        let teeId: String?
        let holeNumber: Int?
    }
    enum Failure: Error { case invalid, unavailable }
    private let vault: SoulGolfWatchVault
    init(directory: URL) throws {
        vault = try SoulGolfWatchVault(directory: directory, service: "com.soulanova.golf.round-binding.v1")
    }
    private func key(_ roundId: String) -> String { SoulGolfWatchVault.subject(["soulgolf-round-binding.v1", roundId]) }
    private func validPublicId(_ value: String) -> Bool {
        value.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil
    }
    func register(memberScope: String, publicId: String, roundId: String, sourceHash: String, validThrough: Int64,
                  courseId: String? = nil, teeId: String? = nil, holeNumber: Int? = nil) throws {
        guard !memberScope.isEmpty, memberScope.utf8.count <= 200,
              validPublicId(publicId),
              roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              sourceHash.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              (courseId == nil || (courseId!.utf8.count > 0 && courseId!.utf8.count <= 150)),
              (teeId == nil || (teeId!.utf8.count > 0 && teeId!.utf8.count <= 150)),
              (holeNumber == nil || (1...18).contains(holeNumber!)),
              (courseId == nil) == (teeId == nil), (teeId == nil) == (holeNumber == nil),
              validThrough > 0 else { throw Failure.invalid }
        let schemaVersion = (courseId != nil && teeId != nil && holeNumber != nil) ? 2 : 1
        let binding = Binding(schemaVersion: schemaVersion, memberScope: memberScope, publicId: publicId,
                              roundId: roundId, sourceNormalizedSHA256: sourceHash,
                              acceptEventsThrough: validThrough, courseId: courseId, teeId: teeId, holeNumber: holeNumber)
        try vault.put(JSONEncoder().encode(binding), id: key(roundId))
    }
    func binding(roundId: String) throws -> Binding? {
        guard let bytes = try vault.get(key(roundId)) else { return nil }
        let value = try JSONDecoder().decode(Binding.self, from: bytes)
        guard (value.schemaVersion == 1 || value.schemaVersion == 2), value.roundId == roundId,
              !value.memberScope.isEmpty, validPublicId(value.publicId),
              (value.schemaVersion == 1 || ((value.courseId?.isEmpty == false) && (value.teeId?.isEmpty == false) && (value.holeNumber.map { (1...18).contains($0) } ?? false))),
              value.sourceNormalizedSHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { throw Failure.invalid }
        return value
    }
    func remove(roundId: String) throws { try vault.remove(key(roundId)) }
}
