import Foundation
import WatchConnectivity
import Combine
import os

@MainActor
final class SoulWalkWatchConnectivity: NSObject, WCSessionDelegate, ObservableObject {
    @Published private(set) var golfHole: Int?
    @Published private(set) var golfDistance: Double?
    @Published private(set) var golfUpdatedAt: Date?
    @Published private(set) var golfExpiresAt: Date?
    @Published private(set) var golfReachable = false
    private var golfRevision = -1

    private func receiveGolf(_ message: [String: Any]) -> Bool {
        #if DEBUG
        guard message["schema"] as? Int == 1, let revision = message["revision"] as? Int, revision > golfRevision else { return false }
        if message["clear"] as? Bool == true {
            golfRevision = revision; golfHole = nil; golfDistance = nil; golfUpdatedAt = nil; golfExpiresAt = nil
            return true
        }
        guard message["simulated"] as? Bool == true, let hole = message["hole"] as? Int, (1...18).contains(hole),
              let expires = message["expiresAt"] as? Double, expires.isFinite,
              let timestamp = message["sentAt"] as? Double, timestamp.isFinite else { return false }
        let distance = message["distanceYards"] as? Double
        guard message["distanceYards"] is NSNull || distance.map({ $0.isFinite && (0...2500).contains($0) }) == true else { return false }
        let date = Date(timeIntervalSince1970: timestamp / 1000)
        let deadline = Date(timeIntervalSince1970: min(expires, timestamp + 30000) / 1000)
        guard deadline > Date() else { return false }
        guard (0...30).contains(Date().timeIntervalSince(date)) else { return false }
        golfRevision = revision; golfHole = hole; golfDistance = distance; golfUpdatedAt = date; golfExpiresAt = deadline
        golfReachable = WCSession.default.isReachable
        return true
        #else
        return false
        #endif
    }

    static let shared = SoulWalkWatchConnectivity()
    private let syncLogger = Logger(subsystem: "com.soulanova.wellness.watchkitapp", category: "WorkoutSync")
    private var revision = 0
    private var sequenceBySession: [String: Int] = [:]
    private var timer: Timer?
    private var lastLoggedDeliveryState: String?
    private var observingWorkout = false
    private var queuedTransitionKeys = Set<String>()
    private override init() { super.init() }

    func activate() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        syncLogger.info("session activate requested state=\(self.activationName(session.activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        if session.activationState != .activated { session.activate() }
        observeWorkout()
        if session.activationState == .activated { publishSnapshot() }
    }

    private func activationName(_ state: WCSessionActivationState) -> String {
        switch state { case .notActivated: return "notActivated"; case .inactive: return "inactive"; case .activated: return "activated"; @unknown default: return "unknown" }
    }

