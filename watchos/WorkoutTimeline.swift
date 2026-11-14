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

/// Display-only projection; does not refresh timestamps, acquire GPS or change payload contracts.
struct GolfWatchPresentation {
    let hole: Int?
    let distance: Double?
    let source: String
    let reachable: Bool
    let fresh: Bool
    let hasObservation: Bool
    let age: TimeInterval?

    init(hole: Int?, distance: Double?, source: String, reachable: Bool, observedAt: Date?, expiresAt: Date?, now: Date) {
        self.reachable = reachable
        self.hasObservation = observedAt != nil
        self.age = observedAt.map { now.timeIntervalSince($0) }
        let validSource = ["OSM_PREVIEW", "SYNTHETIC"].contains(source)
        let current = reachable && validSource && self.age.map { (0...30).contains($0) } == true && expiresAt.map { now < $0 } == true && hole.map { (1...18).contains($0) } == true
        self.fresh = current
        self.source = validSource ? source : ""
        self.hole = current ? hole : nil
        self.distance = current ? distance.flatMap { $0.isFinite && (0...2500).contains($0) ? $0 : nil } : nil
    }
    var sourceLabel: String { source == "OSM_PREVIEW" ? "MAP PREVIEW" : "SIMULATED" }
    var distanceContext: String { source == "OSM_PREVIEW" ? "Target · virtual start" : "Simulated target" }
    var statusLabel: String { !reachable ? "iPhone disconnected" : hasObservation && !fresh ? "Refresh on iPhone" : "Connected to iPhone" }
}
