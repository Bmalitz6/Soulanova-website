import SwiftUI

private func providerPublicId(fromRoundId roundId: String) -> String? {
    let pattern = "^round-([-A-Za-z0-9_:]{1,150})-([0-9]{10,})-([a-z0-9]{1,12})$"
    guard let regex = try? NSRegularExpression(pattern: pattern),
          let match = regex.firstMatch(in: roundId, range: NSRange(roundId.startIndex..., in: roundId)),
          let range = Range(match.range(at: 1), in: roundId) else { return nil }
    let value = String(roundId[range])
    return value.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil ? value : nil
}
import Combine
import HealthKit
import CoreMotion
import AVFoundation
import WatchKit
import WatchConnectivity
import os

enum SoulWalkActivityMode: String, CaseIterable, Identifiable {
    case outdoorWalk = "outdoor-walk"
    case outdoorRun = "outdoor-run"
    case indoorRun = "indoor-run"

    var id: String { rawValue }
    var speakKey: String { "soulanova.soulwalk.speakSplits." + rawValue }
    var autoplayKey: String { "soulanova.soulwalk.musicAutoplay." + rawValue }

    var title: String {
        switch self {
        case .outdoorWalk: return "Outdoor Walk"
        case .outdoorRun: return "Outdoor Run"
        case .indoorRun: return "Indoor Run"
        }
    }

    init(configuration: HKWorkoutConfiguration) {
        if configuration.activityType == .walking { self = .outdoorWalk }
        else { self = configuration.locationType == .indoor ? .indoorRun : .outdoorRun }
    }

    func configuration() -> HKWorkoutConfiguration {
        let config = HKWorkoutConfiguration()
        config.activityType = self == .outdoorWalk ? .walking : .running
        config.locationType = self == .indoorRun ? .indoor : .outdoor
        return config
    }
}

@MainActor
final class SoulWalkWorkout: NSObject, ObservableObject {
    enum State: String {
        case ready = "Ready"
        case starting = "Starting…"
        case recovering = "Recovering…"
        case active = "Active"
        case pausing = "Pausing…"
        case paused = "Paused"
        case resuming = "Resuming…"
        case finishing = "Finishing…"
        case completed = "Completed"
    }

    @Published private(set) var state: State = .ready
    private(set) var currentWorkoutID = UUID()
    private(set) var workoutOrigin = "apple-watch"
    private(set) var workoutStartedAt: Date?
    @Published private(set) var cleaningUp = false
    @Published private(set) var seconds = 0
    @Published private(set) var steps: Int?
    @Published private(set) var miles: Double?
    static let shared = SoulWalkWorkout()
    @Published private(set) var activeCalories: Double?
    @Published private(set) var heartRate: Double?
    @Published private(set) var activity: SoulWalkActivityMode = .outdoorWalk
    @Published private(set) var ascentMeters: Double?
    @Published private(set) var rollingMileSeconds: Int?
    private var mileTracker = SoulWalkMileTracker()
    private let speech = AVSpeechSynthesizer()
    private(set) var wantsMusicAutoplay = false
    var averagePaceSeconds: Int? {
        guard let miles, miles >= 0.03, seconds > 0 else { return nil }
        return Int((Double(seconds) / miles).rounded())
    }
    @Published private(set) var status = "Ready to walk"
    private let health = HKHealthStore()
    private let pedometer = CMPedometer()
    private let altimeter = CMAltimeter()
    private var altitudeRecording = false
    private var altitudeAnchor: Double?
    private var paceReadings: [(miles: Double, seconds: Int)] = []
    private var session: HKWorkoutSession?
    var hasWalkingSession: Bool { session != nil }
    private var builder: HKLiveWorkoutBuilder?
    private var timer: Timer?
    private var started: Date?
    private var elapsedBeforePause: TimeInterval = 0
    private var collectionReady = false
    private var saveGate = WorkoutFinishGate()
    private var recoveryBusy = false
    private var stepQueryBusy = false
    private var motionUnavailable = false
    private var lastStepQuery = Date.distantPast
    private var finishRequested = false
    private var workoutID = UUID()
    private var mirrorStarted = false

    func start(sessionID requestedID: UUID? = nil, origin: String = "apple-watch", configuration requestedConfiguration: HKWorkoutConfiguration? = nil, requireMirroring: Bool = false) async {
        guard state == .ready || state == .completed else { return }
        guard session == nil, builder == nil else { return }
        state = .starting
        status = "Requesting Health access…"
        do {
            guard HKHealthStore.isHealthDataAvailable() else {
                throw WorkoutError.unavailable
            }
            let types: Set<HKObjectType> = [
                HKObjectType.workoutType(),
                HKObjectType.quantityType(forIdentifier: .heartRate)!,
                HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning)!,
                HKObjectType.quantityType(forIdentifier: .stepCount)!,
                HKObjectType.quantityType(forIdentifier: .activeEnergyBurned)!
            ]
            try await health.requestAuthorization(toShare: [HKObjectType.workoutType(), HKObjectType.quantityType(forIdentifier: .activeEnergyBurned)!, HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning)!], read: types)
            guard health.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
                throw WorkoutError.permission
            }
            let config = requestedConfiguration ?? SoulWalkActivityMode.outdoorWalk.configuration()
            activity = SoulWalkActivityMode(configuration: config)
            wantsMusicAutoplay = UserDefaults.standard.bool(forKey: activity.autoplayKey)
            ascentMeters = nil
            rollingMileSeconds = nil
            mileTracker = SoulWalkMileTracker()
            paceReadings = [(0, 0)]
            let newSession = try HKWorkoutSession(healthStore: health, configuration: config)
            let newBuilder = newSession.associatedWorkoutBuilder()
            newBuilder.dataSource = HKLiveWorkoutDataSource(healthStore: health, workoutConfiguration: config)
            newSession.delegate = self
            newBuilder.delegate = self
            newBuilder.shouldCollectWorkoutEvents = true
            session = newSession
            builder = newBuilder
            mirrorStarted = false
            collectionReady = false
            saveGate = WorkoutFinishGate()
            finishRequested = false
            workoutID = requestedID ?? UUID()
            currentWorkoutID = workoutID
            workoutOrigin = origin
            let id = workoutID
            try await newBuilder.addMetadata([
                HKMetadataKeySyncIdentifier: id.uuidString,
                HKMetadataKeySyncVersion: 1,
                "com.soulanova.workoutOrigin": origin,
                HKMetadataKeyIndoorWorkout: config.locationType == .indoor
            ])
            let date = Date()
            workoutStartedAt = date
            do {
                try await newSession.startMirroringToCompanionDevice()
                mirrorStarted = true
                status = "Connecting to iPhone…"
            } catch {
                if requireMirroring {
                    newBuilder.discardWorkout()
                    newSession.end()
                    session = nil
                    builder = nil
                    collectionReady = false
                    fail("Could not connect the iPhone workout: \(error.localizedDescription)")
                    return
                }
                // Watch-only tracking remains available when the phone is not reachable.
                status = "Workout recording · iPhone sync unavailable"
            }
            if mirrorStarted || !requireMirroring { status = "Starting HealthKit recording…" }
            newSession.startActivity(with: date)
            // Session activation and collection are asynchronous. Both must succeed.
            newBuilder.beginCollection(withStart: date) { [weak self] success, error in
                Task { @MainActor [weak self] in
                    guard let self, self.workoutID == id, self.session === newSession,
                          self.state == .starting else { return }
                    guard success else {
                        self.fail("Could not start: \(error?.localizedDescription ?? "HealthKit collection failed")")
                        return
                    }
                    self.seconds = 0
                    self.steps = nil
                    self.miles = nil
                    self.heartRate = nil
                    self.activeCalories = nil
                    self.lastStepQuery = .distantPast
                    self.stepQueryBusy = false
                    self.motionUnavailable = false
                    self.elapsedBeforePause = 0
                    self.started = date
                    self.collectionReady = true
                    self.activateIfReady()
                }
            }
        } catch {
            fail("Could not start: \(error.localizedDescription)")
        }
    }

    private func activateIfReady() {
        guard state == .starting, collectionReady, session?.state == .running,
              let date = started else { return }
        state = .active
        status = "Workout recording"
        refreshSteps(at: date, force: true)
        startTimer()
    }

    @discardableResult
    func pause() -> Bool {
        guard state == .active, collectionReady, session?.state == .running else { return false }
        state = .pausing
        status = "Pausing…"
        session?.pause()
        return true
    }

    @discardableResult
    func resume() -> Bool {
        guard state == .paused, collectionReady, session?.state == .paused else { return false }
        state = .resuming
        status = "Resuming…"
        session?.resume()
        return true
    }

    func finish() {
        guard state == .active || state == .paused,
              collectionReady, let session else { return }
        guard session.state == .running || session.state == .paused else {
            fail("Could not save: the HealthKit session is no longer active.")
            return
        }
        freeze(at: Date())
        finishRequested = true
        state = .finishing
        status = "Saving to Apple Health…"
        if session.state == .paused {
            // end() is not valid for an inactive session. Resume before stopping;
            // keep the summary clock frozen throughout this transition.
            session.resume()
        } else {
            session.stopActivity(with: Date())
        }
    }

    func sendMirrorPayload(_ payload: [String: Any]) {
        guard mirrorStarted, let session, let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        session.sendToRemoteWorkoutSession(data: data) { success, error in
            if !success {
                let value = error as NSError?
                Logger(subsystem: "com.soulanova.wellness.watchkitapp", category: "WorkoutMirror")
                    .error("mirror data send failed domain=\(value?.domain ?? "unknown", privacy: .public) code=\(value?.code ?? 0)")
            }
        }
    }

    func finishFromMirroredCommand(sessionID: String) -> Bool {
        guard currentWorkoutID.uuidString == sessionID,
              state == .active || state == .paused else { return false }
        finish()
        return state == .finishing
    }

    private func finalize(at date: Date) {
        guard collectionReady, let session, let builder, saveGate.begin() else { return }
        // One endCollection and one finishWorkout per builder.
        finishRequested = true
        freeze(at: date)
        state = .finishing
        status = "Saving to Apple Health…"
        let id = workoutID
        let collected: (Bool, Error?) -> Void = { [weak self] success, error in
            Task { @MainActor [weak self] in
                guard let self, self.workoutID == id, self.builder === builder else { return }
                guard success else {
                    self.fail("Could not save: \(error?.localizedDescription ?? "HealthKit collection could not end")")
                    return
                }
                self.updateMetrics()
                builder.finishWorkout { [weak self] workout, error in
                    Task { @MainActor [weak self] in
                        guard let self, self.workoutID == id, self.builder === builder else { return }
                        if workout != nil {
                            self.complete(status: "Saved to Apple Health")
                        } else {
                            self.fail("Could not save: \(error?.localizedDescription ?? "HealthKit did not return a workout")")
                        }
                    }
                }
                // The stopped activity has finished collecting; release session mode.
                if session.state == .stopped { session.end() }
            }
        }
        // A recovered stopped builder may already have ended collection.
        if builder.endDate != nil { collected(true, nil) }
        else { builder.endCollection(withEnd: date, completion: collected) }
    }

    private func sessionChanged(_ session: HKWorkoutSession, to state: HKWorkoutSessionState, at date: Date) {
        guard self.session === session else { return }
        if self.state == .completed {
            if state == .running || state == .stopped {
                session.delegate = nil
                if session.state == .running || session.state == .stopped { session.end() }
                self.session = nil
                cleaningUp = false
            } else if state == .ended {
                session.delegate = nil
                self.session = nil
                cleaningUp = false
            }
            return
        }
        switch state {
        case .running:
            if finishRequested {
                if session.state == .running { session.stopActivity(with: Date()) }
            } else if self.state == .starting {
                activateIfReady()
            } else if collectionReady && (self.state == .resuming || self.state == .paused) {
                started = date
                self.state = .active
                status = "Workout recording"
                startTimer()
            }
        case .paused:
            if self.state == .starting {
                fail("Could not start: HealthKit paused before recording was ready.")
                return
            }
            guard !finishRequested else { return }
            freeze(at: date)
            self.state = .paused
            status = "Paused"
        case .stopped:
            guard collectionReady else {
                fail("Could not start: the HealthKit session stopped before collection began.")
                return
            }
            finalize(at: date)
        case .ended:
            if !saveGate.started {
                fail("Workout ended before it could be saved.")
            }
        default:
            break
        }
    }

    private func startTimer() {
        timer?.invalidate()
        startAltitude()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.state == .active || self.state == .pausing else { return }
                if self.started != nil {
                    self.seconds = Int(self.builder?.elapsedTime ?? self.elapsedBeforePause)
                }
                self.updateMetrics()
                self.updateRollingMile()
                self.refreshSteps(at: Date())
            }
        }
    }

    private func updateRollingMile() {
        guard let miles, miles.isFinite else { return }
        let cues = mileTracker.record(miles: miles, seconds: seconds)
        if !cues.isEmpty && (UserDefaults.standard.object(forKey: activity.speakKey) as? Bool ?? true) {
            speech.usesApplicationAudioSession = false
            for cue in cues {
                var text = "Mile \(cue.number) complete."
                if let split = cue.seconds {
                    let minutes = split / 60
                    let seconds = split % 60
                    text += " Split: \(minutes) \(minutes == 1 ? "minute" : "minutes"), \(seconds) \(seconds == 1 ? "second" : "seconds")."
                }
                speech.speak(AVSpeechUtterance(string: text))
            }
        }
        if let last = paceReadings.last, miles <= last.miles { return }
        paceReadings.append((miles, seconds))
        let threshold = miles - 1
        if let right = paceReadings.firstIndex(where: { $0.miles > threshold }), right > 0 {
            let a = paceReadings[right - 1], b = paceReadings[right]
            let fraction = (threshold - a.miles) / (b.miles - a.miles)
            let startSeconds = Double(a.seconds) + fraction * Double(b.seconds - a.seconds)
            rollingMileSeconds = Int((Double(seconds) - startSeconds).rounded())
            paceReadings.removeFirst(right - 1)
        }
    }

    private func startAltitude() {
        guard activity != .indoorRun, !altitudeRecording, CMAltimeter.isRelativeAltitudeAvailable() else { return }
        altitudeAnchor = nil
        altitudeRecording = true
        let id = workoutID
        altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] value, _ in
            let meters = value?.relativeAltitude.doubleValue
            Task { @MainActor [weak self] in
                guard let self, self.workoutID == id, self.altitudeRecording, self.state == .active,
                      let meters, meters.isFinite else { return }
                if let anchor = self.altitudeAnchor {
                    if abs(meters - anchor) >= 3 {
                        self.ascentMeters = (self.ascentMeters ?? 0) + max(0, meters - anchor)
                        self.altitudeAnchor = meters
                    }
                } else { self.altitudeAnchor = meters; self.ascentMeters = self.ascentMeters ?? 0 }
            }
        }
    }

    private func stopAltitude() {
        if altitudeRecording { altimeter.stopRelativeAltitudeUpdates() }
        altitudeRecording = false
        altitudeAnchor = nil
    }

    private func freeze(at date: Date) {
        stopAltitude()
        if speech.isSpeaking { speech.stopSpeaking(at: .immediate) }
        if let builder { elapsedBeforePause = builder.elapsedTime }
        started = nil
        seconds = Int(elapsedBeforePause)
        timer?.invalidate()
        timer = nil
        updateMetrics()
        refreshSteps(at: date, force: true)
    }

    private func updateMetrics() {
        guard let builder else { return }
        if let quantity = builder.statistics(for: HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned)!)?.sumQuantity() {
            activeCalories = quantity.doubleValue(for: .kilocalorie())
        }
        if let quantity = builder.statistics(for: HKQuantityType.quantityType(forIdentifier: .heartRate)!)?.mostRecentQuantity() {
            heartRate = quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
        }
        if let quantity = builder.statistics(for: HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning)!)?.sumQuantity() {
            miles = quantity.doubleValue(for: .meter()) / 1609.344
        }
        if let quantity = builder.statistics(for: HKQuantityType.quantityType(forIdentifier: .stepCount)!)?.sumQuantity() {
            steps = Int(quantity.doubleValue(for: .count()))
        }
    }

    private func refreshSteps(at date: Date, force: Bool = false) {
        guard CMPedometer.isStepCountingAvailable(), !stepQueryBusy, !motionUnavailable,
              CMPedometer.authorizationStatus() != .denied, CMPedometer.authorizationStatus() != .restricted,
              let builder, let start = builder.startDate,
              force || date.timeIntervalSince(lastStepQuery) >= 10 else { return }
        // Prefer actual HealthKit workout statistics; motion is only a display fallback.
        guard builder.statistics(for: HKQuantityType.quantityType(forIdentifier: .stepCount)!)?.sumQuantity() == nil else { return }
        let events = builder.workoutEvents.compactMap { event -> WorkoutTimeline.Event? in
            switch event.type {
            case .pause, .motionPaused: return .init(date: event.dateInterval.start, kind: .pause)
            case .resume, .motionResumed: return .init(date: event.dateInterval.start, kind: .resume)
            default: return nil
            }
        }
        let intervals = WorkoutTimeline.intervals(start: start, end: date, events: events)
        guard !intervals.isEmpty else { return }
        stepQueryBusy = true
        lastStepQuery = date
        let id = workoutID
        Task { @MainActor [weak self] in
            guard let self else { return }
            var total = 0
            var readable = true
            for interval in intervals {
                let count: Int? = await withCheckedContinuation { continuation in
                    self.pedometer.queryPedometerData(from: interval.start, to: interval.end) { result, _ in
                        continuation.resume(returning: result?.numberOfSteps.intValue)
                    }
                }
                guard let count else { readable = false; break }
                total += count
            }
            guard self.workoutID == id else { return }
            self.stepQueryBusy = false
            if readable { self.steps = total }
            else { self.motionUnavailable = true } // Do not repeatedly query unavailable motion data.
        }
    }

    func recoverIfNeeded() async {
        guard !recoveryBusy, session == nil, state == .ready else { return }
        recoveryBusy = true
        state = .recovering
        status = "Checking for an active workout…"
        defer { recoveryBusy = false }
        do {
            guard HKHealthStore.isHealthDataAvailable() else { state = .ready; status = "HealthKit unavailable"; return }
            guard let recovered = try await health.recoverActiveWorkoutSession() else {
                state = .ready; status = "Ready to walk"; return
            }
            guard [.walking, .running].contains(recovered.workoutConfiguration.activityType),
                  recovered.state == .running || recovered.state == .paused || recovered.state == .stopped else {
                state = .ready; status = "No recoverable walking session"; return
            }
            let recoveredBuilder = recovered.associatedWorkoutBuilder()
            activity = SoulWalkActivityMode(configuration: recovered.workoutConfiguration)
            wantsMusicAutoplay = false
            ascentMeters = nil
            paceReadings = []
            rollingMileSeconds = nil
            mileTracker = SoulWalkMileTracker(recovering: true)
            session = recovered
            builder = recoveredBuilder
            recovered.delegate = self
            recoveredBuilder.delegate = self
            recoveredBuilder.shouldCollectWorkoutEvents = true
            if recoveredBuilder.dataSource == nil {
                recoveredBuilder.dataSource = HKLiveWorkoutDataSource(healthStore: health, workoutConfiguration: recovered.workoutConfiguration)
            }
            workoutID = (recoveredBuilder.metadata[HKMetadataKeySyncIdentifier] as? String).flatMap(UUID.init(uuidString:)) ?? UUID()
            currentWorkoutID = workoutID
            workoutOrigin = recoveredBuilder.metadata["com.soulanova.workoutOrigin"] as? String ?? "apple-watch"
            workoutStartedAt = recoveredBuilder.startDate
            do {
                try await recovered.startMirroringToCompanionDevice()
                mirrorStarted = true
            } catch {
                mirrorStarted = false
                status = "Recovered workout · iPhone sync unavailable"
            }
            collectionReady = true
            saveGate = WorkoutFinishGate()
            finishRequested = false
            steps = nil
            lastStepQuery = .distantPast
            stepQueryBusy = false
            motionUnavailable = false
            elapsedBeforePause = recoveredBuilder.elapsedTime
            seconds = Int(elapsedBeforePause)
            updateMetrics()
            if recovered.state == .stopped { finalize(at: recovered.endDate ?? Date()) }
            else if recovered.state == .paused { state = .paused; status = "Recovered paused walk"; refreshSteps(at: Date(), force: true) }
            else { state = .active; started = Date(); status = "Recovered active walk"; startTimer(); refreshSteps(at: Date(), force: true) }
        } catch {
            state = .ready
            status = "Recovery unavailable: \(error.localizedDescription). Check Apple Health before starting another walk."
        }
    }

    func showPicker() {
        guard state == .completed, !cleaningUp else { return }
        state = .ready
    }

    private func fail(_ message: String) {
        // Retain summary metrics even when HealthKit fails. Never retry a save,
        // since a failed response may still follow a database write.
        builder?.discardWorkout()
        complete(status: message)
    }

    private func complete(status: String) {
        freeze(at: Date())
        pedometer.stopUpdates()
        // A paused session must first resume. Keep its delegate until that
        // transition arrives, so cleanup never calls end() on an inactive session.
        if let session, session.state == .paused {
            cleaningUp = true
            if session.state == .paused { session.resume() }
        } else {
            cleaningUp = false
            session?.delegate = nil
            if let session, session.state == .running || session.state == .stopped { session.end() }
            session = nil
        }
        builder = nil
        collectionReady = false
        saveGate = WorkoutFinishGate()
        finishRequested = false
        workoutID = UUID() // Ignore late callbacks from the previous recording.
        state = .completed
        self.status = status
    }

    private enum WorkoutError: LocalizedError {
        case unavailable, permission
        var errorDescription: String? {
            switch self {
            case .unavailable: return "HealthKit is unavailable."
            case .permission: return "Allow SoulWalk to save workouts in Health permissions."
            }
        }
    }
}

