import Foundation
import HealthKit
import AVFoundation
import MediaPlayer
import os

private let SoulWalkHealthKitMirrorSnapshotNotification = Notification.Name("SoulWalkHealthKitMirrorSnapshot")

@MainActor
final class SoulWalkPhoneMusic {
    static let shared = SoulWalkPhoneMusic()
    private var attempted = Set<UUID>()

    func requestAccess() async -> Bool {
        if MPMediaLibrary.authorizationStatus() == .authorized { return true }
        return await withCheckedContinuation { continuation in
            MPMediaLibrary.requestAuthorization { status in
                continuation.resume(returning: status == .authorized)
            }
        }
    }

    func resumeQueuedMusic(sessionID: String) -> String {
        guard let id = UUID(uuidString: sessionID) else { return "unavailable" }
        guard attempted.insert(id).inserted else { return "already-requested" }
        if attempted.count > 128, let older = attempted.first(where: { $0 != id }) { attempted.remove(older) }
        guard MPMediaLibrary.authorizationStatus() == .authorized else { return "access-needed" }
        let player = MPMusicPlayerController.systemMusicPlayer
        guard player.playbackState != .playing, !AVAudioSession.sharedInstance().isOtherAudioPlaying else { return "already-playing" }
        guard player.nowPlayingItem != nil else { return "no-queue" }
        player.play()
        return "requested"
    }

    func considerWatchStart(_ snapshot: [String: Any]) {
        guard snapshot["autoplayMusic"] as? Bool == true, snapshot["state"] as? String == "active",
              let id = snapshot["sessionId"] as? String,
              let started = (snapshot["startedAt"] as? String).flatMap(ISO8601DateFormatter().date(from:)),
              (-5...30).contains(Date().timeIntervalSince(started)) else { return }
        _ = resumeQueuedMusic(sessionID: id)
    }
}

@available(iOS 17.0, *)
@MainActor
final class SoulWalkWorkoutMirror: NSObject, HKWorkoutSessionDelegate {
    static let shared = SoulWalkWorkoutMirror()

    private let healthStore = HKHealthStore()
    private let logger = Logger(subsystem: "com.soulanova.wellness", category: "WorkoutMirror")
    private var handlerInstalled = false
    private var launchRequestedAt: Date?
    private var sessions: [ObjectIdentifier: HKWorkoutSession] = [:]
    private var currentSession: HKWorkoutSession?
    private var currentSessionID: String?
    private var remoteSnapshot: [String: Any] = [:]
    private var latestSnapshot: [String: Any] = [:]
    private var revision = 0
    private var connectionMessage = "Waiting for Apple Watch workout"
    private var pendingCommand: (action: String, sessionID: String, finish: (Bool, String?, [String: Any]?) -> Void)?
    private var pendingTimeout: DispatchWorkItem?

    private override init() { super.init() }

    func installHandler() {
        guard !handlerInstalled, HKHealthStore.isHealthDataAvailable() else { return }
        handlerInstalled = true
        healthStore.workoutSessionMirroringStartHandler = { [weak self] mirroredSession in
            Task { @MainActor in self?.register(mirroredSession) }
        }
        logger.info("HealthKit mirror handler installed at app launch")
    }

    func launchWatchWorkout(activity: String, completion: @escaping (Bool, String?) -> Void) {
        installHandler()
        guard HKHealthStore.isHealthDataAvailable() else {
            completion(false, "HealthKit is unavailable on this iPhone.")
            return
        }
        if let currentSession, currentSession.state == .running || currentSession.state == .paused || currentSession.state == .stopped {
            completion(false, "An Apple Watch workout is already active or finishing. No second workout was started.")
            return
        }
        let configuration = HKWorkoutConfiguration()
        switch activity {
        case "outdoor-walk":
            configuration.activityType = .walking
            configuration.locationType = .outdoor
        case "outdoor-run", "indoor-run":
            configuration.activityType = .running
            configuration.locationType = activity == "indoor-run" ? .indoor : .outdoor
        default:
            completion(false, "Choose an available SoulWalk activity.")
            return
        }
        launchRequestedAt = Date()
        healthStore.startWatchApp(with: configuration) { [weak self] success, error in
            DispatchQueue.main.async {
                guard let self else { completion(false, "The workout coordinator is unavailable."); return }
                if success {
                    self.logger.info("HealthKit requested companion Watch launch")
                    completion(true, nil)
                } else {
                    self.launchRequestedAt = nil
                    let value = error as NSError?
                    self.logger.error("HealthKit Watch launch failed domain=\(value?.domain ?? "unknown", privacy: .public) code=\(value?.code ?? 0)")
                    completion(false, error?.localizedDescription ?? "Apple Health could not start SoulwalkWatch.")
                }
            }
        }
    }

