import Foundation

/// Encrypted local journal for member-owned score events. Keep this vault separate
/// from the licensed course-source vault and never put course facts in the journal.
final class SoulGolfRoundJournal {
    private let vault: SoulGolfWatchVault
    // A process-wide lock is required because phone bridge callbacks and
    // WatchConnectivity delivery can construct separate journal instances.
    private static let lock = NSRecursiveLock()
    init(directory: URL, keychainService: String, readOnly: Bool = false) throws {
        vault = try SoulGolfWatchVault(directory: directory, service: keychainService, prepareStorage: !readOnly)
    }
    private func key(_ roundId: String) -> String {
        SoulGolfWatchVault.subject(["soulgolf-round-events.v1", roundId])
    }
    func read(roundId: String) throws -> [SoulGolfRoundEvent] {
        Self.lock.lock(); defer { Self.lock.unlock() }
        let data = try vault.get(key(roundId))
        guard let data else { return [] }
        let events = try JSONDecoder().decode([SoulGolfRoundEvent].self, from: data)
        guard events.allSatisfy({ $0.roundId == roundId }) else { throw SoulGolfRoundEvent.Failure.invalid }
        return try SoulGolfRoundEventMerge.merge([], events)
    }
    @discardableResult
    func append(_ event: SoulGolfRoundEvent) throws -> [SoulGolfRoundEvent] {
        Self.lock.lock(); defer { Self.lock.unlock() }
        try event.validate()
        let prior = try read(roundId: event.roundId)
        let merged = try SoulGolfRoundEventMerge.merge(prior, [event])
        let bytes = try JSONEncoder().encode(merged)
        guard bytes.count <= 1_900_000 else { throw SoulGolfRoundEvent.Failure.invalid }
        try vault.put(bytes, id: key(event.roundId))
        return merged
    }
    @discardableResult
    func merge(_ events: [SoulGolfRoundEvent], roundId: String) throws -> [SoulGolfRoundEvent] {
        Self.lock.lock(); defer { Self.lock.unlock() }
        guard events.allSatisfy({ $0.roundId == roundId }) else { throw SoulGolfRoundEvent.Failure.invalid }
        let merged = try SoulGolfRoundEventMerge.merge(read(roundId: roundId), events)
        let bytes = try JSONEncoder().encode(merged)
        guard bytes.count <= 1_900_000 else { throw SoulGolfRoundEvent.Failure.invalid }
        try vault.put(bytes, id: key(roundId))
        return merged
    }
    func remove(roundId: String) throws {
        Self.lock.lock(); defer { Self.lock.unlock() }
        try vault.remove(key(roundId))
    }
}