extension SoulWalkWorkout: HKWorkoutSessionDelegate {
    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                                    from fromState: HKWorkoutSessionState, date: Date) {
        Task { @MainActor [weak self] in
            self?.sessionChanged(workoutSession, to: toState, at: date)
        }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            guard let self, self.session === workoutSession else { return }
            // A failed session is invalid; do not send it another end command.
            workoutSession.delegate = nil
            self.session = nil
            self.cleaningUp = false
            self.fail("HealthKit workout failed: \(error.localizedDescription)")
        }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
        Task { @MainActor [weak self] in
            guard let self, self.session === workoutSession else { return }
            SoulWalkWatchConnectivity.shared.handleRemoteWorkoutData(data)
        }
    }
}

struct SoulWalkWatchView: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var workout = SoulWalkWorkout.shared
    @State private var showingMusic = false
    @State private var showingWorkoutAudio = false
    #if DEBUG || SOULGOLF_OWNER_FIELD_TEST || SOULGOLF_INTERNAL_BETA
    @State private var showingGolf = true
    #else
    @State private var showingGolf = false
    #endif
    @State private var showingGolfDetails = false
    @State private var showingManualRoundSaved = false
    @State private var manualRoundSavedOnWatch = false
    @State private var restoredWalkingState = false
    @ObservedObject private var golf = SoulWalkWatchConnectivity.shared
    @ObservedObject private var derivedGolf = SoulGolfDerivedWatchReceiver.shared
    private let teal = Color(red: 0.15, green: 0.81, blue: 0.69)

    var body: some View {
        Group {
            #if DEBUG || SOULGOLF_OWNER_FIELD_TEST || SOULGOLF_INTERNAL_BETA
            if !restoredWalkingState {
                if showingGolf && !workout.hasWalkingSession && (golf.memberCourseV2Hole != nil || golf.publicHoleMap != nil) {
                    golfDashboard
                } else {
                    ProgressView("Restoring watch state…")
                }
            } else if GolfWatchLanding.showGolf(restored: restoredWalkingState, requested: showingGolf, walkingState: workout.state.rawValue, cleaningUp: workout.cleaningUp) {
                golfDashboard
            } else {
                walkingScreen
            }
            #else
            if GolfWatchLanding.showGolf(restored: restoredWalkingState, requested: showingGolf, walkingState: workout.state.rawValue, cleaningUp: workout.cleaningUp) {
                pairedGolfScreen
            } else {
                walkingScreen
            }
            #endif
        }
        .task {
            // Register the retained coordinator before recovery or any
            // WatchKit lifecycle callback starts the bounded retry.
            SoulWalkWatchConnectivity.shared.activate()
            await workout.recoverIfNeeded()
            if !GolfWatchLanding.showGolf(restored: true, requested: true, walkingState: workout.state.rawValue, cleaningUp: workout.cleaningUp) { showingGolf = false }
            restoredWalkingState = true
        }
        .alert("Round saved", isPresented: $showingManualRoundSaved) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(manualRoundSavedOnWatch
                 ? "Your scorecard is saved on this Watch and will sync when SoulGolf reconnects."
                 : "Your completed scorecard is in Rounds on your iPhone.")
        }
        .onChange(of: workout.state) { _, state in
            if restoredWalkingState && state != .ready && state != .completed { showingGolf = false }
        }
        .onChange(of: golf.manualGolfCard?.token) { _, token in
            if token != nil && (workout.state == .ready || workout.state == .completed) { showingGolf = true }
        }
        .onChange(of: golf.memberCourseV2Hole?.sequence) { _, sequence in
            // A verified V2 member-course packet is the start of the round on
            // Watch. Bring the Golf surface forward so the receiver's display
            // acknowledgment means the hole screen actually appeared.
            if sequence != nil { showingGolf = true }
        }
        .onChange(of: scenePhase) { _, phase in
            // WatchKit's application delegate is authoritative for active and
            // resign-active transitions. SwiftUI can report `.inactive` while
            // the visible Watch scene is transitioning through Always On; do
            // not let that intermediate value cancel the reachability retry.
            if phase == .active {
                SoulWalkWatchConnectivity.shared.updateAppForeground(true, source: "scene-phase-active")
            } else if phase == .background {
                SoulWalkWatchConnectivity.shared.updateAppForeground(false, source: "scene-phase-background")
            }
        }
    }

    private func diagnosticTime(_ timestamp: Int64?) -> String {
        guard let timestamp else { return "Not recorded this session" }
        return DateFormatter.localizedString(
            from: Date(timeIntervalSince1970: TimeInterval(timestamp) / 1_000),
            dateStyle: .none,
            timeStyle: .medium
        )
    }

    private func diagnosticRow(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.caption.weight(.semibold))
            Text(detail)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var golfDashboard: some View {
        Group {
        if let manual=golf.manualGolfCard {
            manualWatchRound(manual)
        } else if let memberHole = golf.memberCourseV2Hole,
           let memberScope = golf.memberCourseV2MemberScope {
            SoulGolfVerifiedRoundScreen(memberHole: memberHole, memberScope: memberScope,
                status: golf.memberCourseV2Status, publicThumbnail: golf.publicHoleMap?.thumbnail,
                onSoulWalk: { showingGolf = false })
                .onAppear { golf.confirmMemberCourseV2Displayed(sequence: memberHole.sequence) }
        } else if let scorecard = golf.licensedScorecardV2ForDisplay {
            GolfLicensedScorecardV2WatchCard(snapshot: scorecard, status: golf.licensedScorecardV2Status,
                savedIdentity: golf.licensedScoreOnlyIdentity,
                onSelectedHole: { golf.selectLicensedScoreOnlyHole($0) },
                onSoulWalk: { showingGolf = false })
        } else if golf.licensedScoreOnlyAvailable, let identity = golf.licensedScoreOnlyIdentity {
            GolfLicensedScoreOnlyWatchCard(identity: identity, status: golf.licensedScorecardV2Status,
                onSelectedHole: { golf.selectLicensedScoreOnlyHole($0) },
                onSoulWalk: { showingGolf = false })
        } else if golf.syntheticScorecardRoundForDisplay.count == 18 {
            GolfSyntheticScorecardV2WatchCard(snapshots: golf.syntheticScorecardRoundForDisplay, status: golf.scorecardV2Status,
                progress: golf.syntheticScorecardProgress, onProgressChange: { golf.updateSyntheticScorecardProgress($0) },
                onSoulWalk: { showingGolf = false })
        } else if golf.syntheticScoreOnlyAvailable {
            GolfSyntheticScoreOnlyWatchCard(progress: golf.syntheticScorecardProgress,
                status: golf.scorecardV2Status, onProgressChange: { golf.updateSyntheticScorecardProgress($0) },
                onSoulWalk: { showingGolf = false })
        } else if let scorecard = golf.syntheticScorecardForDisplay {
            GolfScorecardV2WatchCard(snapshot: scorecard, status: golf.scorecardV2Status, onSoulWalk: { showingGolf = false })
        } else if let hole = derivedGolf.hole,
           let memberScope = derivedGolf.memberScope,
           derivedGolf.activeRoundId != nil {
            SoulGolfVerifiedRoundScreen(hole: hole, memberScope: memberScope, status: derivedGolf.status, onSoulWalk: { showingGolf = false })
        } else if let map = golf.publicHoleMap {
            SoulGolfPublicHoleMapScreen(thumbnail: map.thumbnail, holeNumber: map.holeNumber, onSoulWalk: { showingGolf = false })
        } else {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let display = GolfWatchPresentation(hole: golf.golfHole, distance: golf.golfDistance, source: golf.golfSource, reachable: golf.golfReachable, observedAt: golf.golfUpdatedAt, expiresAt: golf.golfExpiresAt, now: context.date, round: golf.golfRound, roundActive: golf.golfRoundActive)
            GolfWatchDashboardContent(display: display, v2AuthorizationStatus: golf.licensedScorecardV2Status, onSoulWalk: { showingGolf = false }, onDetails: { showingGolfDetails = true })
                .sheet(isPresented: $showingGolfDetails) {
                    ScrollView { VStack(alignment: .leading, spacing: 10) {
                        Text("Connection & source").font(.headline)
                        Text(display.statusLabel).font(.callout)
                        if display.hasObservation {
                            Text(display.sourceLabel).font(.caption)
                            if let age = display.age, age.isFinite, age >= 0 { Text("Updated \(Int(min(age, 86400)))s ago").font(.caption) }
                        }
                        Text("Distances disappear when disconnected or expired. No Golf GPS workout is started.").font(.caption)
                        Text("Par and green front/center/back are unavailable in the current source.").font(.caption)
                        if let attribution = display.round?.attribution { Text(attribution).font(.caption2) }
                        if display.source == "OSM_PREVIEW" { Text("© OpenStreetMap contributors · ODbL. Virtual start, not phone GPS. Not surveyed.").font(.caption2) }
                        else if display.source == "SYNTHETIC" { Text("Fictional demo data only; not live course yardages.").font(.caption2) }
                        else { Text("No authorized course received. Select an available course on your iPhone.").font(.caption2) }
                        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
                        Divider()
                        Text("WatchConnectivity diagnostics").font(.headline)
                        diagnosticRow("WCSession activation", "Current: \(golf.wcActivationState) · delegate: \(golf.wcDelegateOwned ? "owned" : "not owned") · iPhone app: \(golf.wcCompanionInstalled ? "installed" : "not installed")")
                        diagnosticRow("Watch app foreground", "\(golf.appForegroundState) · \(golf.lastAppLifecycleSource) at \(diagnosticTime(golf.lastAppLifecycleAt))")
                        diagnosticRow("iPhone reachability", "Current: \(golf.wcReachable ? "reachable" : "not reachable") · last callback: \(golf.lastReachabilityCallbackValue.map { $0 ? "reachable" : "not reachable" } ?? "not received") at \(diagnosticTime(golf.lastReachabilityCallbackAt))")
                        diagnosticRow("Last activation callback", "\(golf.lastActivationCallbackState) at \(diagnosticTime(golf.lastActivationCallbackAt)) · error code: \(golf.lastActivationCallbackErrorCode.map { String($0) } ?? "none")")
                        diagnosticRow("Last ping received", diagnosticTime(golf.lastPingReceivedAt))
                        Text(golf.lastPingReplySentAt.map { "Last ping reply sent at \(diagnosticTime($0)) · \(golf.lastPingReplyOutcome) · handed to WatchConnectivity" } ?? "Last ping reply: no reply callback sent this session")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                        diagnosticRow("Last native error", golf.lastNativeErrorAt.map { "\(golf.lastNativeErrorDomain ?? "Unknown") code \(golf.lastNativeErrorCode.map { String($0) } ?? "unknown") · \(golf.lastNativeErrorContext ?? "WatchConnectivity") · \(diagnosticTime($0))" } ?? "None recorded this session")
                        Text("A reply timestamp means the Watch invoked the WatchConnectivity reply handler; it does not confirm delivery to the iPhone.")
                            .font(.caption2).foregroundStyle(.secondary)
                        #endif
                        Button("Done") { showingGolfDetails = false }
                    }.padding(10) }
                }
        }
        }
        }.onAppear { golf.requestManualGolfCard() }
    }

    private func manualWatchRound(_ card: SoulGolfManualWatchCard) -> some View {
        let offlineReady = golf.manualGolfOfflineReady
        return SoulGolfManualWatchScreen(card: card, onSoulWalk: { showingGolf = false },
            onRoundSaved: {
                manualRoundSavedOnWatch = offlineReady
                showingManualRoundSaved = true
            }, onRefresh: { golf.requestManualGolfCard() },
            saveOnWatch: offlineReady ? { try golf.saveManualGolfScore($0, hole: card.hole, token: card.token) } : nil,
            selectHole: offlineReady ? { golf.selectManualGolfHole($0) } : nil,
            offlineRoundId: golf.manualGolfRoundId, mapsPreparing: golf.manualGolfMapsPreparing,
            readShotLog: offlineReady && !card.shotClubs.isEmpty ? {
                guard let id = golf.manualGolfRoundId else { throw SoulGolfShotFailure.invalid }
                return try golf.readManualGolfShotLog(roundId: id, token: card.token)
            } : nil,
            saveShotLog: offlineReady && !card.shotClubs.isEmpty ? { proposed in
                guard let id = golf.manualGolfRoundId else { throw SoulGolfShotFailure.invalid }
                return try golf.saveManualGolfShotLog(proposed, roundId: id, token: card.token)
            } : nil)
    }

    private var pairedGolfScreen: some View {
        Group {
            if let card = golf.manualGolfCard {
                manualWatchRound(card)
            } else {
                ScrollView {
                    VStack(spacing: 10) {
                        Text("SoulGolf").font(.headline)
                        Text("Start a round in SoulGolf on your iPhone.")
                            .font(.caption)
                            .multilineTextAlignment(.center)
                        SoulWatchModePicker(golfSelected:true,onGolf:{},onWalk:{ showingGolf = false })
                    }.padding(.horizontal, 10)
                }
            }
        }.onAppear { golf.requestManualGolfCard() }
    }

    private var walkingScreen: some View {
        Group {
            if workout.state == .ready {
                activityPicker
            } else if workout.state == .active || workout.state == .paused {
                TabView {
                    workoutMetrics
                    workoutControls
                    NowPlayingView().accessibilityLabel("Music playback")
                }
                .tabViewStyle(.page(indexDisplayMode: .automatic))
            } else {
                ScrollView {
                    VStack(spacing: 10) {
                        Text(workout.activity.title).font(.headline).foregroundStyle(teal)
                        Text(workout.state.rawValue).font(.caption.weight(.semibold))
                        Text(workout.status).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        if workout.state == .completed {
                            metric("TIME", workoutTime(workout.seconds))
                            metric("DISTANCE", workout.miles.map { String(format: "%.2f mi", $0) } ?? "—")
                            SoulWatchAction(title: "Choose Workout", symbol: "figure.walk", tint: teal) { workout.showPicker() }
                                .disabled(workout.cleaningUp)
                        } else {
                            ProgressView().accessibilityLabel(workout.state.rawValue)
                        }
                    }.padding(.horizontal, 8)
                }
            }
        }
        .sheet(isPresented: $showingMusic) { NowPlayingView() }
        .sheet(isPresented: $showingWorkoutAudio) { SoulWalkWorkoutAudioSettings(initialMode: workout.activity) }
    }

    private var activityPicker: some View {
        SoulWalkReadyContent(
            onStart: { Task { await workout.start(configuration: SoulWalkActivityMode.outdoorWalk.configuration()) } },
            onGolf: { showingGolf = true },
            onMusic: { showingMusic = true },
            onOutdoorRun: { Task { await workout.start(configuration: SoulWalkActivityMode.outdoorRun.configuration()) } },
            onIndoorRun: { Task { await workout.start(configuration: SoulWalkActivityMode.indoorRun.configuration()) } },
            onAudioOptions: { showingWorkoutAudio = true }
        )
    }

    private var workoutMetrics: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 7) {
                Text(workout.activity.title).font(.caption.weight(.bold)).foregroundStyle(teal)
                Text(workoutTime(workout.seconds)).font(.system(size: 31, weight: .semibold, design: .rounded)).monospacedDigit()
                    .accessibilityLabel("Elapsed time " + workoutTime(workout.seconds))
                HStack {
                    metric("HEART RATE", workout.heartRate.map { "\(Int($0)) bpm" } ?? "—")
                    metric("MILES", workout.miles.map { String(format: "%.2f", $0) } ?? "—")
                }
                HStack {
                    metric("AVG PACE", workout.averagePaceSeconds.map { workoutTime($0) + "/mi" } ?? "—")
                    metric("ROLLING MILE", workout.rollingMileSeconds.map(workoutTime) ?? "—")
                }
                if workout.activity != .indoorRun {
                    metric("ELEVATION GAIN", workout.ascentMeters.map { "\(Int(($0 * 3.28084).rounded())) ft" } ?? "—")
                }
            }.padding(.horizontal, 7)
        }.accessibilityLabel("Workout metrics")
    }

    private var workoutControls: some View {
        ScrollView {
            VStack(spacing: 9) {
                Text(workout.activity.title).font(.headline)
                if workout.state == .paused {
                    SoulWatchAction(title: "Resume", symbol: "play.fill", tint: teal) { workout.resume() }
                } else {
                    SoulWatchAction(title: "Pause", symbol: "pause.fill", tint: .orange) { workout.pause() }
                }
                SoulWatchAction(title: "Finish", symbol: "stop.fill", tint: .red) { workout.finish() }
                Button { showingWorkoutAudio = true } label: { Label("Workout Audio", systemImage: "speaker.wave.2") }.buttonStyle(.bordered)
            }.padding(.horizontal, 8)
        }.accessibilityLabel("Workout controls")
    }

    private func workoutTime(_ value: Int) -> String {
        if value >= 3600 { return String(format: "%d:%02d:%02d", value / 3600, value % 3600 / 60, value % 60) }
        return String(format: "%02d:%02d", value / 60, value % 60)
    }

    private func metric(_ label: String, _ value: String) -> some View {
        VStack(spacing: 3) {
            Text(label).font(.system(size: 9, weight: .bold)).foregroundStyle(.secondary)
            Text(value).font(.headline.monospacedDigit()).minimumScaleFactor(0.7).lineLimit(1)
        }.frame(maxWidth: .infinity).padding(8).background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
    }
}

