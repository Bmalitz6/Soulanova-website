import Foundation

/// Recover active spans from HealthKit events; pause time never becomes steps.
struct WorkoutTimeline {
    enum Kind { case pause, resume }
    struct Event { let date: Date; let kind: Kind }
    static func intervals(start: Date, end: Date, events: [Event]) -> [DateInterval] {
        guard end > start else { return [] }
        var active: Date? = start
        var result: [DateInterval] = []
        for event in events.sorted(by: { $0.date < $1.date }) where event.date >= start && event.date <= end {
            switch event.kind {
            case .pause:
                if let from = active, event.date > from { result.append(DateInterval(start: from, end: event.date)) }
                active = nil
            case .resume:
                if active == nil { active = event.date }
            }
        }
        if let from = active, end > from { result.append(DateInterval(start: from, end: end)) }
        return result
    }
}

/// Guards the real builder finalization path against repeated stop callbacks.
struct WorkoutFinishGate {
    private(set) var started = false
    mutating func begin() -> Bool {
        guard !started else { return false }
        started = true
        return true
    }
}

/// Golf never pre-empts an active, paused, recovering or cleanup walking session.
struct GolfWatchLanding {
    static func showGolf(restored: Bool, requested: Bool, walkingState: String, cleaningUp: Bool) -> Bool {
        restored && requested && !cleaningUp && ["Ready", "Completed"].contains(walkingState)
    }
}

/// Ephemeral read-only Golf payloads. Only fixture data or OSM virtual-start estimates.
struct GolfWatchPayload {
    let revision: Int
    let clear: Bool
    let source: String
    let hole: Int?
    let distance: Double?
    let observedAt: Date?
    let expiresAt: Date?

    static func decode(_ message: [String: Any], now: Date, after revision: Int) -> GolfWatchPayload? {
        guard message["schema"] as? Int == 1, let next = message["revision"] as? Int, next > revision,
              let type = message["type"] as? String, ["golf-demo-v1", "golf-osm-preview-v1"].contains(type) else { return nil }
        if message["clear"] as? Bool == true {
            return GolfWatchPayload(revision: next, clear: true, source: "", hole: nil, distance: nil, observedAt: nil, expiresAt: nil)
        }
        let synthetic = type == "golf-demo-v1" && message["simulated"] as? Bool == true
        let osm = type == "golf-osm-preview-v1" && message["sourceClass"] as? String == "OSM_PREVIEW" && message["measurementOrigin"] as? String == "VIRTUAL_START" && message["simulated"] as? Bool == false
        guard synthetic || osm, let hole = message["hole"] as? Int, (1...18).contains(hole),
              let timestamp = message["sentAt"] as? Double, timestamp.isFinite,
              let expires = message["expiresAt"] as? Double, expires.isFinite else { return nil }
        let distance = message["distanceYards"] as? Double
        guard message["distanceYards"] is NSNull || distance.map({ $0.isFinite && (0...2500).contains($0) }) == true else { return nil }
        let observed = Date(timeIntervalSince1970: timestamp / 1000)
        let deadline = Date(timeIntervalSince1970: min(expires, timestamp + 30000) / 1000)
        guard deadline > now, (0...30).contains(now.timeIntervalSince(observed)) else { return nil }
        return GolfWatchPayload(revision: next, clear: false, source: osm ? "OSM_PREVIEW" : "SYNTHETIC", hole: hole, distance: distance, observedAt: observed, expiresAt: deadline)
    }
}

