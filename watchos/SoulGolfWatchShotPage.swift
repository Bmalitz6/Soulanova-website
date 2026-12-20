import SwiftUI
import CoreLocation
import CoreMotion
import Combine

@MainActor
private final class SoulGolfSwingCapture: ObservableObject {
    @Published private(set) var active = false
    @Published private(set) var status = ""
    private let motion = CMMotionManager()
    private var task: Task<Void, Never>?
    private var samples: [(time: TimeInterval, rate: Double)] = []

    func start(completion: @escaping (Double?) -> Void) {
        guard !active else { return }
        guard motion.isDeviceMotionAvailable else { status = "Motion sensor unavailable"; completion(nil); return }
        samples = []
        active = true
        status = "Swing once now"
        motion.deviceMotionUpdateInterval = 0.01
        motion.startDeviceMotionUpdates(to: .main) { [weak self] measurement, error in
            Task { @MainActor in
                guard let self, self.active, let measurement, error == nil else { return }
                let rate = measurement.rotationRate
                let magnitude = sqrt(rate.x * rate.x + rate.y * rate.y + rate.z * rate.z)
                if magnitude.isFinite { self.samples.append((measurement.timestamp, magnitude)) }
            }
        }
        task = Task { @MainActor [weak self] in
            do { try await Task.sleep(for: .seconds(6)) } catch { return }
            guard let self, self.active else { return }
            self.motion.stopDeviceMotionUpdates()
            self.active = false
            let peak = self.peakRate()
            self.status = peak == nil ? "Swing sample unavailable. Try again." : "Swing sample captured"
            completion(peak)
        }
    }

    private func peakRate() -> Double? {
        guard samples.count >= 20 else { return nil }
        // The median of adjacent readings suppresses single-sample spikes.
        // A clipped or poorly sampled wrist rate is unsuitable for a club estimate.
        var peak = 0.0
        for index in 1..<(samples.count - 1) {
            guard samples[index + 1].time - samples[index - 1].time <= 0.12 else { continue }
            let values = [samples[index - 1].rate, samples[index].rate, samples[index + 1].rate].sorted()
            peak = max(peak, values[1])
        }
        return (0.5...42).contains(peak) ? (peak * 1_000).rounded() / 1_000 : nil
    }

    func stop() {
        task?.cancel()
        motion.stopDeviceMotionUpdates()
        if active { status = "Swing capture paused. Try again." }
        active = false
        samples = []
    }
}

struct SoulGolfWatchShotPage: View {
    let roundId: String
    let hole: Int
    let clubs: [SoulGolfShotClub]
    let readLog: () throws -> SoulGolfShotLog
    let saveLog: (SoulGolfShotLog) throws -> SoulGolfShotLog
    let readFix: () -> CLLocation?
    let requestGPS: () -> Void
    let releaseGPS: () -> Void
    let canCaptureMotion: () -> Bool

    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var capture = SoulGolfSwingCapture()
    @State private var log: SoulGolfShotLog?
    @State private var clubId = ""
    @State private var simulator = false
    @State private var carry = false
    @State private var measuredSpeed = ""
    @State private var distance = ""
    @State private var swingRate: Double?
    @State private var notice = ""
    @State private var error = ""