struct GolfLicensedScorecardV2WatchCard: View {
    enum Page: Int { case holeMap, distances, scorecard }
    let snapshot: GolfLicensedScorecardV2.Snapshot
    let status: String
    let savedIdentity: GolfLicensedScoreOnlyIdentity?
    let onSelectedHole: (Int) -> Void
    let onSoulWalk: () -> Void
    @State private var page: Page = .holeMap
    @State private var selectedHole = 1
    @State private var events: [SoulGolfRoundEvent] = []
    @State private var notice = ""
    @State private var draft = GolfLicensedScorecardDraft()
    @State private var isPaused = false
    @State private var showingEndConfirmation = false
    @State private var endedOnWatch = false

    private var publicId: String? {
        providerPublicId(fromRoundId: snapshot.roundId)
    }
    private var scoresByHole: [Int: SoulGolfRoundEvent] {
        Dictionary(events.filter { $0.kind == .score }.compactMap { event in event.hole.map { ($0, event) } }, uniquingKeysWith: { old, new in old.sequence > new.sequence ? old : new })
    }
    private var totalStrokes: Int { scoresByHole.values.reduce(0) { $0 + ($1.strokes ?? 0) } }
    private var totalPutts: Int? {
        let scored = Array(scoresByHole.values)
        guard !scored.isEmpty, scored.allSatisfy({ $0.putts != nil }) else { return nil }
        return scored.reduce(0) { $0 + ($1.putts ?? 0) }
    }
    private var relativeToPar: Int? {
        let facts = Dictionary(uniqueKeysWithValues: snapshot.holes.map { ($0.number, $0.par) })
        let scored = scoresByHole
        guard !scored.isEmpty, scored.allSatisfy({ facts[$0.key] != nil && $0.value.strokes != nil }) else { return nil }
        return scored.reduce(0) { $0 + ($1.value.strokes ?? 0) - (facts[$1.key] ?? 0) }
    }
    private var currentFacts: GolfLicensedScorecardV2.RoundHole? { snapshot.holes.first(where: { $0.number == selectedHole }) }

    var body: some View {
        TabView(selection: $page) {
            holeMapPage.tag(Page.holeMap)
            distancePage.tag(Page.distances)
            scorecardPage.tag(Page.scorecard)
        }
        .tabViewStyle(.page(indexDisplayMode: .automatic))
        .background(Color.black).foregroundStyle(GolfWatchPremiumPalette.cream)
        .task(id: "\(snapshot.memberScope):\(snapshot.roundId)") {
            selectedHole = savedIdentity?.roundId == snapshot.roundId ? (savedIdentity?.selectedHole ?? snapshot.holeNumber) : snapshot.holeNumber
            loadEvents()
        }
        .onChange(of: snapshot.holeNumber) { _, value in if events.isEmpty { selectHole(value) } }
        .onChange(of: selectedHole) { _, value in
            guard (1...18).contains(value) else { return }
            loadDraft(for: value)
            onSelectedHole(value)
        }
        .modifier(GolfWatchEndRoundConfirmation(showing: $showingEndConfirmation) {
            endedOnWatch = true
            isPaused = true
            notice = "Watch round ended. Scores remain saved; finish the account round on iPhone."
        })
    }