    private func observeWorkout() {
        guard !observingWorkout else { return }
        observingWorkout = true
        SoulWalkWorkout.shared.$state.sink { [weak self] _ in Task { @MainActor in self?.publishSnapshot() } }.store(in: &cancellables)
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            guard let coordinator = self else { return }
            Task { @MainActor [coordinator] in coordinator.publishSnapshot() }
        }
    }
    private var cancellables = Set<AnyCancellable>()

    private func snapshot() -> [String: Any] {
        let w = SoulWalkWorkout.shared
        revision += 1
        let state: String
        switch w.state {
        case .ready, .recovering: state = "ready"
        case .starting: state = "starting"
        case .active: state = "active"
        case .pausing: state = "pausing"
        case .paused: state = "paused"
        case .resuming: state = "resuming"
        case .finishing: state = "finishing"
        case .completed: state = "completed"
        }
        return ["sessionId": w.currentWorkoutID.uuidString, "revision": revision, "state": state,
                "origin": w.workoutOrigin, "startedAt": w.workoutStartedAt?.ISO8601Format() as Any? ?? NSNull(),
                "seconds": w.seconds, "steps": w.steps as Any? ?? NSNull(), "miles": w.miles as Any? ?? NSNull(),
                "heartRate": w.heartRate as Any? ?? NSNull(), "activeCalories": w.activeCalories as Any? ?? NSNull(),
                "status": w.status, "updatedAt": Date().ISO8601Format()]
    }
    private func publishSnapshot() {
        let body = snapshot()
        // HealthKit's mirrored session is the authoritative state and live-data
        // channel. WatchConnectivity remains available for older companions.
        SoulWalkWorkout.shared.sendMirrorPayload(["type": "snapshot", "snapshot": body])
        let s = WCSession.default
        guard s.activationState == .activated, s.isCompanionAppInstalled else {
            syncLogger.notice("snapshot deferred activation=\(self.activationName(s.activationState), privacy: .public) companionInstalled=\(s.isCompanionAppInstalled)")
            return
        }
        let state = body["state"] as? String ?? "unknown"
        let shouldLogDelivery = state != lastLoggedDeliveryState
        lastLoggedDeliveryState = state
        if body["state"] as? String == "completed" {
            var completed = UserDefaults.standard.stringArray(forKey: "soulanova.completedWorkoutIDs") ?? []
            let id = body["sessionId"] as? String ?? ""
            if !id.isEmpty && !completed.contains(id) { completed.append(id); UserDefaults.standard.set(completed, forKey: "soulanova.completedWorkoutIDs") }
        }
        do {
            try s.updateApplicationContext(["snapshot": body])
            if shouldLogDelivery { syncLogger.info("tx application-context queued state=\(state, privacy: .public) revision=\(body["revision"] as? Int ?? 0)") }
        } catch {
            let value = error as NSError
            syncLogger.error("tx application-context failed state=\(body["state"] as? String ?? "unknown", privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
        }
        if body["state"] as? String == "completed" {
            timer?.invalidate(); timer = nil
            var delivered = UserDefaults.standard.stringArray(forKey: "soulanova.completionTransferIDs") ?? []
            let id = body["sessionId"] as? String ?? ""
            if !id.isEmpty && !delivered.contains(id) {
                delivered.append(id)
                UserDefaults.standard.set(delivered, forKey: "soulanova.completionTransferIDs")
                s.transferUserInfo(["snapshot": body])
                syncLogger.info("tx completion user-info queued state=completed")
            }
            return
        }
        if state == "active" || state == "paused" {
            queueTransitionSnapshot(body, state: state, reason: "state-transition")
        }
        if s.isReachable {
            s.sendMessage(["type": "snapshot"].merging(body) { _, new in new }, replyHandler: { [weak self] reply in
                self?.syncLogger.info("tx snapshot delivered replyAccepted=\(reply["accepted"] as? Bool ?? false) state=\(state, privacy: .public) revision=\(body["revision"] as? Int ?? 0)")
            }, errorHandler: { [weak self] error in
                let value = error as NSError
                self?.syncLogger.error("tx snapshot failed state=\(state, privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
                Task { @MainActor [weak self] in self?.queueTransitionSnapshot(body, state: state, reason: "interactive-send-failed") }
            })
        } else {
            syncLogger.notice("tx interactive skipped reachable=false state=\(state, privacy: .public) revision=\(body["revision"] as? Int ?? 0)")
            queueTransitionSnapshot(body, state: state, reason: "counterpart-unreachable")
        }
    }

    private func queueTransitionSnapshot(_ body: [String: Any], state: String, reason: String) {
        guard let id = body["sessionId"] as? String else { return }
        let key = "\(id):\(state)"
        guard queuedTransitionKeys.insert(key).inserted else { return }
        let transfer = WCSession.default.transferUserInfo(["snapshot": body])
        syncLogger.notice("tx user-info queued state=\(state, privacy: .public) revision=\(body["revision"] as? Int ?? 0) reason=\(reason, privacy: .public) transferring=\(transfer.isTransferring)")
    }

    func handleRemoteWorkoutData(_ payloads: [Data]) {
        for data in payloads {
            guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  object["type"] as? String == "command",
                  object["action"] as? String == "finish",
                  let sessionID = object["sessionId"] as? String,
                  UUID(uuidString: sessionID) != nil,
                  let sequence = object["sequence"] as? Int, sequence > 0 else { continue }
            let key = "soulanova.mirrorCommandSequence.\(sessionID)"
            let previous = UserDefaults.standard.integer(forKey: key)
            guard sequence > previous else {
                syncLogger.notice("mirror command ignored action=finish duplicate=true")
                continue
            }
            // Persist before acting so a replay after process recovery cannot
            // trigger a second end/save operation for the same request.
            UserDefaults.standard.set(sequence, forKey: key)
            let accepted = SoulWalkWorkout.shared.finishFromMirroredCommand(sessionID: sessionID)
            syncLogger.info("mirror command action=finish accepted=\(accepted)")
        }
    }
    private func command(_ message: [String: Any], reply: @escaping ([String: Any]) -> Void) {
        Task { @MainActor in await self.handleCommand(message, reply: reply) }
    }

    private func handleCommand(_ message: [String: Any], reply: @escaping ([String: Any]) -> Void) async {
        guard let action = message["action"] as? String, let idString = message["sessionId"] as? String,
              let id = UUID(uuidString: idString) else { reply(["accepted": false, "reason": "invalid-command"]); return }
        let sequence = message["sequence"] as? Int ?? 1
        guard sequence > 0 else { reply(["accepted": false, "reason": "invalid-sequence"]); return }
        let sequenceKey = "soulanova.watchCommandSequence.\(idString)"
        let priorSequence = max(sequenceBySession[idString] ?? 0, UserDefaults.standard.integer(forKey: sequenceKey))
        let isDuplicate = sequence <= priorSequence
        let w = SoulWalkWorkout.shared
        syncLogger.info("rx action=\(action, privacy: .public) sequence=\(sequence) duplicate=\(isDuplicate) state=\(w.state.rawValue, privacy: .public)")

        if action == "start" {
            let completedIDs = UserDefaults.standard.stringArray(forKey: "soulanova.completedWorkoutIDs") ?? []
            guard !completedIDs.contains(idString), !(w.state == .completed && w.currentWorkoutID == id) else {
                reply(["accepted": false, "reason": "session-already-completed", "snapshot": snapshot()]); return
            }
            if w.currentWorkoutID == id && (w.state == .starting || w.state == .active) {
                reply(["accepted": true, "reason": "duplicate-start", "snapshot": snapshot()]); return
            }
            guard !isDuplicate && (w.state == .ready || w.state == .completed) else {
                reply(["accepted": false, "reason": "another-workout-active-or-stale-start", "snapshot": snapshot()]); return
            }
            sequenceBySession[idString] = sequence
            UserDefaults.standard.set(sequence, forKey: sequenceKey)
            await w.start(sessionID: id, origin: "iphone")
            let accepted = w.currentWorkoutID == id && (w.state == .starting || w.state == .active)
            reply(["accepted": accepted, "reason": accepted ? "" : w.status, "snapshot": snapshot()])
            return
        }

        guard w.currentWorkoutID == id else { reply(["accepted": false, "reason": "session-mismatch", "snapshot": snapshot()]); return }
        switch action {
        case "pause":
            if w.state == .active {
                guard !isDuplicate else { reply(["accepted": false, "reason": "duplicate-pause-not-applied", "snapshot": snapshot()]); return }
                guard w.pause() else {
                    syncLogger.error("pause rejected before HealthKit call state=\(w.state.rawValue, privacy: .public)")
                    reply(["accepted": false, "reason": "healthkit-pause-not-applied", "snapshot": snapshot()]); return
                }
                sequenceBySession[idString] = sequence
                UserDefaults.standard.set(sequence, forKey: sequenceKey)
            } else if w.state == .pausing {
                // A retry may observe the HealthKit transition already in progress.
            } else if w.state != .paused {
                reply(["accepted": false, "reason": "pause-invalid-state-\(w.state.rawValue)", "snapshot": snapshot()]); return
            }
            let confirmed = await waitForState(.paused, workout: w, timeout: 5)
            syncLogger.info("pause confirmation=\(confirmed) state=\(w.state.rawValue, privacy: .public)")
            reply(["accepted": confirmed, "reason": confirmed ? "" : "healthkit-pause-transition-timeout", "snapshot": snapshot()])
        case "resume":
            if w.state == .paused {
                guard !isDuplicate else { reply(["accepted": false, "reason": "duplicate-resume-not-applied", "snapshot": snapshot()]); return }
                guard w.resume() else { reply(["accepted": false, "reason": "healthkit-resume-not-applied", "snapshot": snapshot()]); return }
                sequenceBySession[idString] = sequence
                UserDefaults.standard.set(sequence, forKey: sequenceKey)
            } else if w.state != .resuming && w.state != .active {
                reply(["accepted": false, "reason": "resume-invalid-state-\(w.state.rawValue)", "snapshot": snapshot()]); return
            }
            let confirmed = await waitForState(.active, workout: w, timeout: 5)
            reply(["accepted": confirmed, "reason": confirmed ? "" : "healthkit-resume-transition-timeout", "snapshot": snapshot()])
        case "finish":
            if w.state == .active || w.state == .paused {
                guard !isDuplicate else { reply(["accepted": false, "reason": "duplicate-finish-not-applied", "snapshot": snapshot()]); return }
                w.finish()
                sequenceBySession[idString] = sequence
                UserDefaults.standard.set(sequence, forKey: sequenceKey)
            }
            let accepted = w.state == .finishing || w.state == .completed
            reply(["accepted": accepted, "reason": accepted ? "" : "finish-invalid-state-\(w.state.rawValue)", "snapshot": snapshot()])
        default:
            reply(["accepted": false, "reason": "unknown-command", "snapshot": snapshot()])
        }
    }

    private func waitForState(_ expected: SoulWalkWorkout.State, workout: SoulWalkWorkout, timeout: TimeInterval) async -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if workout.state == expected { return true }
            try? await Task.sleep(nanoseconds: 50_000_000)
        }
        return workout.state == expected
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler: @escaping ([String : Any]) -> Void) {
        if message["type"] as? String == "golf-demo-v1" {
            Task { @MainActor in replyHandler(["accepted": self.receiveGolf(message)]) }; return
        }
        guard message["type"] as? String == "command" else { replyHandler(["accepted": false]); return }
        syncLogger.info("rx command action=\(message["action"] as? String ?? "unknown", privacy: .public) sequence=\(message["sequence"] as? Int ?? 0)")
        Task { @MainActor in self.command(message, reply: replyHandler) }
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String : Any] = [:]) {
        guard userInfo["type"] as? String == "command" else { return }
        syncLogger.info("rx queued command action=\(userInfo["action"] as? String ?? "unknown", privacy: .public) sequence=\(userInfo["sequence"] as? Int ?? 0)")
        self.command(userInfo) { _ in }
    }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String : Any]) {
        if let s = applicationContext["snapshot"] as? [String: Any] { revision = max(revision, s["revision"] as? Int ?? 0) }
    }
    func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor in self.golfReachable = session.isReachable; if !session.isReachable { self.golfHole = nil; self.golfDistance = nil; self.golfUpdatedAt = nil; self.golfExpiresAt = nil } }
        syncLogger.info("reachability changed state=\(self.activationName(session.activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        Task { @MainActor in publishSnapshot() }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if let error {
            let value = error as NSError
            syncLogger.error("activation failed state=\(self.activationName(activationState), privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
        } else {
            syncLogger.info("activation complete state=\(self.activationName(activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        }
        Task { @MainActor in publishSnapshot() }
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any]) {
        guard message["type"] as? String == "snapshot" else { return }
    }
}