/// Separate public fictional round selection. RAM-only; never licensed STRACKA records.
struct GolfRoundMetadata: Codable {
    let roundID: String
    let courseName: String
    let hole: Int
    let par: Int?
    let referenceYardage: Double?
    var sourceClass: String? = nil
    var retainUntil: Date? = nil
    var attribution: String? = nil
    var referenceUnit: String? = nil
    static func restored(_ data: Data) -> GolfRoundMetadata? {
        guard data.count <= 1024, let r = try? JSONDecoder().decode(Self.self, from: data),
              (r.sourceClass == nil || r.sourceClass == "SYNTHETIC"), r.roundID.hasPrefix("DEMO-round-"), r.roundID.count <= 100,
              r.courseName.hasPrefix("DEMO"), r.courseName.count <= 80, (1...18).contains(r.hole),
              r.par == nil || (3...6).contains(r.par!),
              r.referenceYardage == nil || r.referenceYardage!.isFinite && (0...1000).contains(r.referenceYardage!) else { return nil }
        return r
    }
}
struct GolfRoundMessage {
    let revision: Int
    let ended: Bool
    let round: GolfRoundMetadata?
    static func decode(_ message: [String: Any], now: Date, after revision: Int) -> GolfRoundMessage? {
        if message["type"] as? String == "golf-permitted-round-v1" {
            guard message["schema"] as? Int == 1, let next = message["revision"] as? Int, next > revision,
                  message["action"] as? String == "upsert", let source = message["sourceClass"] as? String, ["SCHEMA_FIXTURE","STRACKA_INTERNAL"].contains(source),
                  let id = message["roundId"] as? String, id.hasPrefix("DEV-round-"), id.count <= 100,
                  let name = message["courseName"] as? String, !name.isEmpty, name.count <= 80,
                  let hole = message["hole"] as? Int, (1...18).contains(hole), let sent = message["sentAt"] as? Double, sent.isFinite,
                  (0...30).contains(now.timeIntervalSince1970 - sent / 1000),
                  let until = message["retainUntil"] as? Double, until.isFinite, until > now.timeIntervalSince1970 * 1000, until <= sent + 600000,
                  let unit = message["referenceUnit"] as? String, ["source","yd"].contains(unit),
                  let attribution = message["attribution"] as? String, !attribution.isEmpty, attribution.count <= 500 else { return nil }
            let par = message["par"] as? Int, yardage = message["referenceYardage"] as? Double
            guard message["par"] is NSNull || par.map({ (3...6).contains($0) }) == true,
                  message["referenceYardage"] is NSNull || yardage.map({ $0.isFinite && (0...2000).contains($0) }) == true else { return nil }
            return GolfRoundMessage(revision: next, ended: false, round: GolfRoundMetadata(roundID:id,courseName:name,hole:hole,par:par,referenceYardage:yardage,sourceClass:source,retainUntil:Date(timeIntervalSince1970:until/1000),attribution:attribution,referenceUnit:unit))
        }
        guard message["type"] as? String == "golf-round-v1", message["schema"] as? Int == 1,
              message["simulated"] as? Bool == true, let next = message["revision"] as? Int, next > revision else { return nil }
        if message["action"] as? String == "end" { return GolfRoundMessage(revision: next, ended: true, round: nil) }
        guard message["action"] as? String == "upsert", let id = message["roundId"] as? String,
              id.hasPrefix("DEMO-round-"), id.count <= 100,
              let name = message["courseName"] as? String, name.hasPrefix("DEMO"), name.count <= 80,
              let hole = message["hole"] as? Int, (1...18).contains(hole),
              let sent = message["sentAt"] as? Double, sent.isFinite,
              (0...30).contains(now.timeIntervalSince1970 - sent / 1000) else { return nil }
        let par = message["par"] as? Int, yardage = message["referenceYardage"] as? Double
        guard message["par"] is NSNull || par.map({ (3...6).contains($0) }) == true,
              message["referenceYardage"] is NSNull || yardage.map({ $0.isFinite && (0...1000).contains($0) }) == true else { return nil }
        return GolfRoundMessage(revision: next, ended: false, round: GolfRoundMetadata(roundID: id, courseName: name, hole: hole, par: par, referenceYardage: yardage))
    }
}