    private var holeMapPage: some View {
        ScrollView {
            VStack(spacing: 9) {
                header(title: "HOLE MAP")
                roundStateNotice
                courseTitle
                holeIdentity
                VStack(spacing: 7) {
                    Image(systemName: "map.fill").font(.system(size: 27, weight: .light)).foregroundStyle(GolfWatchPremiumPalette.gold)
                    Text("No authorized hole illustration is included in this packet.")
                        .font(.system(size: 11, weight: .medium)).multilineTextAlignment(.center)
                    Text("Hole identity and signed scorecard facts are available. No course geometry is shown.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity, minHeight: 102).padding(10)
                .background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 16))
                scoreEntry.disabled(isPaused || endedOnWatch)
                holeNavigation
                footer("Swipe between Hole Map, Distances and Scorecard")
            }.padding(.horizontal, 10).padding(.vertical, 6)
        }
    }

    private var distancePage: some View {
        ScrollView {
            VStack(spacing: 11) {
                header(title: "DISTANCES")
                roundStateNotice
                courseTitle
                holeIdentity
                VStack(spacing: 4) {
                    Text("REFERENCE YARDAGE").font(.system(size: 9, weight: .bold)).tracking(0.7).foregroundStyle(.secondary)
                    if let facts = currentFacts {
                        HStack(alignment: .firstTextBaseline, spacing: 5) {
                            Text("\(Int(facts.scorecardDistance.rounded()))")
                                .font(.system(size: 42, weight: .medium, design: .serif)).monospacedDigit().foregroundStyle(GolfWatchPremiumPalette.gold)
                            Text(facts.distanceUnit).font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
                        }
                        Text("Published scorecard distance · not live GPS")
                            .font(.system(size: 10)).multilineTextAlignment(.center).foregroundStyle(.secondary)
                    } else {
                        Text("—").font(.system(size: 42, weight: .medium, design: .serif)).foregroundStyle(.secondary)
                        Text("Reference yardage is unavailable for this hole.").font(.system(size: 10)).multilineTextAlignment(.center)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 128).padding(10)
                .background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 18))
                VStack(spacing: 6) {
                    Image(systemName: "location.slash").font(.system(size: 17)).foregroundStyle(GolfWatchPremiumPalette.gold)
                    Text("Live GPS unavailable").font(.system(size: 12, weight: .semibold))
                    Text("This signed course packet contains reference yardage only. No live location or target distances were supplied.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.padding(.horizontal, 8)
                holeNavigation
                footer("GPS distances appear only when a verified live source is available")
            }.padding(.horizontal, 10).padding(.vertical, 6)
        }
    }

    private var scorecardPage: some View {
        ScrollView {
            VStack(spacing: 7) {
                header(title: "SCORECARD")
                roundStateNotice
                Text("18-HOLE SCORECARD").font(.system(size: 11, weight: .bold)).tracking(0.5)
                courseTitle
                HStack(spacing: 6) {
                    totalTile("HOLES", "\(scoresByHole.count)/18")
                    totalTile("STROKES", "\(totalStrokes)")
                    totalTile("PUTTS", totalPutts.map(String.init) ?? "—")
                }
                if let relativeToPar {
                    Text(relativeToPar == 0 ? "Even to par" : "\(relativeToPar > 0 ? "+" : "")\(relativeToPar) to par")
                        .font(.system(size: 11, weight: .semibold, design: .serif)).foregroundStyle(GolfWatchPremiumPalette.gold)
                } else {
                    Text("Score relative to par is unavailable until verified hole scores are recorded.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                HStack { Text("HOLE"); Spacer(); Text("PAR").frame(width: 28); Text("STROKES").frame(width: 44, alignment: .trailing); Text("PUTTS").frame(width: 38, alignment: .trailing) }
                    .font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary).padding(.horizontal, 3)
                ForEach(1...18, id: \.self) { number in
                    let score = scoresByHole[number]
                    let facts = snapshot.holes.first(where: { $0.number == number })
                    Button { selectHole(number); page = .holeMap } label: {
                        HStack {
                            Text(String(format: "%02d", number)).monospacedDigit().frame(width: 28, alignment: .leading)
                            Spacer(minLength: 3)
                            Text(facts.map { String($0.par) } ?? "—").frame(width: 28)
                            Text(score?.strokes.map(String.init) ?? "—").frame(width: 44, alignment: .trailing)
                            Text(score?.putts.map(String.init) ?? "—").frame(width: 38, alignment: .trailing)
                        }
                        .font(.system(size: 11, weight: number == selectedHole ? .bold : .medium, design: .rounded)).monospacedDigit()
                        .foregroundStyle(number == selectedHole ? GolfWatchPremiumPalette.gold : GolfWatchPremiumPalette.cream)
                        .frame(minHeight: 44).padding(.horizontal, 7)
                        .background(number == selectedHole ? GolfWatchPremiumPalette.green.opacity(0.5) : Color.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 9))
                    }.buttonStyle(.plain).accessibilityLabel("Open hole \(number), strokes \(score?.strokes.map(String.init) ?? "not entered"), putts \(score?.putts.map(String.init) ?? "not entered")")
                }
                Button { page = .holeMap } label: { Label("Return to Hole \(String(format: "%02d", selectedHole))", systemImage: "arrow.uturn.backward") }
                    .font(.system(size: 11, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 44).buttonStyle(.borderedProminent).tint(GolfWatchPremiumPalette.green)
                footer("Scores are stored in the encrypted round journal and queued to iPhone when available")
            }.padding(.horizontal, 9).padding(.vertical, 6)
        }
    }

    private var scoreEntry: some View {
        VStack(spacing: 7) {
            HStack(spacing: 8) {
                scoreControl("STROKES", value: draft.strokes, minimum: 0) { draft.strokes = max(0, min(30, draft.strokes + $0)) }
                scoreControl("PUTTS", value: draft.putts) { draft.putts = max(0, min(30, (draft.putts ?? 0) + $0)) }
            }
            scoreControl("PENALTIES", value: draft.penalties) { draft.penalties = max(0, min(30, draft.penalties + $0)) }
            Button { saveAndAdvance(selectedHole) } label: {
                Label(selectedHole == 18 ? "Save Hole 18" : "Save & Next Hole", systemImage: "checkmark.circle.fill")
                    .font(.system(size: 12, weight: .bold)).frame(maxWidth: .infinity, minHeight: 46)
            }.buttonStyle(.borderedProminent).tint(GolfWatchPremiumPalette.green).disabled(draft.strokes < 1 || publicId == nil)
            if !notice.isEmpty { Text(notice).font(.system(size: 9, weight: .medium)).foregroundStyle(GolfWatchPremiumPalette.gold).multilineTextAlignment(.center) }
        }.padding(9).background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 16))
    }

    private var holeIdentity: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(spacing: 1) {
                Text("HOLE").font(.system(size: 8, weight: .bold)).tracking(0.5).foregroundStyle(.secondary)
                Text(String(format: "%02d", selectedHole)).font(.system(size: 35, weight: .medium, design: .serif)).monospacedDigit()
            }
            Rectangle().fill(Color.white.opacity(0.16)).frame(width: 1, height: 34)
            VStack(alignment: .leading, spacing: 3) {
                Text(currentFacts.map { "PAR \($0.par)" } ?? "PAR —").font(.system(size: 11, weight: .semibold))
                Text(currentFacts.map { "\(Int($0.scorecardDistance.rounded())) \($0.distanceUnit) reference" } ?? "Yardage unavailable")
                    .font(.system(size: 9)).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }.padding(.horizontal, 11).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
            .background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 14))
    }

    private var courseTitle: some View {
        VStack(spacing: 2) {
            Text(snapshot.courseName).font(.system(size: 14, weight: .semibold, design: .serif)).multilineTextAlignment(.center).lineLimit(2)
            Text("\(snapshot.teeName) Tee · \(snapshot.holes.count) verified holes")
                .font(.system(size: 9, weight: .medium)).foregroundStyle(.secondary)
        }
    }

    private var holeNavigation: some View {
        HStack(spacing: 10) {
            Button { selectHole(max(1, selectedHole - 1)) } label: { Label("Previous", systemImage: "chevron.left") }
                .frame(minWidth: 78, minHeight: 44)
                .disabled(selectedHole <= 1)
            Spacer()
            Text("\(selectedHole) OF 18").font(.system(size: 9, weight: .bold)).monospacedDigit().foregroundStyle(.secondary)
            Spacer()
            Button { selectHole(min(18, selectedHole + 1)) } label: { Label("Next", systemImage: "chevron.right") }
                .frame(minWidth: 70, minHeight: 44)
                .disabled(selectedHole >= 18)
        }.font(.system(size: 10, weight: .semibold)).buttonStyle(.bordered).tint(GolfWatchPremiumPalette.gold)
    }

    private func header(title: String) -> some View {
        HStack {
            Text("SOULGOLF").font(.system(size: 9, weight: .bold)).tracking(0.9).foregroundStyle(GolfWatchPremiumPalette.gold)
            Spacer()
            Text(title).font(.system(size: 9, weight: .bold)).tracking(0.5).foregroundStyle(.secondary)
            GolfWatchRoundMenu(isPaused: $isPaused, showingEndConfirmation: $showingEndConfirmation, onExit: onSoulWalk)
        }
    }

    private var roundStateNotice: some View {
        Group {
            if endedOnWatch {
                Text("Watch session ended · scores remain saved · finish the account round on iPhone")
                    .font(.system(size: 9, weight: .semibold)).foregroundStyle(GolfWatchPremiumPalette.gold)
                    .multilineTextAlignment(.center)
            } else if isPaused {
                Text("Round paused · scores remain saved")
                    .font(.system(size: 9, weight: .semibold)).foregroundStyle(GolfWatchPremiumPalette.gold)
            }
        }
    }

    private func totalTile(_ title: String, _ value: String) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.system(size: 7, weight: .bold)).tracking(0.4).foregroundStyle(.secondary)
            Text(value).font(.system(size: 15, weight: .semibold, design: .serif)).monospacedDigit().foregroundStyle(GolfWatchPremiumPalette.cream)
        }.frame(maxWidth: .infinity, minHeight: 43).background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 10))
    }

    private func scoreControl(_ title: String, value: Int?, minimum: Int = 0, change: @escaping (Int) -> Void) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.system(size: 8, weight: .bold)).tracking(0.3).foregroundStyle(.secondary)
            HStack(spacing: 4) {
                Button { change(-1) } label: { Image(systemName: "minus").frame(minWidth: 44, minHeight: 44) }.disabled((value ?? minimum) <= minimum)
                Text(value == nil || value == 0 ? "—" : "\(value!)")
                    .font(.system(size: 22, weight: .semibold, design: .serif)).monospacedDigit().frame(minWidth: 30)
                Button { change(1) } label: { Image(systemName: "plus").frame(minWidth: 44, minHeight: 44) }
            }.buttonStyle(.bordered).tint(GolfWatchPremiumPalette.green)
        }.frame(maxWidth: .infinity).padding(3).background(Color.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 11))
    }

    private func footer(_ value: String) -> some View {
        Text(value).font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.top, 2)
    }

    private func selectHole(_ hole: Int) {
        guard (1...18).contains(hole) else { return }
        selectedHole = hole
        onSelectedHole(hole)
    }

    private func saveScore(_ hole: Int) -> Bool {
        guard let publicId, draft.strokes > 0 else { notice = "Enter strokes before saving."; return false }
        do {
            let store = try journal(), all = try store.read(roundId: snapshot.roundId)
            let sequence = (all.filter { $0.sequence % 2 == 1 }.map(\.sequence).max() ?? -1) + 2
            let event = SoulGolfRoundEvent(schemaVersion: 1, id: UUID().uuidString, roundId: snapshot.roundId, publicId: publicId, sequence: sequence, kind: .score, hole: hole, strokes: draft.strokes, putts: draft.putts, puttFeet: [], teeClubId: "", fairway: nil, bunkerShots: 0, penalties: draft.penalties, occurredAt: Int64(Date().timeIntervalSince1970 * 1000))
            try event.validate()
            events = try store.append(event)
            sendToPhone(event)
            notice = "Score saved on this Watch. Sync is queued if the phone is offline."
            return true
        } catch { notice = "Score could not be saved securely. Keep this screen open and try again."; return false }
    }

    private func saveAndAdvance(_ hole: Int) {
        guard saveScore(hole) else { return }
        if hole < 18 { selectHole(hole + 1) }
        else { page = .scorecard; notice = "Hole 18 saved. Review the scorecard to finish the round on iPhone." }
    }

    private func loadEvents() {
        do { events = try journal().read(roundId: snapshot.roundId); loadDraft(for: selectedHole) }
        catch { notice = "Saved score history is unavailable on this Watch." }
    }

    private func loadDraft(for hole: Int) {
        let event = scoresByHole[hole]
        draft = GolfLicensedScorecardDraft(strokes: event?.strokes ?? 0, putts: event?.putts ?? 0, penalties: event?.penalties ?? 0)
    }

    private func journal() throws -> SoulGolfRoundJournal {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
        let member = SoulGolfWatchVault.subject([snapshot.memberScope])
        return try SoulGolfRoundJournal(directory: root, keychainService: "com.soulanova.golf.round.\(member.prefix(32))")
    }

    private func sendToPhone(_ event: SoulGolfRoundEvent) {
        let session = WCSession.default
        guard session.activationState == .activated,
              let bytes = try? JSONEncoder().encode(event), let object = try? JSONSerialization.jsonObject(with: bytes) else { return }
        let payload: [String: Any] = ["type": "soulgolf-round-event-v1", "event": object]
        if session.isReachable {
            session.sendMessage(payload, replyHandler: { reply in
                if reply["accepted"] as? Bool != true { session.transferUserInfo(payload) }
            }, errorHandler: { _ in session.transferUserInfo(payload) })
        } else { session.transferUserInfo(payload) }
    }
    private struct GolfLicensedScorecardDraft {
        var strokes = 0
        var putts: Int? = nil
        var penalties = 0
    }
}

