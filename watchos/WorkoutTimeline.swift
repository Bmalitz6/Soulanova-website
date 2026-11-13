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
