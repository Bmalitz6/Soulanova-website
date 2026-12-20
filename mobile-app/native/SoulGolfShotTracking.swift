import Foundation

// Shot observations are user data. They have a separate encrypted journal so
// a full or unavailable shot history can never prevent scorecard saves.
struct SoulGolfShotClub: Codable, Equatable, Sendable {
    let id: String
    let name: String

    var isValid: Bool {
        !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && id.utf8.count <= 400 &&
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && name.utf8.count <= 400
    }
}

struct SoulGolfShotRecord: Codable, Equatable, Identifiable, Sendable {
    let id: String
    let roundId: String
    let hole: Int
    let club: SoulGolfShotClub
    let device: String
    let recordedAt: Int64
    var distanceYards: Double?
    var distanceSource: String?
    var accuracyYards: Double?
    var measuredSpeedMph: Double?
    var estimatedSpeedMph: Double?
    var wristRate: Double?

    func isValid(now: Int64) -> Bool {
        guard UUID(uuidString: id) != nil, SoulGolfShotLog.validRoundId(roundId),
              (1...18).contains(hole), club.isValid, ["phone", "watch"].contains(device),
              recordedAt > 0, recordedAt <= now + 300_000,
              measuredSpeedMph.map({ $0.isFinite && (1...200).contains($0) }) ?? true,
              estimatedSpeedMph.map({ $0.isFinite && (1...200).contains($0) && wristRate != nil }) ?? true,
              wristRate.map({ $0.isFinite && (0.5...45).contains($0) && device == "watch" }) ?? true,
              distanceYards != nil || measuredSpeedMph != nil || wristRate != nil else { return false }
        if let distanceYards {
            guard distanceYards.isFinite, (0.1...800).contains(distanceYards),
                  let distanceSource, ["gps", "simulator-total", "simulator-carry"].contains(distanceSource)
            else { return false }
            if distanceSource == "gps" {
                guard let accuracyYards, accuracyYards.isFinite,
                      (0...45).contains(accuracyYards), distanceYards > accuracyYards else { return false }
            } else if accuracyYards != nil { return false }
        } else if distanceSource != nil || accuracyYards != nil { return false }
        return true
    }
}

struct SoulGolfShotStart: Codable, Equatable, Sendable {
    let id: String
    let roundId: String
    let hole: Int
    let club: SoulGolfShotClub
    let latitude: Double
    let longitude: Double
    let accuracy: Double
    let timestamp: Int64
    var wristRate: Double?
    var estimatedSpeedMph: Double?

    func isValid(now: Int64) -> Bool {
        UUID(uuidString: id) != nil && SoulGolfShotLog.validRoundId(roundId) &&
        (1...18).contains(hole) && club.isValid &&
        latitude.isFinite && (-90...90).contains(latitude) &&
        longitude.isFinite && (-180...180).contains(longitude) &&
        accuracy.isFinite && (0...20).contains(accuracy) &&
        timestamp > 0 && timestamp <= now + 2_000 &&
        (wristRate.map { $0.isFinite && (0.5...45).contains($0) } ?? true) &&
        (estimatedSpeedMph.map { $0.isFinite && (1...200).contains($0) && wristRate != nil } ?? true)
    }
}

struct SoulGolfShotLog: Codable, Equatable, Sendable {
    var schemaVersion = 1
    let memberScope: String
    var revision = 0
    var records: [SoulGolfShotRecord] = []
    var pending: [SoulGolfShotStart] = []

    static let capacity = 6_000
    static let perRoundCapacity = 240
    static func validRoundId(_ id: String) -> Bool {
        id.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil
    }

    func isValid(member: String, now: Int64) -> Bool {
        schemaVersion == 1 && memberScope == member && UUID(uuidString: member) != nil &&
        revision >= 0 && revision < Int.max &&
        records.count <= Self.capacity && pending.count <= 12 &&
        Set(records.map { $0.id.lowercased() }).count == records.count &&
        Set(pending.map(\.roundId)).count == pending.count &&
        Set(pending.map { $0.id.lowercased() }).isDisjoint(with: Set(records.map { $0.id.lowercased() })) &&
        records.allSatisfy { $0.isValid(now: now) } &&
        pending.allSatisfy { $0.isValid(now: now) } &&
        Dictionary(grouping: records, by: \.roundId).values.allSatisfy { $0.count <= Self.perRoundCapacity }
    }

    mutating func append(_ record: SoulGolfShotRecord) throws {
        if let previous = records.first(where: { $0.id.lowercased() == record.id.lowercased() }) {
            guard previous == record else { throw SoulGolfShotFailure.invalid }
            return
        }
        records.append(record)
    }

    // Calibration uses this member's Watch measurements for the same club.
    // An uncalibrated wrist rotation measurement has no clubhead-speed unit.
    func estimateSpeed(club: SoulGolfShotClub, wristRate: Double) -> Double? {
        let references = records.filter {
            $0.device == "watch" && $0.club.id == club.id &&
            $0.wristRate != nil && $0.measuredSpeedMph != nil
        }.suffix(15)
        guard references.count >= 5, wristRate.isFinite,
              let minimum = references.compactMap(\.wristRate).min(),
              let maximum = references.compactMap(\.wristRate).max(),
              (minimum * 0.9 ... maximum * 1.1).contains(wristRate) else { return nil }
        let ratios = references.compactMap { row -> Double? in
            guard let measured = row.measuredSpeedMph, let rate = row.wristRate, rate > 0 else { return nil }
            return measured / rate
        }.sorted()
        let median = ratios[ratios.count / 2]
        guard median.isFinite, median > 0,
              ratios.allSatisfy({ abs($0 - median) / median <= 0.25 }) else { return nil }
        let mph = (wristRate * median).rounded()
        return (1...200).contains(mph) ? mph : nil
    }
}

enum SoulGolfShotFailure: Error { case invalid, conflict, unavailable }

final class SoulGolfShotStore {
    private let vault: SoulGolfWatchVault
    private let key: String
    private let member: String

    init(member: String, installation: String? = nil) throws {
        guard UUID(uuidString: member) != nil else { throw SoulGolfShotFailure.invalid }
        self.member = member
        let scope = SoulGolfWatchVault.subject([installation ?? "phone", member, "shot-log-v1"])
        key = scope
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                              appropriateFor: nil, create: true)
            .appendingPathComponent("SoulGolfShotHistory", isDirectory: true)
        vault = try SoulGolfWatchVault(directory: root, service: "com.soulanova.golf.shots.\(scope.prefix(32))")
    }

    static var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    func read() throws -> SoulGolfShotLog {
        guard let data = try vault.get(key) else { return SoulGolfShotLog(memberScope: member) }
        let value = try JSONDecoder().decode(SoulGolfShotLog.self, from: data)
        guard value.isValid(member: member, now: Self.now) else { throw SoulGolfShotFailure.invalid }
        return value
    }

    func commit(_ proposed: SoulGolfShotLog, expectedRevision: Int) throws -> SoulGolfShotLog {
        let previous = try read()
        guard previous.revision == expectedRevision else { throw SoulGolfShotFailure.conflict }
        guard proposed.revision == previous.revision,
              proposed.isValid(member: member, now: Self.now),
              proposed.records.starts(with: previous.records) else { throw SoulGolfShotFailure.invalid }
        if proposed == previous { return previous }
        var next = proposed
        next.revision += 1
        try vault.put(JSONEncoder().encode(next), id: key)
        guard try read() == next else { throw SoulGolfShotFailure.unavailable }
        return next
    }
}