private enum GolfWatchPremiumPalette {
    static let green = Color(red: 18/255, green: 61/255, blue: 50/255)
    static let cream = Color(red: 248/255, green: 245/255, blue: 237/255)
    static let gold = Color(red: 197/255, green: 165/255, blue: 104/255)
    static let panel = Color(red: 0.075, green: 0.12, blue: 0.105)
}

/// Round controls are local Watch-session actions. Ending a Watch session
/// never deletes score events or claims that the account round was completed.
private struct GolfWatchRoundMenu: View {
    @Binding var isPaused: Bool
    @Binding var showingEndConfirmation: Bool
    let onExit: () -> Void
    @State private var expanded = false
    @State private var pendingEndConfirmation = false

    var body: some View {
        Button { expanded = true } label: {
            Image(systemName: "ellipsis.circle")
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Open round controls")
        .sheet(isPresented: $expanded, onDismiss: {
            // Present the destructive confirmation only after the full-width
            // controls sheet is gone; watchOS cannot stack these presentations.
            if pendingEndConfirmation {
                pendingEndConfirmation = false
                showingEndConfirmation = true
            }
        }) {
            GolfWatchRoundControlsSheet(
                isPaused: $isPaused,
                onEnd: { pendingEndConfirmation = true; expanded = false },
                onExit: { expanded = false; onExit() }
            )
        }
    }
}

/// Separate full-width controls avoid compressing labels into the trailing
/// header column. Text uses Dynamic Type and wraps vertically on narrow Watch
/// layouts; scrolling keeps every action reachable at larger accessibility sizes.
private struct GolfWatchRoundControlsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Binding var isPaused: Bool
    let onEnd: () -> Void
    let onExit: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("ROUND CONTROLS")
                    .font(.headline.weight(.bold))
                    .foregroundStyle(GolfWatchPremiumPalette.gold)
                    .frame(maxWidth: .infinity, alignment: .leading)

                actionButton(isPaused ? "Resume Round" : "Pause Round",
                             symbol: isPaused ? "play.fill" : "pause.fill") {
                    isPaused.toggle()
                    dismiss()
                }
                actionButton("End Round", symbol: "flag.checkered", role: .destructive) {
                    onEnd()
                }
                actionButton("Exit SoulGolf", symbol: "xmark.circle") {
                    onExit()
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Color.black)
        .foregroundStyle(GolfWatchPremiumPalette.cream)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder
    private func actionButton(_ title: String, symbol: String, role: ButtonRole? = nil,
                              action: @escaping () -> Void) -> some View {
        Button(role: role, action: action) {
            Label {
                Text(title)
                    .font(.headline.weight(.semibold))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } icon: {
                Image(systemName: symbol).font(.headline.weight(.semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .tint(role == .destructive ? Color.red.opacity(0.8) : GolfWatchPremiumPalette.green)
        .frame(maxWidth: .infinity)
        .accessibilityLabel(title)
    }
}

private struct GolfWatchEndRoundConfirmation: ViewModifier {
    @Binding var showing: Bool
    let onEnd: () -> Void

    func body(content: Content) -> some View {
        content.confirmationDialog("End this Watch round?", isPresented: $showing, titleVisibility: .visible) {
            Button("End Round", role: .destructive, action: onEnd)
            Button("Cancel", role: .cancel) { }
        } message: {
            Text("Your saved scores stay on this Watch. This does not delete scores or complete the account round; finish it on iPhone.")
        }
    }
}

/// Licensed course facts are deliberately absent. The encrypted record binds
/// only the golfer's round identity and selected hole; score events stay in the
/// existing encrypted journal and remain editable while authorization refreshes.
struct GolfLicensedScoreOnlyWatchCard: View {
    enum Page: Int { case holeMap, distances, scorecard }
    let identity: GolfLicensedScoreOnlyIdentity
    let status: String
    let onSelectedHole: (Int) -> Void
    let onSoulWalk: () -> Void
    @State private var page: Page = .holeMap
    @State private var selectedHole: Int
    @State private var events: [SoulGolfRoundEvent] = []
    @State private var strokes = 0
    @State private var putts: Int? = nil
    @State private var penalties = 0
    @State private var notice = ""
    @State private var isPaused = false
    @State private var showingEndConfirmation = false
    @State private var endedOnWatch = false

    init(identity: GolfLicensedScoreOnlyIdentity, status: String, onSelectedHole: @escaping (Int) -> Void, onSoulWalk: @escaping () -> Void) {
        self.identity = identity; self.status = status; self.onSelectedHole = onSelectedHole; self.onSoulWalk = onSoulWalk
        _selectedHole = State(initialValue: identity.selectedHole)
    }
    private var scoresByHole: [Int: SoulGolfRoundEvent] {
        Dictionary(events.filter { $0.kind == .score }.compactMap { event in event.hole.map { ($0, event) } }, uniquingKeysWith: { old, new in old.sequence > new.sequence ? old : new })
    }
    private var totalStrokes: Int { scoresByHole.values.reduce(0) { $0 + ($1.strokes ?? 0) } }
    private var totalPutts: Int? {
        let rows = Array(scoresByHole.values)
        guard !rows.isEmpty, rows.allSatisfy({ $0.putts != nil }) else { return nil }
        return rows.reduce(0) { $0 + ($1.putts ?? 0) }
    }
    private var publicId: String? {
        providerPublicId(fromRoundId: identity.roundId)
    }

    var body: some View {
        TabView(selection: $page) {
            expiredMapPage.tag(Page.holeMap)
            expiredDistancesPage.tag(Page.distances)
            scorecardPage.tag(Page.scorecard)
        }
        .tabViewStyle(.page(indexDisplayMode: .automatic))
        .background(Color.black).foregroundStyle(GolfWatchPremiumPalette.cream)
        .task(id: identity.roundId) { selectedHole = identity.selectedHole; loadEvents() }
        .onChange(of: selectedHole) { _, hole in
            guard (1...18).contains(hole) else { return }
            onSelectedHole(hole)
            loadDraft(for: hole)
        }
        .modifier(GolfWatchEndRoundConfirmation(showing: $showingEndConfirmation) {
            endedOnWatch = true
            isPaused = true
            notice = "Watch round ended. Scores remain saved; finish the account round on iPhone."
        })
    }

    private var expiredMapPage: some View {
        ScrollView {
            VStack(spacing: 9) {
                header(title: "HOLE MAP")
                roundStateNotice
                holeIdentity
                VStack(spacing: 7) {
                    Image(systemName: "map").font(.system(size: 27, weight: .light)).foregroundStyle(GolfWatchPremiumPalette.gold)
                    Text("Course details expired. Your saved round and scores remain on this Watch.")
                        .font(.system(size: 10, weight: .semibold)).multilineTextAlignment(.center)
                    Text("Refresh course access on iPhone to view authorized details.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity, minHeight: 92).padding(9)
                    .background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 15))
                HStack(spacing: 8) {
                    scoreControl("STROKES", value: strokes, minimum: 0) { strokes = max(0, min(30, strokes + $0)); saveCurrentHole() }
                    scoreControl("PUTTS", value: putts) { putts = max(0, min(30, (putts ?? 0) + $0)); saveCurrentHole() }
                }.disabled(isPaused || endedOnWatch)
                scoreControl("PENALTIES", value: penalties) { penalties = max(0, min(30, penalties + $0)); saveCurrentHole() }
                    .disabled(isPaused || endedOnWatch)
                Text("Score changes save on this Watch; sync continues when iPhone is reachable.")
                    .font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                holeNavigation
                if !notice.isEmpty { Text(notice).font(.system(size: 9)).foregroundStyle(GolfWatchPremiumPalette.gold).multilineTextAlignment(.center) }
            }.padding(.horizontal, 9).padding(.vertical, 6)
        }
    }

    private var expiredDistancesPage: some View {
        ScrollView {
            VStack(spacing: 10) {
                header(title: "DISTANCES")
                roundStateNotice
                holeIdentity
                VStack(spacing: 6) {
                    Image(systemName: "location.slash").font(.system(size: 23)).foregroundStyle(GolfWatchPremiumPalette.gold)
                    Text("Distances unavailable").font(.system(size: 12, weight: .semibold))
                    Text("No course distance or live GPS value is available while course access is expired.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity, minHeight: 115).padding(10)
                    .background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 16))
                Text("Your saved scores remain available.").font(.system(size: 10, weight: .medium)).foregroundStyle(GolfWatchPremiumPalette.gold)
                holeNavigation
                footer("Only verified, currently authorized distances can appear here")
            }.padding(.horizontal, 9).padding(.vertical, 6)
        }
    }

    private var scorecardPage: some View {
        ScrollView {
            VStack(spacing: 7) {
                header(title: "SCORECARD")
                roundStateNotice
                Text("SAVED ROUND").font(.system(size: 10, weight: .bold)).tracking(0.5)
                HStack(spacing: 6) {
                    totalTile("HOLES", "\(scoresByHole.count)/18")
                    totalTile("STROKES", "\(totalStrokes)")
                    totalTile("PUTTS", totalPutts.map(String.init) ?? "—")
                }
                HStack { Text("HOLE"); Spacer(); Text("STROKES").frame(width: 48, alignment: .trailing); Text("PUTTS").frame(width: 38, alignment: .trailing) }
                    .font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary).padding(.horizontal, 4)
                ForEach(1...18, id: \.self) { number in
                    let score = scoresByHole[number]
                    Button { select(number); page = .holeMap } label: {
                        HStack {
                            Text(String(format: "%02d", number)).monospacedDigit().frame(width: 28, alignment: .leading)
                            Spacer()
                            Text(score?.strokes.map(String.init) ?? "—").frame(width: 48, alignment: .trailing)
                            Text(score?.putts.map(String.init) ?? "—").frame(width: 38, alignment: .trailing)
                        }.font(.system(size: 11, weight: number == selectedHole ? .bold : .medium, design: .rounded)).monospacedDigit()
                            .foregroundStyle(number == selectedHole ? GolfWatchPremiumPalette.gold : GolfWatchPremiumPalette.cream)
                            .frame(minHeight: 42).padding(.horizontal, 7)
                            .background(number == selectedHole ? GolfWatchPremiumPalette.green.opacity(0.5) : Color.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 9))
                    }.buttonStyle(.plain).accessibilityLabel("Open saved round hole \(number)")
                }
                Button { page = .holeMap } label: { Label("Return to Hole \(String(format: "%02d", selectedHole))", systemImage: "arrow.uturn.backward") }
                    .font(.system(size: 11, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 44).buttonStyle(.borderedProminent).tint(GolfWatchPremiumPalette.green)
            }.padding(.horizontal, 9).padding(.vertical, 6)
        }
    }

    private var holeIdentity: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text("HOLE").font(.system(size: 9, weight: .bold)).foregroundStyle(.secondary)
            Text(String(format: "%02d", selectedHole)).font(.system(size: 36, weight: .medium, design: .serif)).monospacedDigit()
            Text("/ 18").font(.system(size: 11)).foregroundStyle(.secondary)
        }
    }

    private var holeNavigation: some View {
        HStack {
            Button("‹ Previous") { select(max(1, selectedHole - 1)) }.disabled(selectedHole <= 1)
            Spacer()
            Text("\(selectedHole) OF 18").font(.system(size: 8, weight: .bold)).monospacedDigit().foregroundStyle(.secondary)
            Spacer()
            Button("Next ›") { select(min(18, selectedHole + 1)) }.disabled(selectedHole >= 18)
        }.font(.system(size: 10, weight: .semibold)).buttonStyle(.bordered).tint(GolfWatchPremiumPalette.gold)
    }

    private var roundStateNotice: some View {
        Group {
            if endedOnWatch {
                Text("Watch session ended · scores remain saved · finish the account round on iPhone")
                    .font(.system(size: 8, weight: .semibold)).foregroundStyle(GolfWatchPremiumPalette.gold).multilineTextAlignment(.center)
            } else if isPaused {
                Text("Round paused · scores remain saved")
                    .font(.system(size: 9, weight: .semibold)).foregroundStyle(GolfWatchPremiumPalette.gold)
            }
        }
    }

    private func header(title: String) -> some View {
        HStack {
            Text("SOULGOLF").font(.system(size: 9, weight: .bold)).tracking(0.9).foregroundStyle(GolfWatchPremiumPalette.gold)
            Spacer()
            Text(title).font(.system(size: 9, weight: .bold)).tracking(0.5).foregroundStyle(.secondary)
            GolfWatchRoundMenu(isPaused: $isPaused, showingEndConfirmation: $showingEndConfirmation, onExit: onSoulWalk)
        }
    }

    private func totalTile(_ title: String, _ value: String) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.system(size: 7, weight: .bold)).tracking(0.4).foregroundStyle(.secondary)
            Text(value).font(.system(size: 15, weight: .semibold, design: .serif)).monospacedDigit().foregroundStyle(GolfWatchPremiumPalette.cream)
        }.frame(maxWidth: .infinity, minHeight: 43).background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 10))
    }

    private func footer(_ value: String) -> some View {
        Text(value).font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.top, 2)
    }

    private func select(_ hole: Int) { guard (1...18).contains(hole) else { return }; selectedHole = hole; onSelectedHole(hole) }
    private func loadEvents() {
        do { events = try journal().read(roundId: identity.roundId); loadDraft(for: selectedHole) }
        catch { notice = "Saved scores could not be read from the encrypted journal." }
    }
    private func loadDraft(for hole: Int) {
        let event = scoresByHole[hole]; strokes = event?.strokes ?? 0; putts = event?.putts; penalties = event?.penalties ?? 0
    }
    private func saveCurrentHole() {
        guard let publicId, strokes > 0 else { notice = "Enter strokes before saving."; return }
        do {
            let store = try journal(), all = try store.read(roundId: identity.roundId)
            let sequence = (all.filter { $0.sequence % 2 == 1 }.map(\.sequence).max() ?? -1) + 2
            let event = SoulGolfRoundEvent(schemaVersion: 1, id: UUID().uuidString, roundId: identity.roundId, publicId: publicId, sequence: sequence, kind: .score, hole: selectedHole, strokes: strokes, putts: putts, puttFeet: [], teeClubId: "", fairway: nil, bunkerShots: 0, penalties: penalties, occurredAt: Int64(Date().timeIntervalSince1970 * 1000))
            try event.validate(); events = try store.append(event); sendToPhone(event); notice = "Score saved on this Watch; sync will continue when iPhone is reachable."
        } catch { notice = "Score could not be saved securely. Your previous saved scores are unchanged." }
    }
    private func journal() throws -> SoulGolfRoundJournal {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
        let member = SoulGolfWatchVault.subject([identity.memberScope])
        return try SoulGolfRoundJournal(directory: root, keychainService: "com.soulanova.golf.round.\(member.prefix(32))")
    }
    private func sendToPhone(_ event: SoulGolfRoundEvent) {
        let session = WCSession.default
        guard session.activationState == .activated, let bytes = try? JSONEncoder().encode(event), let object = try? JSONSerialization.jsonObject(with: bytes) else { return }
        let payload: [String: Any] = ["type": "soulgolf-round-event-v1", "event": object]
        if session.isReachable { session.sendMessage(payload, replyHandler: { reply in if reply["accepted"] as? Bool != true { session.transferUserInfo(payload) } }, errorHandler: { _ in session.transferUserInfo(payload) }) }
        else { session.transferUserInfo(payload) }
    }
    private func scoreControl(_ label: String, value: Int?, minimum: Int = 0, change: @escaping (Int) -> Void) -> some View {
        VStack(spacing: 2) {
            Text(label).font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary)
            HStack(spacing: 4) {
                Button { change(-1) } label: { Image(systemName: "minus").frame(minWidth: 44, minHeight: 44) }.disabled((value ?? minimum) <= minimum)
                Text(value == nil || value == 0 ? "—" : "\(value!)").font(.system(size: 21, weight: .semibold, design: .serif)).monospacedDigit().frame(minWidth: 26)
                Button { change(1) } label: { Image(systemName: "plus").frame(minWidth: 44, minHeight: 44) }
            }.buttonStyle(.bordered).tint(GolfWatchPremiumPalette.green)
        }.frame(maxWidth: .infinity).padding(3).background(GolfWatchPremiumPalette.panel, in: RoundedRectangle(cornerRadius: 12))
    }
}