/// Display-only projection; does not refresh timestamps, acquire GPS or change payload contracts.
struct GolfWatchPresentation {
    let hole: Int?
    let distance: Double?
    let round: GolfRoundMetadata?
    let roundActive: Bool
    let source: String
    let reachable: Bool
    let fresh: Bool
    let hasObservation: Bool
    let age: TimeInterval?
    let observedAt: Date?
    let expiresAt: Date?

    init(hole: Int?, distance: Double?, source: String, reachable: Bool, observedAt: Date?, expiresAt: Date?, now: Date, round: GolfRoundMetadata? = nil, roundActive: Bool = false) {
        self.roundActive = roundActive || round != nil
        let round = round.flatMap { r in r.retainUntil.map { now < $0 } == false ? nil : r }
        self.round = round
        self.observedAt = observedAt
        self.expiresAt = expiresAt
        self.reachable = reachable
        self.hasObservation = observedAt != nil
        self.age = observedAt.map { now.timeIntervalSince($0) }
        let validSource = ["OSM_PREVIEW", "SYNTHETIC"].contains(source)
        let current = (round == nil || round?.hole == hole && source == (round?.sourceClass ?? "SYNTHETIC")) && reachable && validSource && self.age.map { (0...30).contains($0) } == true && expiresAt.map { now < $0 } == true && hole.map { (1...18).contains($0) } == true
        self.fresh = current
        self.source = round != nil ? round!.sourceClass ?? "SYNTHETIC" : validSource ? source : ""
        self.hole = current ? hole : round?.hole
        self.distance = current ? distance.flatMap { $0.isFinite && (0...2500).contains($0) ? $0 : nil } : nil
    }
    var sourceLabel: String { source == "OSM_PREVIEW" ? "MAP PREVIEW" : source == "STRACKA_INTERNAL" ? "STRACKA · DEVELOPMENT" : source == "SCHEMA_FIXTURE" ? "SCHEMA TEST · GENERATED" : "SIMULATED" }
    var distanceContext: String { if !fresh, round != nil { return source == "STRACKA_INTERNAL" ? "Published scorecard · not GPS" : "Static test scorecard · not GPS" }; return source == "OSM_PREVIEW" ? "Target · virtual start" : "Simulated target" }
    var statusLabel: String { !reachable ? "iPhone disconnected" : hasObservation && !fresh ? "Refresh on iPhone" : "Connected to iPhone" }
}


/// Local SwiftUI preview data ONLY. No corresponding WatchConnectivity decoder or sender exists.
/// Real-course identity, permissions and transport remain separate gates; runtime passes nil.
struct GolfMiniature {
    struct Point: Equatable { let x: Double; let y: Double }
    struct Feature { let kind: String; let rings: [[Point]] }
    let fixtureID: String
    let hole: Int
    let width: Double
    let height: Double
    let features: [Feature]
    let observedAt: Date
    let expiresAt: Date

    func usable(for display: GolfWatchPresentation) -> Bool {
        guard fixtureID.hasPrefix("DEMO:"), display.fresh, display.reachable,
              display.source == "SYNTHETIC", display.hole == hole, (1...18).contains(hole),
              display.observedAt == observedAt, let parentExpiry = display.expiresAt,
              expiresAt > observedAt, expiresAt <= parentExpiry,
              let age = display.age, (0...30).contains(age), observedAt.addingTimeInterval(age) < expiresAt,
              width.isFinite, height.isFinite, width > 0, height > 0, width <= 1000000, height <= 1000000,
              !features.isEmpty, features.count <= 64 else { return false }
        for feature in features {
            guard ["fairway", "green", "bunker", "water", "tee"].contains(feature.kind), !feature.rings.isEmpty, feature.rings.count <= 16 else { return false }
            for ring in feature.rings {
                guard (4...512).contains(ring.count), ring.first == ring.last,
                      Set(ring.map { "\($0.x),\($0.y)" }).count >= 3,
                      ring.allSatisfy({ $0.x.isFinite && $0.y.isFinite && (0...width).contains($0.x) && (0...height).contains($0.y) }) else { return false }
            }
        }
        return true
    }
}
