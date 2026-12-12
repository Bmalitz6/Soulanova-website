import Foundation

/// User-owned round input only. Course geometry, scorecard facts, GPS samples and
/// provider observations are deliberately excluded from this synchronized record.
struct SoulGolfRoundEvent: Codable, Equatable, Identifiable {
    enum Kind: String, Codable { case score, endRound }
    let schemaVersion: Int
    let id: String
    let roundId: String
    let publicId: String
    let sequence: Int
    let kind: Kind
    let hole: Int?
    let strokes: Int?
    let putts: Int?
    let puttFeet: [Double]
    let teeClubId: String
    let fairway: String?
    let bunkerShots: Int
    let penalties: Int
    let occurredAt: Int64

    func validate() throws {
        guard schemaVersion == 1,
              UUID(uuidString: id) != nil,
              roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              publicId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              sequence > 0, Int64(sequence) <= 9_007_199_254_740_991,
              occurredAt > 0, occurredAt <= 9_007_199_254_740_991,
              teeClubId.utf8.count <= 100,
              puttFeet.count <= 10, puttFeet.allSatisfy({ $0.isFinite && (0...300).contains($0) }),
              bunkerShots >= 0, penalties >= 0 else { throw Failure.invalid }
        switch kind {
        case .score:
            guard let hole, (1...18).contains(hole), let strokes, (1...30).contains(strokes),
                  putts.map({ (0...strokes).contains($0) }) ?? true,
                  bunkerShots <= strokes, penalties <= strokes,
                  fairway.map({ ["hit", "left", "right", "na"].contains($0) }) ?? true else { throw Failure.invalid }
        case .endRound:
            guard hole == nil, strokes == nil, putts == nil, puttFeet.isEmpty,
                  teeClubId.isEmpty, fairway == nil, bunkerShots == 0, penalties == 0 else { throw Failure.invalid }
        }
    }

    enum Failure: Error { case invalid }
}

/// Deterministic, idempotent merge for WatchConnectivity delivery retries.
/// A duplicate ID with different content is rejected rather than overwritten.
enum SoulGolfRoundEventMerge {
    static func merge(_ existing: [SoulGolfRoundEvent], _ incoming: [SoulGolfRoundEvent]) throws -> [SoulGolfRoundEvent] {
        guard existing.count + incoming.count <= 4096 else { throw SoulGolfRoundEvent.Failure.invalid }
        var byId: [String: SoulGolfRoundEvent] = [:]
        for event in existing + incoming {
            try event.validate()
            if let prior = byId[event.id], prior != event { throw SoulGolfRoundEvent.Failure.invalid }
            byId[event.id] = event
        }
        let values = Array(byId.values)
        guard Set(values.map(\.roundId)).count <= 64 else { throw SoulGolfRoundEvent.Failure.invalid }
        for group in Dictionary(grouping: values, by: \.roundId).values {
            let sequences = group.map(\.sequence)
            guard Set(sequences).count == sequences.count else { throw SoulGolfRoundEvent.Failure.invalid }
            if let endedAt = group.filter({ $0.kind == .endRound }).map(\.sequence).min(),
               group.contains(where: { $0.kind == .score && $0.sequence > endedAt }) { throw SoulGolfRoundEvent.Failure.invalid }
        }
        return values.sorted { ($0.roundId, $0.sequence, $0.id) < ($1.roundId, $1.sequence, $1.id) }
    }
}