extension SoulWalkWorkout: HKLiveWorkoutBuilderDelegate {
    nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {
        Task { @MainActor [weak self] in
            guard let self, self.builder === workoutBuilder else { return }
            self.seconds = Int(workoutBuilder.elapsedTime)
            self.updateMetrics()
        }
    }
    nonisolated func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        Task { @MainActor [weak self] in
            guard let self, self.builder === workoutBuilder else { return }
            self.updateMetrics()
        }
    }
}

final class SoulWalkApplicationDelegate: NSObject, WKApplicationDelegate {
    func applicationDidBecomeActive() {
        Task { @MainActor in
            SoulWalkWatchConnectivity.shared.updateAppForeground(true, source: "watchkit-did-become-active")
        }
    }

    func applicationWillResignActive() {
        Task { @MainActor in
            SoulWalkWatchConnectivity.shared.updateAppForeground(false, source: "watchkit-will-resign-active")
        }
    }

    func applicationDidEnterBackground() {
        Task { @MainActor in
            SoulWalkWatchConnectivity.shared.updateAppForeground(false, source: "watchkit-did-enter-background")
        }
    }

    func handleActiveWorkoutRecovery() {
        Task { @MainActor in await SoulWalkWorkout.shared.recoverIfNeeded() }
    }

    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        guard [.walking, .running].contains(workoutConfiguration.activityType) else { return }
        Task { @MainActor in
            await SoulWalkWorkout.shared.start(origin: "iphone", configuration: workoutConfiguration, requireMirroring: true)
        }
    }
}

// BEGIN SOURCE-RENDERED WATCH PRESENTATION
// Stateless views shared with the local macOS SwiftUI screenshot renderer. No connectivity or workout side effects.
enum SoulWatchStyle {
    static let accent=Color(red:0.30,green:0.83,blue:0.69)
    static let controlRadius:CGFloat=14
    static let minimumTouch:CGFloat=46
}
struct GolfScorecardV2WatchCard: View {
    let snapshot: GolfScorecardV2Snapshot
    let status: String
    let onSoulWalk: () -> Void
    var body: some View {
        VStack(spacing: 8) {
            Text("SOULGOLF").font(.system(size: 13, weight: .bold)).tracking(1)
            Text(snapshot.courseName).font(.system(size: 16, weight: .semibold, design: .serif)).multilineTextAlignment(.center).lineLimit(2)
            Text(snapshot.teeName + " Tee").font(.system(size: 11)).foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                VStack { Text("HOLE").font(.system(size: 9)); Text(String(format: "%02d", snapshot.holeNumber)).font(.system(size: 34, weight: .semibold, design: .serif)).monospacedDigit() }
                VStack { Text("PAR").font(.system(size: 9)); Text("\(snapshot.par)").font(.system(size: 21, weight: .medium, design: .serif)) }
            }
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(String(format: "%.0f", snapshot.scorecardDistance)).font(.system(size: 36, weight: .medium, design: .serif)).monospacedDigit()
                Text(snapshot.distanceUnit).font(.system(size: 11)).foregroundStyle(.secondary)
            }
            Text("Scorecard distance · not live GPS").font(.system(size: 9)).foregroundStyle(.orange)
            Text(status).font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
            SoulWatchModePicker(golfSelected: true, onGolf: {}, onWalk: onSoulWalk)
        }.padding(.horizontal, 10).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black).foregroundStyle(Color(red:248/255,green:245/255,blue:237/255))
    }
}


/// Full 18-hole preview assembled only from the existing synthetic fixture messages.
/// The receiver keeps these rows in memory and never treats them as provider data.
private enum GolfSyntheticPalette {
    static let green = Color(red: 18/255, green: 61/255, blue: 50/255)
    static let gold = Color(red: 197/255, green: 165/255, blue: 104/255)
    static let ivory = Color(red: 248/255, green: 245/255, blue: 237/255)
}

struct GolfSyntheticScorecardV2WatchCard: View {
    enum Page: Int { case holeMap, distances, scorecard }
    let snapshots: [GolfScorecardV2Snapshot]
    let status: String
    let progress: GolfSyntheticScorecardProgress
    let onProgressChange: (GolfSyntheticScorecardProgress) -> Void
    let onSoulWalk: () -> Void
    @State private var page: Page = .holeMap
    @State private var selectedHole: Int
    @State private var strokes: [Int: Int]
    @State private var putts: [Int: Int]
    @State private var penalties: [Int: Int]
    @State private var finished: Bool
    @State private var isPaused = false
    @State private var showingEndConfirmation = false
    @State private var endedOnWatch = false

    init(snapshots: [GolfScorecardV2Snapshot], status: String, progress: GolfSyntheticScorecardProgress,
         onProgressChange: @escaping (GolfSyntheticScorecardProgress) -> Void, onSoulWalk: @escaping () -> Void) {
        self.snapshots=snapshots;self.status=status;self.progress=progress;self.onProgressChange=onProgressChange;self.onSoulWalk=onSoulWalk
        _selectedHole=State(initialValue:progress.selectedHole);_strokes=State(initialValue:progress.strokes)
        _putts=State(initialValue:progress.putts);_penalties=State(initialValue:progress.penalties);_finished=State(initialValue:progress.finished)
    }
    private var rows: [GolfScorecardV2Snapshot] { snapshots.sorted { $0.holeNumber < $1.holeNumber } }
    private var current: GolfScorecardV2Snapshot? { rows.first { $0.holeNumber == selectedHole } }
    private var totalStrokes: Int { strokes.values.reduce(0, +) }
    private var totalPutts: Int? {
        guard !strokes.isEmpty, strokes.keys.allSatisfy({ putts[$0] != nil }) else { return nil }
        return strokes.keys.reduce(0) { $0 + (putts[$1] ?? 0) }
    }
    private var relativeToPar: Int? {
        let scored = rows.filter { (strokes[$0.holeNumber] ?? 0) > 0 }
        return scored.isEmpty ? nil : scored.reduce(0) { $0 + (strokes[$1.holeNumber] ?? 0) - $1.par }
    }

    var body: some View {
        TabView(selection: $page) {
            holeMapPage.tag(Page.holeMap)
            distancesPage.tag(Page.distances)
            scorecardPage.tag(Page.scorecard)
        }
        .tabViewStyle(.page(indexDisplayMode: .automatic))
        .background(Color.black).foregroundStyle(GolfSyntheticPalette.ivory)
        .onChange(of: rows.map(\.messageId)) { _, _ in if !rows.contains(where: { $0.holeNumber == selectedHole }) { selectHole(rows.first?.holeNumber ?? 1) } }
        .onChange(of: progress) { _, value in
            if selectedHole != value.selectedHole { selectedHole=value.selectedHole }
            if strokes != value.strokes { strokes=value.strokes }
            if putts != value.putts { putts=value.putts }
            if penalties != value.penalties { penalties=value.penalties }
            if finished != value.finished { finished=value.finished }
        }
        .modifier(GolfWatchEndRoundConfirmation(showing: $showingEndConfirmation) {
            endedOnWatch = true
            finished = true
            isPaused = true
            publishProgress()
        })
    }

    private var holeMapPage: some View {
        ScrollView {
            VStack(spacing: 7) {
                header(title: "HOLE MAP")
                roundStateNotice
                if let first = rows.first {
                    Text(first.courseName).font(.system(size: 13, weight: .semibold, design: .serif)).lineLimit(1)
                    Text(first.teeName + " Tee · fictional scorecard").font(.system(size: 8)).foregroundStyle(.secondary)
                }
                holeIdentity
                VStack(spacing: 4) {
                    Image(systemName: "map").font(.system(size: 23, weight: .light)).foregroundStyle(GolfSyntheticPalette.gold)
                    Text("No course illustration is included in this fictional fixture.")
                        .font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity, minHeight: 62).padding(7)
                    .background(GolfSyntheticPalette.green.opacity(0.28), in: RoundedRectangle(cornerRadius: 12))
                if let current {
                    HStack(spacing: 18) {
                        VStack(spacing: 1) { Text("PAR").font(.system(size: 7)); Text("\(current.par)").font(.system(size: 17, weight: .medium, design: .serif)) }
                        VStack(spacing: 1) { Text("CARD").font(.system(size: 7)); Text("\(Int(current.scorecardDistance.rounded())) yd").font(.system(size: 17, weight: .medium, design: .serif)).monospacedDigit() }
                    }
                    Text("Fictional reference values · not live GPS").font(.system(size: 7)).foregroundStyle(.orange)
                    HStack(spacing: 8) {
                        scoreControl("STROKES", value: strokes[current.holeNumber] ?? 0, minimum: 1) { adjustScore("strokes", hole: current.holeNumber, change: $0) }
                        scoreControl("PUTTS", value: putts[current.holeNumber] ?? 0) { adjustScore("putts", hole: current.holeNumber, change: $0) }
                    }.disabled(isPaused || endedOnWatch || finished)
                    scoreControl("PENALTIES", value: penalties[current.holeNumber] ?? 0) { adjustScore("penalties", hole: current.holeNumber, change: $0) }
                        .disabled(isPaused || endedOnWatch || finished)
                } else { Text("Waiting for the complete fictional scorecard.").font(.caption) }
                holeNavigation
                Text("FICTIONAL TEST DATA · NOT A REAL COURSE OR GPS").font(.system(size: 7, weight: .semibold)).foregroundStyle(.orange)
            }.padding(.horizontal, 8).padding(.vertical, 5)
        }
    }

    private var distancesPage: some View {
        ScrollView {
            VStack(spacing: 9) {
                header(title: "DISTANCES")
                roundStateNotice
                holeIdentity
                if let current {
                    VStack(spacing: 4) {
                        Text("REFERENCE DISTANCE").font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary)
                        Text("\(Int(current.scorecardDistance.rounded()))")
                            .font(.system(size: 40, weight: .medium, design: .serif)).monospacedDigit().foregroundStyle(GolfSyntheticPalette.gold)
                        Text(current.distanceUnit).font(.system(size: 11, weight: .semibold)).foregroundStyle(.secondary)
                        Text("Fictional scorecard value · not live GPS")
                            .font(.system(size: 8)).foregroundStyle(.orange).multilineTextAlignment(.center)
                    }.frame(maxWidth: .infinity, minHeight: 112).padding(9)
                        .background(GolfSyntheticPalette.green.opacity(0.28), in: RoundedRectangle(cornerRadius: 14))
                } else { Text("No distance available.").font(.caption) }
                VStack(spacing: 5) {
                    Image(systemName: "location.slash").foregroundStyle(GolfSyntheticPalette.gold)
                    Text("Live GPS unavailable").font(.system(size: 11, weight: .semibold))
                    Text("This test fixture contains no live location or target distances.").font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                holeNavigation
                Text("Fictional fixture only · never used as real course data").font(.system(size: 7)).foregroundStyle(.orange)
            }.padding(.horizontal, 8).padding(.vertical, 6)
        }
    }