    func latest() -> [String: Any]? { latestSnapshot.isEmpty ? nil : latestSnapshot }
    var hasLiveSession: Bool { currentSession.map { [.running, .paused, .stopped].contains($0.state) } ?? false }

    func perform(action: String, sessionID: String, sequence: Int,
                 completion: @escaping (Bool, String?, [String: Any]?) -> Void) {
        guard let session = currentSession, currentSessionID == sessionID else {
            completion(false, "No matching HealthKit mirrored workout is active.", nil)
            return
        }
        guard pendingCommand == nil else {
            completion(false, "A Watch workout command is already awaiting HealthKit confirmation.", latestSnapshot)
            return
        }
        let expectedState: HKWorkoutSessionState
        switch action {
        case "pause":
            guard session.state == .running else { completion(false, "The mirrored workout is not running.", latestSnapshot); return }
            expectedState = .paused
        case "resume":
            guard session.state == .paused else { completion(false, "The mirrored workout is not paused.", latestSnapshot); return }
            expectedState = .running
        case "finish":
            guard session.state == .running || session.state == .paused else { completion(false, "The mirrored workout is not active.", latestSnapshot); return }
            expectedState = .ended
        default:
            completion(false, "Unsupported mirrored workout command.", latestSnapshot)
            return
        }
        pendingCommand = (action, sessionID, completion)
        let timeout = DispatchWorkItem { [weak self] in
            guard let self, self.pendingCommand?.sessionID == sessionID else { return }
            self.finishPending(false, reason: "The Watch did not confirm the \(action) transition. The existing workout may still be active.")
        }
        pendingTimeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 12, execute: timeout)

