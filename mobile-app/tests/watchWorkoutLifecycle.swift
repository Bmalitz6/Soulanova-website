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
        print("Watch lifecycle: 8 scenarios passed (pause/resume, recovery intervals, duplicate events and one-time finalization).")
    }
}