    private var scorecardPage: some View {
        ScrollView {
            VStack(spacing: 7) {
                header(title: "SCORECARD")
                roundStateNotice
                HStack(spacing: 5) { summary("HOLES", "\(strokes.count)/18"); summary("STROKES", "\(totalStrokes)"); summary("PUTTS", totalPutts.map(String.init) ?? "—") }
                if let relativeToPar { Text(relativeToPar > 0 ? "+\(relativeToPar) to par · fictional" : "\(relativeToPar) to par · fictional").font(.system(size: 9)).foregroundStyle(GolfSyntheticPalette.gold) }
                HStack { Text("HOLE"); Spacer(); Text("PAR").frame(width: 28); Text("STROKES").frame(width: 44, alignment: .trailing); Text("PUTTS").frame(width: 38, alignment: .trailing) }
                    .font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary).padding(.horizontal, 3)
                ForEach(rows, id: \.messageId) { row in
                    Button { selectHole(row.holeNumber); page = .holeMap } label: {
                        HStack {
                            Text(String(format: "%02d", row.holeNumber)).monospacedDigit().frame(width: 28, alignment: .leading)
                            Spacer(minLength: 3)
                            Text(String(row.par)).frame(width: 28)
                            Text(strokes[row.holeNumber].map(String.init) ?? "—").frame(width: 44, alignment: .trailing)
                            Text(putts[row.holeNumber].map(String.init) ?? "—").frame(width: 38, alignment: .trailing)
                        }.font(.system(size: 10, weight: row.holeNumber == selectedHole ? .bold : .medium, design: .rounded)).monospacedDigit()
                            .foregroundStyle(row.holeNumber == selectedHole ? GolfSyntheticPalette.gold : GolfSyntheticPalette.ivory)
                            .frame(minHeight: 40).padding(.horizontal, 6)
                    }.buttonStyle(.plain).accessibilityLabel("Open fictional hole \(row.holeNumber)")
                }
                Button { page = .holeMap; if selectedHole == 18 && !finished { finished = true; publishProgress() } } label: {
                    Label(finished ? "Round Complete" : "Return to Hole \(String(format: "%02d", selectedHole))", systemImage: finished ? "checkmark.circle" : "arrow.uturn.backward")
                }.font(.system(size: 10, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 44).buttonStyle(.borderedProminent).tint(GolfSyntheticPalette.green)
                Text("Synthetic fixture · not licensed course data").font(.system(size: 7)).foregroundStyle(.orange)
            }.padding(.horizontal, 8).padding(.vertical, 6)
        }
    }

    private var holeIdentity: some View {
        HStack(spacing: 5) { Text("HOLE").font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary); Text(String(format: "%02d", selectedHole)).font(.system(size: 30, weight: .medium, design: .serif)).monospacedDigit(); Text("/ 18").font(.system(size: 10)).foregroundStyle(.secondary) }
    }
    private var holeNavigation: some View {
        HStack {
            Button("‹ Previous") { selectHole(max(1, selectedHole - 1)) }.disabled(selectedHole <= 1)
            Spacer(); Text("\(selectedHole) OF 18").font(.system(size: 8, weight: .bold)).monospacedDigit().foregroundStyle(.secondary); Spacer()
            Button("Next ›") { selectHole(min(18, selectedHole + 1)) }.disabled(selectedHole >= 18)
        }.font(.system(size: 10, weight: .semibold)).buttonStyle(.bordered).tint(GolfSyntheticPalette.gold)
    }
    private var roundStateNotice: some View {
        Group {
            if endedOnWatch { Text("Watch session ended · scores remain saved · finish on iPhone").font(.system(size: 8, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold).multilineTextAlignment(.center) }
            else if isPaused { Text("Round paused · scores remain saved").font(.system(size: 8, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold) }
            else if finished { Text("Fictional round complete · \(strokes.count) holes · \(totalStrokes) strokes").font(.system(size: 8)).foregroundStyle(GolfSyntheticPalette.gold) }
        }
    }
    private func header(title: String) -> some View {
        HStack { Text("SOULGOLF").font(.system(size: 10, weight: .bold)).tracking(0.7); Spacer(); Text("FICTIONAL TEST").font(.system(size: 7, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold); GolfWatchRoundMenu(isPaused: $isPaused, showingEndConfirmation: $showingEndConfirmation, onExit: onSoulWalk) }
    }
    private func selectHole(_ hole: Int) { guard (1...18).contains(hole) else { return }; selectedHole=hole; publishProgress(selectedHole:hole) }
    private func adjustScore(_ field: String, hole: Int, change: Int) {
        switch field { case "strokes": strokes[hole]=max(1,(strokes[hole] ?? 0)+change); case "putts": putts[hole]=max(0,(putts[hole] ?? 0)+change); default: penalties[hole]=max(0,(penalties[hole] ?? 0)+change) }
        publishProgress()
    }
    private func publishProgress(selectedHole: Int? = nil) {
        onProgressChange(GolfSyntheticScorecardProgress(selectedHole:selectedHole ?? self.selectedHole,strokes:strokes,putts:putts,penalties:penalties,finished:finished))
    }
    private func scoreControl(_ label: String, value: Int, minimum: Int = 0, change: @escaping (Int) -> Void) -> some View {
        VStack(spacing: 2) {
            Text(label).font(.system(size: 7, weight: .bold)).foregroundStyle(.secondary)
            HStack(spacing: 5) {
                Button { change(-1) } label: { Image(systemName: "minus").frame(width: 30, height: 36) }.disabled(value <= minimum)
                Text(value == 0 ? "—" : "\(value)").font(.system(size: 20, weight: .semibold, design: .serif)).monospacedDigit().frame(minWidth: 20)
                Button { change(1) } label: { Image(systemName: "plus").frame(width: 30, height: 36) }
            }.buttonStyle(.bordered).tint(GolfSyntheticPalette.green)
        }.frame(maxWidth: .infinity).padding(4).background(GolfSyntheticPalette.green.opacity(0.45), in: RoundedRectangle(cornerRadius: 10))
    }
    private func summary(_ title: String, _ value: String) -> some View {
        VStack(spacing: 2) { Text(title).font(.system(size: 7, weight: .bold)).foregroundStyle(.secondary); Text(value).font(.system(size: 13, weight: .semibold, design: .serif)).monospacedDigit() }
            .frame(maxWidth: .infinity, minHeight: 38).background(GolfSyntheticPalette.green.opacity(0.3), in: RoundedRectangle(cornerRadius: 9))
    }
}

/// A permission-free score-only resume view. It intentionally presents no
/// expired course name, par, yardage, geometry, or other course facts.
struct GolfSyntheticScoreOnlyWatchCard: View {
    enum Page: Int { case holeMap, distances, scorecard }
    let progress: GolfSyntheticScorecardProgress
    let status: String
    let onProgressChange: (GolfSyntheticScorecardProgress) -> Void
    let onSoulWalk: () -> Void
    @State private var page: Page = .holeMap
    @State private var selectedHole: Int
    @State private var strokes: [Int: Int]
    @State private var putts: [Int: Int]
    @State private var penalties: [Int: Int]
    @State private var finished: Bool
    @State private var isPaused = false
    @State private var showingEndConfirmation = false
    @State private var endedOnWatch = false

    init(progress: GolfSyntheticScorecardProgress, status: String,
         onProgressChange: @escaping (GolfSyntheticScorecardProgress) -> Void, onSoulWalk: @escaping () -> Void) {
        self.progress = progress; self.status = status; self.onProgressChange = onProgressChange; self.onSoulWalk = onSoulWalk
        _selectedHole = State(initialValue: progress.selectedHole); _strokes = State(initialValue: progress.strokes)
        _putts = State(initialValue: progress.putts); _penalties = State(initialValue: progress.penalties)
        _finished = State(initialValue: progress.finished)
    }
    private var totalStrokes: Int { strokes.values.reduce(0, +) }
    private var totalPutts: Int? {
        guard !strokes.isEmpty, strokes.keys.allSatisfy({ putts[$0] != nil }) else { return nil }
        return strokes.keys.reduce(0) { $0 + (putts[$1] ?? 0) }
    }

    var body: some View {
        TabView(selection: $page) {
            holeMapPage.tag(Page.holeMap)
            distancesPage.tag(Page.distances)
            scorecardPage.tag(Page.scorecard)
        }
        .tabViewStyle(.page(indexDisplayMode: .automatic))
        .background(Color.black).foregroundStyle(GolfSyntheticPalette.ivory)
        .onChange(of: progress) { _, value in
            if selectedHole != value.selectedHole { selectedHole = value.selectedHole }
            if strokes != value.strokes { strokes = value.strokes }
            if putts != value.putts { putts = value.putts }
            if penalties != value.penalties { penalties = value.penalties }
            if finished != value.finished { finished = value.finished }
        }
        .modifier(GolfWatchEndRoundConfirmation(showing: $showingEndConfirmation) {
            endedOnWatch = true
            finished = true
            isPaused = true
            publish()
        })
    }

    private var holeMapPage: some View {
        ScrollView {
            VStack(spacing: 8) {
                header(title: "HOLE MAP")
                roundStateNotice
                Text("Saved round scores").font(.system(size: 15, weight: .semibold, design: .serif))
                Text("Course details expired · scores kept on this Watch")
                    .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                holeIdentity
                VStack(spacing: 5) {
                    Image(systemName: "map").font(.system(size: 25, weight: .light)).foregroundStyle(GolfSyntheticPalette.gold)
                    Text("Course map unavailable until authorized details are refreshed.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity, minHeight: 76).padding(8)
                    .background(GolfSyntheticPalette.green.opacity(0.28), in: RoundedRectangle(cornerRadius: 14))
                HStack(spacing: 8) {
                    scoreControl("STROKES", value: strokes[selectedHole] ?? 0, minimum: 1) { adjust("strokes", change: $0) }
                    scoreControl("PUTTS", value: putts[selectedHole] ?? 0) { adjust("putts", change: $0) }
                }.disabled(isPaused || endedOnWatch || finished)
                scoreControl("PENALTIES", value: penalties[selectedHole] ?? 0) { adjust("penalties", change: $0) }
                    .disabled(isPaused || endedOnWatch || finished)
                Text("Scores remain available while course details refresh.")
                    .font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                holeNavigation
            }.padding(.horizontal, 8).padding(.vertical, 6)
        }
    }

    private var distancesPage: some View {
        ScrollView {
            VStack(spacing: 9) {
                header(title: "DISTANCES")
                roundStateNotice
                holeIdentity
                VStack(spacing: 6) {
                    Image(systemName: "location.slash").font(.system(size: 22)).foregroundStyle(GolfSyntheticPalette.gold)
                    Text("Distances unavailable").font(.system(size: 12, weight: .semibold))
                    Text("Expired course details and live GPS values are not shown. No distance is inferred.")
                        .font(.system(size: 9)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity, minHeight: 108).padding(9)
                    .background(GolfSyntheticPalette.green.opacity(0.28), in: RoundedRectangle(cornerRadius: 14))
                Text("(strokes.count) holes scored · (totalStrokes) strokes")
                    .font(.system(size: 10, weight: .medium)).foregroundStyle(GolfSyntheticPalette.gold)
                holeNavigation
            }.padding(.horizontal, 8).padding(.vertical, 6)
        }
    }

    private var scorecardPage: some View {
        ScrollView {
            VStack(spacing: 7) {
                header(title: "SCORECARD")
                roundStateNotice
                HStack(spacing: 5) {
                    summary("HOLES", "\(strokes.count)/18")
                    summary("STROKES", "\(totalStrokes)")
                    summary("PUTTS", totalPutts.map(String.init) ?? "—")
                }
                HStack { Text("HOLE"); Spacer(); Text("STROKES").frame(width: 48, alignment: .trailing); Text("PUTTS").frame(width: 38, alignment: .trailing) }
                    .font(.system(size: 8, weight: .bold)).foregroundStyle(.secondary).padding(.horizontal, 4)
                ForEach(1...18, id: \.self) { hole in
                    Button { select(hole); page = .holeMap } label: {
                        HStack {
                            Text(String(format: "%02d", hole)).monospacedDigit().frame(width: 28, alignment: .leading)
                            Spacer()
                            Text(strokes[hole].map(String.init) ?? "—").frame(width: 48, alignment: .trailing)
                            Text(putts[hole].map(String.init) ?? "—").frame(width: 38, alignment: .trailing)
                        }.font(.system(size: 11, weight: hole == selectedHole ? .bold : .medium, design: .rounded)).monospacedDigit()
                            .foregroundStyle(hole == selectedHole ? GolfSyntheticPalette.gold : GolfSyntheticPalette.ivory)
                            .frame(minHeight: 42).padding(.horizontal, 7)
                            .background(hole == selectedHole ? GolfSyntheticPalette.green.opacity(0.55) : Color.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 9))
                    }.buttonStyle(.plain).accessibilityLabel("Open saved round hole \(hole)")
                }
                Text("Course details expired · scores kept on this Watch")
                    .font(.system(size: 8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.padding(.horizontal, 8).padding(.vertical, 6)
        }
    }

    private var holeIdentity: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text("HOLE").font(.system(size: 9, weight: .bold)).foregroundStyle(.secondary)
            Text(String(format: "%02d", selectedHole)).font(.system(size: 34, weight: .medium, design: .serif)).monospacedDigit()
            Text("/ 18").font(.system(size: 11)).foregroundStyle(.secondary)
        }
    }
    private var holeNavigation: some View {
        HStack {
            Button("‹ Previous") { select(max(1, selectedHole - 1)) }.disabled(selectedHole <= 1)
            Spacer()
            Text("\(selectedHole) OF 18").font(.system(size: 8, weight: .bold)).monospacedDigit().foregroundStyle(.secondary)
            Spacer()
            Button("Next ›") { select(min(18, selectedHole + 1)) }.disabled(selectedHole >= 18)
        }.font(.system(size: 10, weight: .semibold)).buttonStyle(.bordered).tint(GolfSyntheticPalette.gold)
    }
    private var roundStateNotice: some View {
        Group {
            if endedOnWatch { Text("Watch session ended · scores remain saved · finish on iPhone").font(.system(size: 8, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold).multilineTextAlignment(.center) }
            else if isPaused { Text("Round paused · scores remain saved").font(.system(size: 9, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold) }
            else if finished { Text("Fictional round complete · \(strokes.count) holes · \(totalStrokes) strokes").font(.system(size: 8)).foregroundStyle(GolfSyntheticPalette.gold) }
        }
    }
    private func header(title: String) -> some View {
        HStack {
            Text("SOULGOLF").font(.system(size: 10, weight: .bold)).tracking(0.7)
            Spacer()
            Text("FICTIONAL TEST").font(.system(size: 7, weight: .semibold)).foregroundStyle(GolfSyntheticPalette.gold)
            GolfWatchRoundMenu(isPaused: $isPaused, showingEndConfirmation: $showingEndConfirmation, onExit: onSoulWalk)
        }
    }
    private func select(_ hole: Int) {
        guard (1...18).contains(hole) else { return }
        selectedHole = hole
        publish(selectedHole: hole)
    }
    private func adjust(_ field: String, change: Int) {
        switch field {
        case "strokes": strokes[selectedHole] = max(1, (strokes[selectedHole] ?? 0) + change)
        case "putts": putts[selectedHole] = max(0, (putts[selectedHole] ?? 0) + change)
        default: penalties[selectedHole] = max(0, (penalties[selectedHole] ?? 0) + change)
        }
        publish()
    }
    private func publish(selectedHole: Int? = nil) {
        onProgressChange(GolfSyntheticScorecardProgress(selectedHole: selectedHole ?? self.selectedHole,
            strokes: strokes, putts: putts, penalties: penalties, finished: finished))
    }
    private func scoreControl(_ label: String, value: Int, minimum: Int = 0, change: @escaping (Int) -> Void) -> some View {
        VStack(spacing: 2) {
            Text(label).font(.system(size: 7, weight: .bold)).foregroundStyle(.secondary)
            HStack(spacing: 5) {
                Button { change(-1) } label: { Image(systemName: "minus").frame(width: 30, height: 36) }.disabled(value <= minimum)
                Text(value == 0 ? "—" : "\(value)").font(.system(size: 20, weight: .semibold, design: .serif)).monospacedDigit().frame(minWidth: 20)
                Button { change(1) } label: { Image(systemName: "plus").frame(width: 30, height: 36) }
            }.buttonStyle(.bordered).tint(GolfSyntheticPalette.green)
        }.frame(maxWidth: .infinity).padding(4).background(GolfSyntheticPalette.green.opacity(0.45), in: RoundedRectangle(cornerRadius: 10))
    }
    private func summary(_ title: String, _ value: String) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.system(size: 7, weight: .bold)).foregroundStyle(.secondary)
            Text(value).font(.system(size: 14, weight: .semibold, design: .serif)).monospacedDigit()
        }.frame(maxWidth: .infinity, minHeight: 40).background(GolfSyntheticPalette.green.opacity(0.28), in: RoundedRectangle(cornerRadius: 10))
    }
}

struct GolfWatchDashboardContent: View {
    let display: GolfWatchPresentation
    var v2AuthorizationStatus: String = "Awaiting recipient-bound Watch authorization."
    var miniature: GolfMiniature? = nil
    let onSoulWalk: () -> Void
    let onDetails: () -> Void
    private let accent = Color(red:197/255,green:165/255,blue:104/255)
    var body: some View {
        VStack(spacing: 0) {
            brand.padding(.horizontal, 10)
            ScrollView {
            VStack(spacing: 6) {
                if let hole = display.hole {
                    if let round = display.round {
                        Text(round.courseName).font(.system(size: 11, weight: .semibold)).lineLimit(2)
                        if let par = round.par { Text("Par \(par)").font(.system(size: 10)).foregroundStyle(.secondary) }
                    }
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Text("HOLE").font(.system(size: 9, weight: .medium)).foregroundStyle(.secondary)
                                Text(String(format: "%02d", hole)).font(.system(size: 32, weight: .semibold, design: .serif)).monospacedDigit()
                            }
                            if let distance = display.distance {
                                HStack(alignment: .firstTextBaseline, spacing: 3) {
                                    Text(String(format: "%.0f", distance)).font(.system(size: 40, weight: .medium, design: .serif)).monospacedDigit().minimumScaleFactor(0.65).lineLimit(1)
                                    Text("yd").font(.system(size: 12)).foregroundStyle(.secondary)
                                }
                            } else if let reference = display.round?.referenceYardage {
                                HStack(alignment: .firstTextBaseline, spacing: 3) {
                                    Text(String(format: "%.0f", reference)).font(.system(size: 37, weight: .medium, design: .serif)).monospacedDigit()
                                    Text(display.round?.referenceUnit == "source" ? "source units" : "yd").font(.system(size: 10)).foregroundStyle(.secondary)
                                }
                                Text("Scorecard reference · not live").font(.system(size: 9)).foregroundStyle(.orange)
                            } else {
                                Text("Choose a target on your iPhone.").font(.system(size: 12))
                            }
                            Text(display.sourceLabel).font(.system(size: 8, weight: .bold)).foregroundStyle(.orange)
                        }.frame(maxWidth: .infinity, alignment: .leading)
                        GolfMiniHoleGraphic(display: display, geometry: miniature).frame(width: 59, height: 91)
                    }
                    Text(display.distanceContext).font(.system(size: 10)).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
                    if display.round != nil && !display.fresh { Text(display.reachable ? "Round active · observation stale" : "Round active · iPhone disconnected").font(.system(size: 9)).foregroundStyle(.orange) }
                    if display.source == "OSM_PREVIEW" { Text("© OpenStreetMap contributors").font(.system(size: 8)).foregroundStyle(.secondary) }
                } else {
                    Image(systemName: "flag.circle").font(.system(size: 30, weight: .light)).foregroundStyle(accent)
                    Text(display.roundActive ? "Round active" : "Ready for your round").font(.system(size: 16, weight: .semibold)).multilineTextAlignment(.center)
                    Text(display.roundActive ? "Permitted details expired. End Round on iPhone; no automatic redownload." : v2AuthorizationStatus).font(.system(size: 12)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    if display.hasObservation { Text(display.statusLabel).font(.system(size: 10)).foregroundStyle(.orange) }
                }
                SoulWatchModePicker(golfSelected:true,onGolf:{},onWalk:onSoulWalk)
            }.padding(.horizontal, 10).padding(.bottom, 8)
            }
        }.background(Color.black).foregroundStyle(Color(red:248/255,green:245/255,blue:237/255))
    }
    private var brand: some View {
                HStack(spacing: 6) {
                    Text("SOULGOLF").font(.system(size: 13, weight: .bold)).tracking(1)
                    Spacer(minLength: 2)
                    Circle().fill(display.reachable ? accent : Color.orange).frame(width: 6, height: 6).accessibilityLabel(display.statusLabel)
                    Button(action: onDetails) { Image(systemName: "info.circle").font(.system(size: 15)).frame(width: 44, height: 44) }.buttonStyle(.plain).accessibilityLabel("Connection and source details")
                }
    }
}

/// This view accepts only locally validated synthetic fixtures. Runtime has no geometry transport.
struct GolfMiniHoleGraphic: View {
    let display: GolfWatchPresentation
    let geometry: GolfMiniature?
    private var approved: GolfMiniature? { geometry.flatMap { $0.usable(for: display) ? $0 : nil } }
    var body: some View {
        Group {
            if let data = approved {
                GeometryReader { box in
                    let scale = min((box.size.width - 8) / data.width, (box.size.height - 23) / data.height)
                    let dx = (box.size.width - data.width * scale) / 2
                    let dy = 9 + (box.size.height - 23 - data.height * scale) / 2
                    ZStack {
                        ForEach(Array(data.features.enumerated()), id: \.offset) { _, feature in
                            Path { path in
                                for ring in feature.rings {
                                    path.addLines(ring.map { CGPoint(x: dx + $0.x * scale, y: dy + $0.y * scale) })
                                    path.closeSubpath()
                                }
                            }.fill(fill(feature.kind), style: FillStyle(eoFill: true))
                        }
                        VStack { HStack { Text("N").font(.system(size: 6)); Spacer() }; Spacer(); Text("DEMO").font(.system(size: 7, weight: .bold)).foregroundStyle(.orange) }.padding(4)
                    }
                }.accessibilityLabel("Synthetic demo hole outline, north up. Not a real course map.")
            } else {
                VStack(spacing: 7) {
                    Image(systemName: "map").font(.system(size: 19, weight: .light)).foregroundStyle(.secondary)
                    Text("Map\nunavailable").font(.system(size: 8)).multilineTextAlignment(.center).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity, maxHeight: .infinity).accessibilityLabel("Hole geometry unavailable")
            }
        }.background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.white.opacity(0.12), lineWidth: 1))
    }
    private func fill(_ kind: String) -> Color {
        switch kind {
        case "green": return Color(red: 0.63, green: 0.78, blue: 0.52)
        case "bunker": return Color(red: 0.85, green: 0.77, blue: 0.57)
        case "water": return Color(red: 0.32, green: 0.56, blue: 0.66)
        case "tee": return Color(red: 0.79, green: 0.83, blue: 0.69)
        default: return Color(red: 0.30, green: 0.53, blue: 0.39)
        }
    }
}

