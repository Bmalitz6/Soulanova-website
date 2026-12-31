import Foundation
@main struct WatchWorkoutLifecycleTests {
    static func main() {
        let start = Date(timeIntervalSince1970: 1000)
        func at(_ seconds: Double) -> Date { start.addingTimeInterval(seconds) }
        func duration(_ events: [WorkoutTimeline.Event], end: Double = 100) -> Double {
            WorkoutTimeline.intervals(start: start, end: at(end), events: events).reduce(0) { $0 + $1.duration }
        }
        assert(duration([]) == 100)
        assert(duration([.init(date: at(30), kind: .pause), .init(date: at(60), kind: .resume)]) == 70)
        assert(duration([.init(date: at(30), kind: .pause)]) == 30) // Recover paused session.
        assert(duration([.init(date: at(30), kind: .pause), .init(date: at(30), kind: .pause), .init(date: at(60), kind: .resume), .init(date: at(65), kind: .resume)]) == 70)
        assert(duration([.init(date: at(80), kind: .pause), .init(date: at(40), kind: .resume), .init(date: at(20), kind: .pause)]) == 60) // Unsorted recovery events.
        assert(WorkoutTimeline.intervals(start: start, end: start, events: []).isEmpty)
        var gate = WorkoutFinishGate()
        assert(gate.begin()); assert(!gate.begin()); assert(gate.started)
        gate = WorkoutFinishGate(); assert(gate.begin()) // Only a new builder resets the gate.
        var miles = SoulWalkMileTracker()
        assert(miles.record(miles: 0.5, seconds: 300).isEmpty)
        assert(miles.record(miles: 1.5, seconds: 900) == [.init(number: 1, seconds: 600)])
        assert(miles.record(miles: 1.5, seconds: 910).isEmpty)
        assert(miles.record(miles: 1.2, seconds: 920).isEmpty)
        assert(miles.record(miles: 2.5, seconds: 1490) == [.init(number: 2, seconds: 600)])
        var recovered = SoulWalkMileTracker(recovering: true)
        assert(recovered.record(miles: 2.9, seconds: 1730).isEmpty)
        assert(recovered.record(miles: 3.1, seconds: 1850) == [.init(number: 3, seconds: nil)])
        assert(recovered.record(miles: 4.1, seconds: 2450) == [.init(number: 4, seconds: 600)])
        print("Watch lifecycle and spoken mile boundaries passed (pause/resume, recovery, one-time finalization and split cues).")
    }
}
