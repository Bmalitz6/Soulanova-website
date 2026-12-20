import Foundation

@main
struct SoulGolfShotTrackingNativeTests {
    static func main() throws {
        let now = SoulGolfShotStore.now
        let member = UUID().uuidString
        let round = "phone:1800000000000:abc123"
        let driver = SoulGolfShotClub(id: "driver", name: "Driver")
        let iron = SoulGolfShotClub(id: "iron-7", name: "7 Iron")
        var log = SoulGolfShotLog(memberScope: member)

        precondition(log.isValid(member: member, now: now))
        precondition(!log.isValid(member: UUID().uuidString, now: now))
        precondition(log.estimateSpeed(club: driver, wristRate: 16) == nil)
        for index in 0..<5 {
            let rate = 14.0 + Double(index)
            let reference = SoulGolfShotRecord(id: UUID().uuidString, roundId: round, hole: 2, club: driver,
                device: "watch", recordedAt: now, distanceYards: 225, distanceSource: "simulator-carry",
                measuredSpeedMph: rate * 6.5, wristRate: rate)
            precondition(reference.isValid(now: now))
            try log.append(reference)
            try log.append(reference)
            precondition(log.records.count == index + 1)
            if index < 4 { precondition(log.estimateSpeed(club: driver, wristRate: 16) == nil) }
        }
        precondition(log.estimateSpeed(club: driver, wristRate: 16) == 104)
        precondition(log.estimateSpeed(club: iron, wristRate: 16) == nil)
        precondition(log.estimateSpeed(club: driver, wristRate: 30) == nil)

        var conflict = log.records[0]
        conflict.measuredSpeedMph = 70
        do { try log.append(conflict); preconditionFailure("Conflicting duplicate was accepted") }
        catch SoulGolfShotFailure.invalid { }

        var unreliable = SoulGolfShotRecord(id: UUID().uuidString, roundId: round, hole: 1, club: iron,
            device: "watch", recordedAt: now, distanceYards: 10, distanceSource: "gps", accuracyYards: 20)
        precondition(!unreliable.isValid(now: now))
        unreliable.distanceYards = 155
        precondition(unreliable.isValid(now: now))
        var uncalibrated = SoulGolfShotRecord(id: UUID().uuidString, roundId: round, hole: 1, club: iron,
            device: "watch", recordedAt: now, estimatedSpeedMph: 90)
        precondition(!uncalibrated.isValid(now: now))
        uncalibrated.wristRate = 16
        precondition(uncalibrated.isValid(now: now))
        precondition(log.isValid(member: member, now: now))
        let decoded = try JSONDecoder().decode(SoulGolfShotLog.self, from: JSONEncoder().encode(log))
        precondition(decoded == log)
        print("Native shot validation, duplicates, storage format and club calibration passed.")
    }
}