struct SoulWalkReadyContent: View {
    let onStart: () -> Void
    let onGolf: () -> Void
    let onMusic: () -> Void
    var onOutdoorRun: (() -> Void)? = nil
    var onIndoorRun: (() -> Void)? = nil
    var onAudioOptions: (() -> Void)? = nil
    private let accent = SoulWatchStyle.accent
    var body: some View {
        ScrollView {
            VStack(spacing: 9) {
                HStack(spacing: 2) {
                    Text("SOULWALK").font(.system(size: 12, weight: .bold)).tracking(1.4)
                        .lineLimit(1).minimumScaleFactor(0.75)
                    Spacer(minLength: 0)
                    Button(action: onGolf) {
                        VStack(spacing: 2) {
                            Image(systemName: "flag.fill").font(.system(size: 13))
                            Text("Golf").font(.system(size: 9, weight: .semibold))
                        }.frame(width: 44, height: 44)
                    }.buttonStyle(.plain).accessibilityLabel("SoulGolf")
                    Button(action:onMusic) { Image(systemName:"music.note").font(.system(size:16)).frame(width:44,height:44) }.buttonStyle(.plain).accessibilityLabel("Music")
                }
                Text("Choose a workout").font(.system(size: 18, weight: .semibold, design: .rounded)).frame(maxWidth: .infinity, alignment: .leading)
                SoulWatchAction(title:"Outdoor Walk",symbol:"figure.walk",tint:accent,onPress:onStart)
                if let onOutdoorRun { SoulWatchAction(title:"Outdoor Run",symbol:"figure.run",tint:accent,onPress:onOutdoorRun) }
                if let onIndoorRun { SoulWatchAction(title:"Indoor Run",symbol:"figure.run.treadmill",tint:accent,onPress:onIndoorRun) }
                if let onAudioOptions {
                    Button(action: onAudioOptions) { Label("Workout Audio", systemImage: "speaker.wave.2") }.buttonStyle(.bordered)
                }
            }.padding(.horizontal, 10).padding(.bottom, 8)
        }.background(Color.black).foregroundStyle(.white)
    }
}

struct SoulWalkWorkoutAudioSettings: View {
    @State private var mode: SoulWalkActivityMode
    @Environment(\.dismiss) private var dismiss

    init(initialMode: SoulWalkActivityMode) { _mode = State(initialValue: initialMode) }

    var body: some View {
        NavigationStack {
            List {
                Picker("Workout", selection: $mode) {
                    ForEach(SoulWalkActivityMode.allCases) { Text($0.title).tag($0) }
                }
                SoulWalkAudioPreferences(mode: mode).id(mode)
                Button("Done") { dismiss() }
            }
            .navigationTitle("Workout Audio")
        }
    }
}

private struct SoulWalkAudioPreferences: View {
    @AppStorage private var speakSplits: Bool
    @AppStorage private var autoplayMusic: Bool

    init(mode: SoulWalkActivityMode) {
        _speakSplits = AppStorage(wrappedValue: true, mode.speakKey)
        _autoplayMusic = AppStorage(wrappedValue: false, mode.autoplayKey)
    }

    var body: some View {
        Toggle("Spoken Mile Splits", isOn: $speakSplits)
        Toggle("Autoplay Music", isOn: $autoplayMusic)
        Text("Resumes queued Apple Music on your paired iPhone when this workout starts. Enable Music access in SoulWalk on iPhone.")
            .font(.caption2).foregroundStyle(.secondary)
    }
}

/// Read-only mode navigation; callbacks never start workouts or acquire location.
struct SoulWatchModePicker: View {
    let golfSelected: Bool
    let onGolf: () -> Void
    let onWalk: () -> Void
    var body: some View {
        HStack(spacing:7) {
            SoulWatchModeButton(title:"Golf",symbol:"flag.fill",selected:golfSelected,onPress:onGolf)
            SoulWatchModeButton(title:"SoulWalk",symbol:"figure.walk",selected:!golfSelected,onPress:onWalk)
        }
    }
}
struct SoulWatchModeButton: View {
    let title:String
    let symbol:String
    let selected:Bool
    let onPress:()->Void
    private let accent=SoulWatchStyle.accent
    @ScaledMetric(relativeTo:.caption) private var labelSize:CGFloat=11
    @ScaledMetric(relativeTo:.caption) private var iconSize:CGFloat=17
    var body: some View {
        Button(action:onPress) {
            VStack(spacing:4) {
                Image(systemName:symbol).font(.system(size:iconSize,weight:.medium))
                Text(title).font(.system(size:labelSize,weight:.semibold)).lineLimit(1).minimumScaleFactor(0.85)
            }.padding(.vertical,6).frame(maxWidth:.infinity,minHeight:SoulWatchStyle.minimumTouch)
                .foregroundStyle(selected ? accent : Color.white)
                .background(selected ? accent.opacity(0.16) : Color.white.opacity(0.07),in:RoundedRectangle(cornerRadius:SoulWatchStyle.controlRadius))
                .overlay(RoundedRectangle(cornerRadius:SoulWatchStyle.controlRadius).stroke(selected ? accent.opacity(0.5) : Color.white.opacity(0.12),lineWidth:1))
        }.buttonStyle(.plain).accessibilityLabel(title).accessibilityValue(selected ? "Current mode" : "Open \(title)").accessibilityAddTraits(selected ? .isSelected : [])
    }
}
struct SoulWatchAction: View {
    let title:String
    let symbol:String
    let tint:Color
    let onPress:()->Void
    @ScaledMetric(relativeTo:.body) private var labelSize:CGFloat=14
    var body: some View {
        Button(action:onPress) {
            Label(title,systemImage:symbol).font(.system(size:labelSize,weight:.semibold))
                .frame(maxWidth:.infinity,minHeight:SoulWatchStyle.minimumTouch)
                .foregroundStyle(.black).background(tint,in:RoundedRectangle(cornerRadius:15))
        }.buttonStyle(.plain).accessibilityLabel(title)
    }
}
// END SOURCE-RENDERED WATCH PRESENTATION