    private var club: SoulGolfShotClub? { clubs.first(where: { $0.id == clubId }) ?? clubs.first }
    private var pending: SoulGolfShotStart? { log?.pending.first(where: { $0.roundId == roundId }) }
    private var lastShot: SoulGolfShotRecord? { log?.records.last(where: { $0.roundId == roundId && $0.hole == hole }) }
    private var estimate: Double? {
        guard let club, let swingRate else { return nil }
        return log?.estimateSpeed(club: club, wristRate: swingRate)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Label("Track shot", systemImage: "scope").font(.headline)
                    .foregroundStyle(Color(red: 197/255, green: 165/255, blue: 104/255))
                Text("Hole \(hole)").font(.caption2).foregroundStyle(.secondary)
                if let pending {
                    Text(pending.club.name).font(.headline)
                    if pending.hole == hole {
                        Text("Start position saved").font(.caption2)
                        captureButton
                        if let value = pending.estimatedSpeedMph { estimateLabel(value) }
                        Button("Mark ball position", action: finishOutdoor).buttonStyle(.borderedProminent).disabled(capture.active)
                    } else { Text("Shot marked on hole \(pending.hole)").font(.caption2) }
                    Button("Discard mark", role: .destructive, action: discard).font(.caption2).disabled(capture.active)
                } else if log != nil {
                    Picker("Club", selection: $clubId) {
                        ForEach(clubs, id: \.id) { Text($0.name).tag($0.id) }
                    }.disabled(capture.active)
                    HStack {
                        Button("GPS") { simulator = false; swingRate = nil; notice = "" }
                            .tint(simulator ? .gray : .green)
                        Button("Simulator") { simulator = true; swingRate = nil; notice = "" }
                            .tint(simulator ? .green : .gray)
                    }.buttonStyle(.bordered).font(.caption2).disabled(capture.active)
                    if simulator {
                        captureButton
                        if let estimate { estimateLabel(estimate) }
                        TextField("GSPro club mph", text: $measuredSpeed).font(.caption)
                        TextField("Distance (yd)", text: $distance).font(.caption)
                        Toggle("Carry distance", isOn: $carry).font(.caption2)
                        Text("Enter the launch monitor reading to calibrate Watch estimates.").font(.caption2)
                            .foregroundStyle(.secondary)
                        Button("Save shot", action: saveSimulator).buttonStyle(.borderedProminent).disabled(capture.active)
                    } else {
                        Text("Mark where you hit, then mark where the ball stops.").font(.caption2)
                        Button("Mark shot start", action: markOutdoor).buttonStyle(.borderedProminent)
                    }
                }
                if !capture.status.isEmpty { Text(capture.status).font(.caption2).foregroundStyle(.secondary) }
                if !notice.isEmpty { Text(notice).font(.caption2).foregroundStyle(.green) }
                if !error.isEmpty { Text(error).font(.caption2).foregroundStyle(.orange).accessibilityAddTraits(.updatesFrequently) }
                if let lastShot {
                    Divider()
                    Text("Last: \(lastShot.club.name)").font(.caption)
                    if let yards = lastShot.distanceYards { Text("\(Int(yards.rounded())) yd").font(.title3).monospacedDigit() }
                    if let mph = lastShot.measuredSpeedMph { Text("\(Int(mph.rounded())) mph recorded").font(.caption2) }
                    if let mph = lastShot.estimatedSpeedMph { estimateLabel(mph) }
                }
            }.padding(.horizontal, 5).padding(.bottom, 16)
        }
        .task(id: "\(roundId):\(hole)") {
            clubId = clubs.first?.id ?? ""; swingRate = nil; notice = ""; error = ""; reload()
        }
        .onChange(of: clubId) { _, _ in swingRate = nil }
        .onChange(of: scenePhase) { _, phase in if phase != .active { capture.stop() } }
        .onDisappear { capture.stop(); releaseGPS() }
    }

    private var captureButton: some View {
        Button(capture.active ? "Swing now…" : "Capture swing") {
            guard canCaptureMotion() else { error = "Finish your walking workout before recording a swing."; return }
            error = ""
            capture.start { rate in
                guard let rate else { return }
                if let pending {
                    edit { next in
                        guard let index = next.pending.firstIndex(where: { $0.id == pending.id }) else { throw SoulGolfShotFailure.conflict }
                        let estimate = next.estimateSpeed(club: pending.club, wristRate: rate)
                        next.pending[index].wristRate = rate
                        next.pending[index].estimatedSpeedMph = estimate
                    }
                } else { swingRate = rate }
            }
        }.font(.caption).buttonStyle(.bordered).disabled(capture.active)
    }

    private func estimateLabel(_ mph: Double) -> some View {
        Text("\(Int(mph.rounded())) mph beta estimate").font(.caption2).foregroundStyle(.yellow)
    }

    private func reload() {
        do { log = try readLog() }
        catch { self.error = "Shot history unavailable. Open your round on iPhone." }
    }

    private func edit(_ transform: (inout SoulGolfShotLog) throws -> Void) {
        error = ""; notice = ""
        do {
            var next = try readLog()
            try transform(&next)
            log = try saveLog(next)
        } catch { self.error = "Shot could not be saved. Try again with your Watch unlocked." }
    }

    private func markOutdoor() {
        guard let club else { return }
        guard let fix = readFix() else { requestGPS(); error = "Waiting for accurate GPS. Tap Mark again."; return }
        let point = SoulGolfShotStart(id: UUID().uuidString.lowercased(), roundId: roundId, hole: hole, club: club,
                                    latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude,
                                    accuracy: fix.horizontalAccuracy, timestamp: Int64(fix.timestamp.timeIntervalSince1970 * 1_000))
        edit { next in
            guard !next.pending.contains(where: { $0.roundId == roundId }) else { throw SoulGolfShotFailure.conflict }
            next.pending.append(point)
        }
        if error.isEmpty { notice = "Start saved"; releaseGPS() }
    }

    private func finishOutdoor() {
        guard let pending, pending.hole == hole else { return }
        guard let fix = readFix() else { requestGPS(); error = "Waiting for accurate GPS. Tap Mark again."; return }
        let now = SoulGolfShotStore.now
        let fixTime = Int64(fix.timestamp.timeIntervalSince1970 * 1_000)
        guard fixTime > pending.timestamp && fixTime - pending.timestamp <= 7_200_000 else {
            error = "Get a fresh fix or discard the old start."; return
        }
        let origin = CLLocation(latitude: pending.latitude, longitude: pending.longitude)
        let yards = (fix.distance(from: origin) / 0.9144 * 10).rounded() / 10
        let accuracy = ceil((pending.accuracy + fix.horizontalAccuracy) / 0.9144)
        guard yards > max(accuracy, 0.1), yards <= 800 else { error = "GPS points too close or outside shot range."; return }
        let record = SoulGolfShotRecord(id: pending.id, roundId: roundId, hole: hole, club: pending.club,
            device: "watch", recordedAt: now, distanceYards: yards, distanceSource: "gps",
            accuracyYards: accuracy, estimatedSpeedMph: pending.estimatedSpeedMph, wristRate: pending.wristRate)
        edit { next in
            guard next.pending.contains(where: { $0.id == pending.id }) else { throw SoulGolfShotFailure.conflict }
            next.pending.removeAll(where: { $0.id == pending.id })
            try next.append(record)
        }
        if error.isEmpty { notice = "Saved · \(Int(yards.rounded())) yd"; releaseGPS() }
    }

    private func discard() {
        guard let pending else { return }
        edit { $0.pending.removeAll(where: { $0.id == pending.id }) }
        releaseGPS()
    }

    private func number(_ text: String, range: ClosedRange<Double>) throws -> Double? {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if clean.isEmpty { return nil }
        guard let value = Double(clean), value.isFinite, range.contains(value) else { throw SoulGolfShotFailure.invalid }
        return value
    }

    private func saveSimulator() {
        guard let club else { return }
        do {
            let mph = try number(measuredSpeed, range: 1...200)
            let yards = try number(distance, range: 0.1...800)
            guard mph != nil || yards != nil || swingRate != nil else { error = "Enter a reading or capture a swing."; return }
            let record = SoulGolfShotRecord(id: UUID().uuidString.lowercased(), roundId: roundId, hole: hole, club: club,
                device: "watch", recordedAt: SoulGolfShotStore.now, distanceYards: yards,
                distanceSource: yards == nil ? nil : (carry ? "simulator-carry" : "simulator-total"),
                measuredSpeedMph: mph, estimatedSpeedMph: estimate, wristRate: swingRate)
            edit { try $0.append(record) }
            if error.isEmpty { notice = "Shot saved"; measuredSpeed = ""; distance = ""; swingRate = nil }
        } catch { self.error = "Check the distance and club speed values." }
    }
}