        if action == "pause" {
            session.pause()
        } else if action == "resume" {
            session.resume()
        } else {
            let payload: [String: Any] = ["type": "command", "action": "finish", "sessionId": sessionID, "sequence": sequence]
            guard let data = try? JSONSerialization.data(withJSONObject: payload) else {
                finishPending(false, reason: "Could not encode the Watch finish command.")
                return
            }
            session.sendToRemoteWorkoutSession(data: data) { [weak self] success, error in
                guard !success else { return }
                DispatchQueue.main.async {
                    let value = error as NSError?
                    self?.logger.error("finish command send failed domain=\(value?.domain ?? "unknown", privacy: .public) code=\(value?.code ?? 0)")
                    self?.finishPending(false, reason: "Apple Health could not deliver Finish to the Watch.")
                }
            }
        }
        logger.info("mirrored command requested action=\(action, privacy: .public) state=\(session.state.rawValue)")
        if session.state == expectedState { confirmPending(for: session) }
    }

    private func register(_ session: HKWorkoutSession) {
        guard [.walking, .running].contains(session.workoutConfiguration.activityType) else {
            logger.notice("ignored mirrored workout with unsupported activity")
            return
        }
        sessions[ObjectIdentifier(session)] = session
        session.delegate = self
        if currentSessionID == nil || currentSession?.state == .ended {
            currentSession = session
        }
        connectionMessage = "Apple Health workout connected"
        logger.info("HealthKit mirrored session received state=\(session.state.rawValue)")
        publishIfIdentified(session)
    }

    private func receive(_ payloads: [Data], from session: HKWorkoutSession) {
        guard sessions[ObjectIdentifier(session)] != nil else { return }
        for payload in payloads {
            guard let object = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
                  object["type"] as? String == "snapshot",
                  let remote = object["snapshot"] as? [String: Any],
                  let sessionID = remote["sessionId"] as? String, UUID(uuidString: sessionID) != nil,
                  (remote["origin"] as? String) == "iphone" || (remote["origin"] as? String) == "apple-watch" || (remote["origin"] as? String) == "watch" else { continue }

            if let requestedAt = launchRequestedAt, currentSessionID == nil {
                let started = (remote["startedAt"] as? String).flatMap(ISO8601DateFormatter().date(from:))
                guard remote["origin"] as? String == "iphone", started.map({ $0 >= requestedAt.addingTimeInterval(-10) }) ?? true else {
                    logger.notice("ignored mirror snapshot outside requested Watch launch window")
                    continue
                }
                launchRequestedAt = nil
            }
            if let currentSessionID, currentSessionID != sessionID,
               let currentSession, [.running, .paused, .stopped].contains(currentSession.state) {
                logger.error("ignored a second mirrored workout while another session is live")
                continue
            }

            currentSessionID = sessionID
            currentSession = session
            remoteSnapshot = remote
            connectionMessage = "Apple Health workout connected"
            publishIfIdentified(session)
        }
    }

    private func publishIfIdentified(_ session: HKWorkoutSession) {
        guard currentSession === session, let sessionID = currentSessionID, !remoteSnapshot.isEmpty else { return }
        let state: String
        switch session.state {
        case .notStarted, .prepared: state = "starting"
        case .running: state = "active"
        case .paused: state = "paused"
        case .stopped: state = "finishing"
        case .ended: state = "completed"
        @unknown default: state = "starting"
        }
        revision = max(revision, (remoteSnapshot["revision"] as? Int ?? 0)) + 1
        let origin = (remoteSnapshot["origin"] as? String) == "iphone" ? "iphone" : "watch"
        let updated = Date().ISO8601Format()
        let startedAt: Any
        if let value = remoteSnapshot["startedAt"] as? String { startedAt = value }
        else if let date = session.startDate { startedAt = date.ISO8601Format() }
        else { startedAt = NSNull() }
        let seconds = (remoteSnapshot["seconds"] as? NSNumber)?.doubleValue ?? 0
        let configuration = session.workoutConfiguration
        let activity = configuration.activityType == .walking ? "outdoor-walk" : configuration.locationType == .indoor ? "indoor-run" : "outdoor-run"
        let snapshot: [String: Any] = [
            "sessionId": sessionID, "revision": revision, "state": state, "origin": origin,
            "activity": activity,
            "autoplayMusic": remoteSnapshot["autoplayMusic"] as? Bool ?? false,
            "startedAt": startedAt, "seconds": seconds,
            "steps": remoteSnapshot["steps"] ?? NSNull(), "miles": remoteSnapshot["miles"] ?? NSNull(),
            "heartRate": remoteSnapshot["heartRate"] ?? NSNull(), "activeCalories": remoteSnapshot["activeCalories"] ?? NSNull(),
            "status": state == "active" ? connectionMessage : (remoteSnapshot["status"] as? String ?? connectionMessage),
            "updatedAt": updated
        ]
        latestSnapshot = snapshot
        NotificationCenter.default.post(name: SoulWalkHealthKitMirrorSnapshotNotification, object: self, userInfo: ["snapshot": snapshot])
        if let pending = pendingCommand, pending.sessionID == sessionID,
           (pending.action == "pause" && state == "paused" || pending.action == "resume" && state == "active" || pending.action == "finish" && state == "completed") {
            confirmPending(for: session)
        }
    }

    private func confirmPending(for session: HKWorkoutSession) {
        guard let pending = pendingCommand, pending.sessionID == currentSessionID else { return }
        let expected: HKWorkoutSessionState = pending.action == "pause" ? .paused : pending.action == "resume" ? .running : .ended
        guard session.state == expected else { return }
        pendingTimeout?.cancel()
        pendingTimeout = nil
        pendingCommand = nil
        pending.finish(true, nil, latestSnapshot)
    }

    private func finishPending(_ success: Bool, reason: String) {
        guard let pending = pendingCommand else { return }
        pendingTimeout?.cancel()
        pendingTimeout = nil
        pendingCommand = nil
        pending.finish(success, success ? nil : reason, latestSnapshot)
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                                    from fromState: HKWorkoutSessionState, date: Date) {
        Task { @MainActor [weak self] in
            guard let self, self.currentSession === workoutSession else { return }
            self.logger.info("mirrored HealthKit state changed from=\(fromState.rawValue) to=\(toState.rawValue)")
            self.publishIfIdentified(workoutSession)
            self.confirmPending(for: workoutSession)
        }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            let value = error as NSError
            self.logger.error("mirrored HealthKit session failed domain=\(value.domain, privacy: .public) code=\(value.code)")
            if self.currentSession === workoutSession {
                self.connectionMessage = "Apple Health mirror interrupted"
                self.publishIfIdentified(workoutSession)
                self.finishPending(false, reason: "The mirrored HealthKit workout failed.")
            }
        }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
        Task { @MainActor [weak self] in self?.receive(data, from: workoutSession) }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
        Task { @MainActor [weak self] in
            guard let self, self.currentSession === workoutSession else { return }
            self.connectionMessage = "Watch temporarily disconnected · workout continues on Apple Watch"
            self.publishIfIdentified(workoutSession)
            self.logger.notice("mirrored session disconnected; retained session for HealthKit recovery")
        }
    }
}
