import Foundation
import WatchConnectivity
import React
import os

@objc(SoulWalkWatchConnectivityModule)
final class SoulWalkWatchConnectivityModule: RCTEventEmitter, WCSessionDelegate {
    private let syncLogger = Logger(subsystem: "com.soulanova.wellness", category: "WorkoutSync")
    private var hasListeners = false
    private var pendingGolfRoundEnd: [String: Any]?
    // Watch revisions are local to its process and can reset after a Watch app
    // restart. Compare revisions per stable workout ID, never globally.
    private var revisionsBySession: [String: Int] = [:]
    private var retiredSessionIds = Set<String>()
    private var currentSessionId: String?
    private var latestSnapshot: [String: Any] = [:]
    private var lastSnapshotReceipt: [String: Any] = ["outcome": "none"]
    private var loggedReceiveSignatures = Set<String>()
    private var mirrorObserver: NSObjectProtocol?

    private func logReceive(_ message: String, key: String) {
        guard loggedReceiveSignatures.insert(key).inserted else { return }
        if loggedReceiveSignatures.count > 256 { loggedReceiveSignatures.removeAll(keepingCapacity: true) }
        syncLogger.info("\(message, privacy: .public)")
    }

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        syncLogger.info("session init activation=\(self.activationName(session.activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        if session.activationState != .activated { session.activate() }
        if #available(iOS 17.0, *) {
            mirrorObserver = NotificationCenter.default.addObserver(forName: Notification.Name("SoulWalkHealthKitMirrorSnapshot"), object: nil, queue: .main) { [weak self] note in
                guard let snapshot = note.userInfo?["snapshot"] as? [String: Any] else { return }
                Task { @MainActor in self?.receive(snapshot, transport: "healthkit-mirror") }
            }
        }
    }

    override static func requiresMainQueueSetup() -> Bool { true }
    override func supportedEvents() -> [String]! { ["onSoulWalkWatchWorkout"] }
    override func startObserving() {
        hasListeners = true
        publishStatus()
        if !latestSnapshot.isEmpty {
            let snapshot = latestSnapshot
            syncLogger.info("emit cached snapshot state=\(snapshot["state"] as? String ?? "unknown", privacy: .public) revision=\(snapshot["revision"] as? Int ?? 0)")
            sendEvent(withName: "onSoulWalkWatchWorkout", body: ["type": "snapshot", "snapshot": snapshot])
        }
        if #available(iOS 17.0, *) {
            Task { @MainActor [weak self] in
                guard let self, let snapshot = SoulWalkWorkoutMirror.shared.latest() else { return }
                self.receive(snapshot, transport: "healthkit-mirror")
            }
        }
    }
    override func stopObserving() { hasListeners = false }

    @objc(sendGolfDemo:resolver:rejecter:)
    func sendGolfDemo(_ payload: [String: Any], resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG
        guard WCSession.isSupported(), ["golf-demo-v1", "golf-osm-preview-v1", "golf-round-v1", "golf-permitted-round-v1"].contains(payload["type"] as? String ?? ""), payload["schema"] as? Int == 1 else { resolve(["accepted": false]); return }
        let session = WCSession.default
        if payload["type"] as? String == "golf-round-v1", payload["action"] as? String == "end", payload["simulated"] as? Bool == true {
            // Only a public-data tombstone may be queued. Never queue course data or replace walking context.
            let tombstone: [String: Any] = ["type":"golf-round-v1", "schema":1, "simulated":true, "action":"end", "clear":true, "revision":payload["revision"] ?? 0, "sentAt":payload["sentAt"] ?? 0]
            if session.activationState == .activated {
                session.transferUserInfo(tombstone)
                if session.isReachable { session.sendMessage(tombstone, replyHandler: { reply in resolve(["accepted":reply["accepted"] as? Bool ?? false]) }, errorHandler: { _ in resolve(["accepted":true,"reason":"end-queued"]) }) }
                else { resolve(["accepted":true,"reason":"end-queued"]) }
                return
            }
            pendingGolfRoundEnd = tombstone
            session.activate(); resolve(["accepted":false,"reason":"end-awaiting-activation"]); return
        }
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable else { resolve(["accepted": false, "reason": "unreachable"]); return }
        // Message only: never replace walking applicationContext or queue retained Golf data.
        session.sendMessage(payload, replyHandler: { reply in resolve(["accepted": reply["accepted"] as? Bool ?? false]) }, errorHandler: { _ in resolve(["accepted": false, "reason": "delivery-failed"]) })
        #else
        resolve(["accepted": false, "reason": "development-only"])
        #endif
    }

    @objc(status:rejecter:)
    func status(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        resolve(connectionStatus())
    }

    @objc(readLatestSnapshot:rejecter:)
    func readLatestSnapshot(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        if #available(iOS 17.0, *) {
            Task { @MainActor [weak self] in
                let mirrored = SoulWalkWorkoutMirror.shared.latest()
                let snapshot = mirrored ?? (self?.latestSnapshot.isEmpty == false ? self?.latestSnapshot : nil)
                resolve(["snapshot": snapshot as Any? ?? NSNull(),
                         "receipt": mirrored == nil ? self?.lastSnapshotReceipt ?? ["outcome": "none"] : ["outcome": "cached", "transport": "healthkit-mirror", "state": mirrored?["state"] ?? "unknown"]])
            }
        } else {
            resolve(["snapshot": latestSnapshot.isEmpty ? NSNull() : latestSnapshot as Any,
                     "receipt": lastSnapshotReceipt])
        }
    }

    @objc(startMirroredWorkout:rejecter:)
    func startMirroredWorkout(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard #available(iOS 17.0, *) else {
            resolve(["status": "unavailable", "reason": "Synchronized Apple Watch workouts require iOS 17 or later."])
            return
        }
        Task { @MainActor in
            SoulWalkWorkoutMirror.shared.launchWatchWorkout { success, reason in
                resolve(["status": success ? "launched" : "failed", "reason": reason ?? ""])
            }
        }
    }

    @objc(performMirroredCommand:resolver:rejecter:)
    func performMirroredCommand(_ command: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard #available(iOS 17.0, *),
              let action = command["action"] as? String,
              let sessionID = command["sessionId"] as? String,
              UUID(uuidString: sessionID) != nil else {
            resolve(["status": "unavailable", "reason": "No supported HealthKit mirrored workout is available."])
            return
        }
        let sequence = command["sequence"] as? Int ?? 0
        Task { @MainActor in
            SoulWalkWorkoutMirror.shared.perform(action: action, sessionID: sessionID, sequence: sequence) { success, reason, snapshot in
                var result: [String: Any] = ["status": success ? "acknowledged" : "failed", "reason": reason ?? ""]
                if let snapshot { result["snapshot"] = snapshot }
                resolve(result)
            }
        }
    }

    @objc(retryConnection:rejecter:)
    func retryConnection(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard WCSession.isSupported() else { resolve(connectionStatus()); return }
        let session = WCSession.default
        session.delegate = self
        if session.activationState != .activated { session.activate() }
        syncLogger.info("retry activation=\(self.activationName(session.activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        resolve(connectionStatus())
    }

    @objc(sendCommand:resolver:rejecter:)
    func sendCommand(_ command: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard WCSession.isSupported() else { resolve(["status": "unavailable"]); return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else {
            resolve(["status": "unavailable", "connection": connectionStatus()]); return
        }
        guard let action = command["action"] as? String,
              let sessionId = command["sessionId"] as? String,
              UUID(uuidString: sessionId) != nil else {
            resolve(["status": "rejected", "reason": "invalid-command"]); return
        }
        if action == "start" && !session.isReachable {
            resolve(["status": "unreachable", "connection": connectionStatus()]); return
        }
        let message: [String: Any] = ["type": "command", "action": action, "sessionId": sessionId,
                                      "sequence": (command["sequence"] as? Int) ?? 1,
                                      "origin": "iphone", "sentAt": ISO8601DateFormatter().string(from: Date())]
        syncLogger.info("tx action=\(action, privacy: .public) sequence=\((command["sequence"] as? Int) ?? 1) reachable=\(session.isReachable)")
        if session.isReachable {
            session.sendMessage(message, replyHandler: { [weak self] reply in
            Task { @MainActor in
                guard let self else { return }
                    let snapshot = reply["snapshot"] as? [String: Any]
                let acceptedSnapshot = snapshot.map { self.receive($0, transport: "message-reply") } ?? false
                self.syncLogger.info("reply action=\(action, privacy: .public) accepted=\(reply["accepted"] as? Bool ?? false) state=\((reply["snapshot"] as? [String: Any])?["state"] as? String ?? "unknown", privacy: .public)")
                    var result: [String: Any] = ["status": (reply["accepted"] as? Bool == true) ? "acknowledged" : "rejected",
                                                "reason": reply["reason"] as? String ?? "", "connection": self.connectionStatus()]
                    if acceptedSnapshot, let snapshot { result["snapshot"] = snapshot }
                    resolve(result)
                }
            }, errorHandler: { error in
                DispatchQueue.main.async {
                    if action != "start" {
                        // A lost reply is ambiguous. The Watch deduplicates this sequence if delivery succeeded.
                        session.transferUserInfo(message)
                        self.syncLogger.notice("queued action=\(action, privacy: .public) after sendMessage error")
                        resolve(["status": "queued", "message": "Watch acknowledgement was delayed; command queued safely."])
                    } else {
                        resolve(["status": "failed", "message": error.localizedDescription])
                    }
                }
            })
        } else if action != "start" {
            session.transferUserInfo(message)
            syncLogger.notice("queued action=\(action, privacy: .public) reachable=false")
            resolve(["status": "queued", "connection": connectionStatus()])
        } else {
            resolve(["status": "unreachable", "connection": connectionStatus()])
        }
    }

    private func connectionStatus() -> [String: Any] {
        guard WCSession.isSupported() else { return ["supported": false, "activationState": "unsupported", "activated": false, "paired": false, "appInstalled": false, "reachable": false] }
        let s = WCSession.default
        return ["supported": true, "activationState": activationName(s.activationState), "activated": s.activationState == .activated, "paired": s.isPaired,
                "appInstalled": s.isWatchAppInstalled, "reachable": s.isReachable]
    }
    private func activationName(_ state: WCSessionActivationState) -> String {
        switch state { case .notActivated: return "notActivated"; case .inactive: return "inactive"; case .activated: return "activated"; @unknown default: return "unknown" }
    }
    private func publishStatus() {
        guard hasListeners else { return }
        let s = WCSession.default
        syncLogger.info("status activation=\(self.activationName(s.activationState), privacy: .public) paired=\(s.isPaired) installed=\(s.isWatchAppInstalled) reachable=\(s.isReachable)")
        sendEvent(withName: "onSoulWalkWatchWorkout", body: ["type": "connection", "connection": connectionStatus()])
    }
    @discardableResult
    @MainActor
    private func receive(_ snapshot: [String: Any], transport: String) -> Bool {
        if #available(iOS 17.0, *), transport != "healthkit-mirror", SoulWalkWorkoutMirror.shared.hasLiveSession {
            logReceive("rx ignored transport=\(transport) reason=healthkit-mirror-is-authoritative", key: "mirror-authoritative:\(transport)")
            return false
        }
        guard let id = snapshot["sessionId"] as? String, UUID(uuidString: id) != nil,
              let rev = snapshot["revision"] as? Int, rev > 0 else {
            lastSnapshotReceipt = ["outcome": "rejected", "reason": "invalid-snapshot", "transport": transport]
            logReceive("rx rejected transport=\(transport) reason=invalid-snapshot", key: "invalid:\(transport)")
            return false
        }
        if retiredSessionIds.contains(id) {
            lastSnapshotReceipt = ["outcome": "rejected", "reason": "retired-session", "transport": transport,
                                   "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
            logReceive("rx rejected transport=\(transport) reason=retired-session state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev)", key: "\(id):\(transport):retired")
            return false
        }
        guard rev > (revisionsBySession[id] ?? 0) else {
            lastSnapshotReceipt = ["outcome": "rejected", "reason": "stale-revision", "transport": transport,
                                   "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
            logReceive("rx rejected transport=\(transport) reason=stale-revision state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev)", key: "\(id):\(transport):stale")
            return false
        }
        if let old = currentSessionId, old != id {
            let oldState = latestSnapshot["state"] as? String ?? ""
            if ["starting", "active", "pausing", "paused", "resuming", "finishing"].contains(oldState) {
                lastSnapshotReceipt = ["outcome": "rejected", "reason": "another-session-active", "transport": transport,
                                       "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
                logReceive("rx rejected transport=\(transport) reason=another-session-active state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev)", key: "\(id):\(transport):active-session")
                return false
            }
            if let priorStart = latestSnapshot["startedAt"] as? String,
               let incomingStart = snapshot["startedAt"] as? String,
               let priorDate = ISO8601DateFormatter().date(from: priorStart),
               let incomingDate = ISO8601DateFormatter().date(from: incomingStart),
               incomingDate < priorDate {
                lastSnapshotReceipt = ["outcome": "rejected", "reason": "older-session", "transport": transport,
                                       "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
                logReceive("rx rejected transport=\(transport) reason=older-session state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev)", key: "\(id):\(transport):older")
                return false
            }
            retiredSessionIds.insert(old)
            if retiredSessionIds.count > 128, let one = retiredSessionIds.first { retiredSessionIds.remove(one) }
        }
        currentSessionId = id
        revisionsBySession[id] = rev
        latestSnapshot = snapshot
        lastSnapshotReceipt = ["outcome": hasListeners ? "emitted" : "cached", "transport": transport,
                               "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
        logReceive("rx accepted transport=\(transport) state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev) listeners=\(hasListeners)", key: "\(id):\(transport):\(snapshot["state"] as? String ?? "unknown")")
        if hasListeners { sendEvent(withName: "onSoulWalkWatchWorkout", body: ["type": "snapshot", "snapshot": snapshot]) }
        return true
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler: @escaping ([String : Any]) -> Void) {
        if message["type"] as? String == "soulgolf-watch-installation-v1" { replyHandler(["accepted": SoulGolfPairedWatch.receive(message, session: session)]); return }
        guard message["type"] as? String == "snapshot" else { replyHandler(["accepted": false, "reason": "unsupported-message"]); return }
        Task { @MainActor in
            let accepted = self.receive(message, transport: "message")
            replyHandler(["accepted": accepted])
        }
    }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String : Any]) {
        if let snapshot = applicationContext["snapshot"] as? [String: Any] { Task { @MainActor in self.receive(snapshot, transport: "application-context") } }
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String : Any] = [:]) {
        if let snapshot = userInfo["snapshot"] as? [String: Any] { Task { @MainActor in self.receive(snapshot, transport: "user-info") } }
    }
    func sessionReachabilityDidChange(_ session: WCSession) {
        syncLogger.info("reachability changed activation=\(self.activationName(session.activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        DispatchQueue.main.async { self.publishStatus() }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated, let end = pendingGolfRoundEnd { pendingGolfRoundEnd = nil; session.transferUserInfo(end) }

        if let error {
            let value = error as NSError
            syncLogger.error("activation failed state=\(self.activationName(activationState), privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
        } else {
            syncLogger.info("activation complete state=\(self.activationName(activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        }
        DispatchQueue.main.async { self.publishStatus() }
    }
    func sessionDidBecomeInactive(_ session: WCSession) { SoulGolfPairedWatch.clear(); syncLogger.info("session became inactive") }
    func sessionDidDeactivate(_ session: WCSession) { SoulGolfPairedWatch.clear(); syncLogger.info("session deactivated; reactivating"); session.activate() }
}
