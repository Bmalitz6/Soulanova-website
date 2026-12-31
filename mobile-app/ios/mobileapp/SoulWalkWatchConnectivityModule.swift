import Foundation
import WatchConnectivity
import React
import os
import Security
import CryptoKit
import UIKit
import CoreFoundation

/// Shared volatile iPhone-to-Watch transport for synthetic fixtures and
/// already-authorized real course packets. Callers keep their own strict
/// payload, source-permission and acknowledgement validation; this helper
/// provides only the proven reachable `sendMessage` channel and never queues
/// course facts or updates application context.
enum SoulGolfReachableWatchTransport {
    enum Failure: Error { case unavailable, replyTimedOut }

    static func send(_ payload: [String: Any], on session: WCSession, timeout: TimeInterval? = nil,
                     completion: @escaping (Result<[String: Any], Failure>) -> Void) {
        guard WCSession.isSupported(), session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled, session.isReachable else {
            completion(.failure(.unavailable)); return
        }
        let gate = SoulGolfPingCompletionGate()
        if let timeout {
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + timeout) {
                if gate.claim() { completion(.failure(.replyTimedOut)) }
            }
        }
        session.sendMessage(payload, replyHandler: { reply in
            if gate.claim() { completion(.success(reply)) }
        }, errorHandler: { _ in
            if gate.claim() { completion(.failure(.unavailable)) }
        })
    }
}

private final class SoulGolfPingCompletionGate: @unchecked Sendable {
    private let lock = NSLock()
    private var didComplete = false

    func claim() -> Bool {
        lock.lock(); defer { lock.unlock() }
        guard !didComplete else { return false }
        didComplete = true
        return true
    }
}

@objc(SoulWalkWatchConnectivityModule)
final class SoulWalkWatchConnectivityModule: RCTEventEmitter, WCSessionDelegate {
    private let syncLogger = Logger(subsystem: "com.soulanova.wellness", category: "WorkoutSync")
    private let listenerStateLock = NSLock()
    private var listenerState = false
    private var hasListeners: Bool {
        listenerStateLock.lock(); defer { listenerStateLock.unlock() }
        return listenerState
    }
    private func setHasListeners(_ value: Bool) {
        listenerStateLock.lock(); defer { listenerStateLock.unlock() }
        listenerState = value
    }
    private var manualGolfCard: [String: Any]?
    private var manualGolfMember: String?
    private var manualGolfRound: String?
    private var lastManualGolfIssuedAt: Int64 = 0
    private var manualGolfReplies: [String: ([String: Any]) -> Void] = [:]
    private var pendingGolfRoundEnd: [String: Any]?
    private let golfNextHoleLock = NSLock()
    private var acceptedGolfNextHoleRequests = Set<String>()
    private var pendingGolfNextHoleReplies: [String: ([String: Any]) -> Void] = [:]
    // Watch revisions are local to its process and can reset after a Watch app
    // restart. Compare revisions per stable workout ID, never globally.
    private var revisionsBySession: [String: Int] = [:]
    private var retiredSessionIds = Set<String>()
    private func positiveRevision(_ value: Any?) -> Int64? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.isFinite, number.doubleValue.rounded(.towardZero) == number.doubleValue,
              number.doubleValue > 0, number.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return number.int64Value
    }
    private var currentSessionId: String?
    private var latestSnapshot: [String: Any] = [:]
    private var lastSnapshotReceipt: [String: Any] = ["outcome": "none"]
    private let pairingProofStatusLock = NSLock()
    private var lastWatchPairingProofOutcome = "not-received"
    private let lifecycleStatusLock = NSLock()
    private var lastActivationCallbackAt: Int64?
    private var lastActivationCallbackState = "not-received"
    private var lastActivationCallbackErrorCode: Int?
    private var lastReachabilityCallbackAt: Int64?
    private var lastReachabilityCallbackValue: Bool?
    private var lastPhonePingAt: Int64?
    private var lastPhonePingOutcome = "not-attempted"
    private var loggedReceiveSignatures = Set<String>()
    private var mirrorObserver: NSObjectProtocol?

    private func logReceive(_ message: String, key: String) {
        guard loggedReceiveSignatures.insert(key).inserted else { return }
        if loggedReceiveSignatures.count > 256 { loggedReceiveSignatures.removeAll(keepingCapacity: true) }
        syncLogger.info("\(message, privacy: .public)")
    }

    private func watchPairingProofOutcome() -> String {
        pairingProofStatusLock.lock(); defer { pairingProofStatusLock.unlock() }
        return lastWatchPairingProofOutcome
    }

    private func recordActivationCallback(_ state: WCSessionActivationState, errorCode: Int?) {
        lifecycleStatusLock.lock(); defer { lifecycleStatusLock.unlock() }
        lastActivationCallbackAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastActivationCallbackState = activationName(state)
        lastActivationCallbackErrorCode = errorCode
    }

    private func recordReachabilityCallback(_ reachable: Bool) {
        lifecycleStatusLock.lock(); defer { lifecycleStatusLock.unlock() }
        lastReachabilityCallbackAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastReachabilityCallbackValue = reachable
    }

    private func recordPhonePing(_ outcome: String) {
        lifecycleStatusLock.lock(); defer { lifecycleStatusLock.unlock() }
        lastPhonePingAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastPhonePingOutcome = outcome
    }

    private func sanitizedPingTransportError(_ error: Error) -> [String: Any] {
        let value = error as NSError
        let domain = value.domain.range(of: "^[A-Za-z0-9._-]{1,80}$", options: .regularExpression) == nil ? "Other" : value.domain
        var description = value.localizedDescription
        let redactions: [(String, String)] = [
            (#"(?i)\b(?:https?|file)://[^\s]+"#, "[url]"),
            (#"\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b"#, "[id]"),
            (#"/(?:private/)?(?:var|Users|tmp)/[^\s]+"#, "[path]"),
            (#"\b[A-Za-z0-9+/_=-]{40,}\b"#, "[redacted]")
        ]
        for (pattern, replacement) in redactions {
            description = description.replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
        }
        description = String(String.UnicodeScalarView(description.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }).prefix(180))
        return ["domain": domain, "code": value.code, "description": description.isEmpty ? "Transport error" : description]
    }

    private func lifecycleStatus() -> [String: Any] {
        lifecycleStatusLock.lock(); defer { lifecycleStatusLock.unlock() }
        return [
            "lastActivationCallbackAt": lastActivationCallbackAt as Any? ?? NSNull(),
            "lastActivationCallbackState": lastActivationCallbackState,
            "lastActivationCallbackErrorCode": lastActivationCallbackErrorCode as Any? ?? NSNull(),
            "lastReachabilityCallbackAt": lastReachabilityCallbackAt as Any? ?? NSNull(),
            "lastReachabilityCallbackReachable": lastReachabilityCallbackValue as Any? ?? NSNull(),
            "lastPhonePingAt": lastPhonePingAt as Any? ?? NSNull(),
            "lastPhonePingOutcome": lastPhonePingOutcome
        ]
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
    override func supportedEvents() -> [String]! { ["onSoulWalkWatchWorkout", "onSoulGolfRoundEvent", "onSoulGolfRoundNextHole", "onSoulGolfManualWatchScore", "onSoulGolfWatchRefresh", "onSoulGolfShotsChanged"] }

    private func receiveSoulGolfNextHoleRequest(_ message:[String:Any],session:WCSession,replyHandler:@escaping ([String:Any])->Void)->Bool {
        guard session === WCSession.default,session.activationState == .activated,session.isPaired,session.isWatchAppInstalled,
              hasListeners,message["type"] as? String=="soulgolf-round-next-hole-v1",
              Set(message.keys)==Set(["type","requestId","memberId","roundId","publicId","courseId","teeId","currentHole","nextHole","occurredAt"]),
              let requestId=message["requestId"] as? String,UUID(uuidString:requestId) != nil,
              let member=message["memberId"] as? String,UUID(uuidString:member) != nil,
              let round=message["roundId"] as? String,round.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let publicId=message["publicId"] as? String,publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let courseId=message["courseId"] as? String,!courseId.isEmpty,courseId.utf8.count<=150,
              let teeId=message["teeId"] as? String,!teeId.isEmpty,teeId.utf8.count<=150,
              let currentHole=message["currentHole"] as? Int,(1...17).contains(currentHole),
              let nextHole=message["nextHole"] as? Int,nextHole==currentHole+1,
              let occurredAt=message["occurredAt"] as? Int64 else{return false}
        let now=Int64(Date().timeIntervalSince1970*1000)
        guard occurredAt<=now+5_000,occurredAt>=now-120_000,
              let root=try? FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:false).appendingPathComponent("SoulGolfRoundBindings",isDirectory:true),
              let bindings=try? SoulGolfRoundBindingStore(directory:root),
              let binding=try? bindings.binding(roundId:round),binding.schemaVersion==2,
              binding.memberScope==member,binding.publicId==publicId,binding.roundId==round,
              binding.courseId==courseId,binding.teeId==teeId,binding.holeNumber==currentHole,
              occurredAt<=binding.acceptEventsThrough else{return false}
        golfNextHoleLock.lock()
        let inserted=acceptedGolfNextHoleRequests.insert(requestId).inserted
        if acceptedGolfNextHoleRequests.count>128,let first=acceptedGolfNextHoleRequests.first{acceptedGolfNextHoleRequests.remove(first)}
        if inserted { pendingGolfNextHoleReplies[requestId]=replyHandler }
        golfNextHoleLock.unlock()
        guard inserted else{return false}
        DispatchQueue.main.async { [weak self] in self?.sendEvent(withName:"onSoulGolfRoundNextHole",body:["requestId":requestId,"memberId":member,"roundId":round,"publicId":publicId,"courseId":courseId,"teeId":teeId,"currentHole":currentHole,"nextHole":nextHole]) }
        DispatchQueue.main.asyncAfter(deadline:.now()+8) { [weak self] in self?.resolveGolfNextHoleRequest(requestId,accepted:false,reason:"phone_navigation_timeout") }
        return true
    }

    private func resolveGolfNextHoleRequest(_ requestId:String,accepted:Bool,reason:String?=nil) {
        golfNextHoleLock.lock();let reply=pendingGolfNextHoleReplies.removeValue(forKey:requestId);golfNextHoleLock.unlock()
        guard let reply else{return}
        reply(accepted ? ["accepted":true] : ["accepted":false,"reason":reason ?? "phone_navigation_not_applied"])
    }

    @objc(completeGolfNextHoleRequest:accepted:resolver:rejecter:)
    func completeGolfNextHoleRequest(_ requestId:String,accepted:Bool,resolve:RCTPromiseResolveBlock,reject:RCTPromiseRejectBlock) {
        guard UUID(uuidString:requestId) != nil else { reject("invalid_request","Invalid next-hole request identity.",nil);return }
        golfNextHoleLock.lock();let exists=pendingGolfNextHoleReplies[requestId] != nil;golfNextHoleLock.unlock()
        guard exists else { resolve(["accepted":false,"reason":"request_expired_or_already_completed"]);return }
        resolveGolfNextHoleRequest(requestId,accepted:accepted)
        resolve(["accepted":true])
    }

    // Send the manual card while foregrounded. The Watch keeps the current hole
    // map in memory after the live scoring deadline passes.
    @objc(setManualGolfCard:resolver:rejecter:)
    func setManualGolfCard(_ input: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            let session = WCSession.default
            if input["clear"] as? Bool == true {
                guard input["token"] as? String == self.manualGolfCard?["token"] as? String else { resolve(false); return }
                let token = self.manualGolfCard?["token"]
                self.manualGolfCard = nil; self.manualGolfMember = nil; self.manualGolfRound = nil
                if session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, let token {
                    let clear: [String: Any] = ["type":"soulgolf-manual-clear-v1","token":token]
                    if session.isReachable {
                        session.sendMessage(clear, replyHandler:nil,errorHandler:{ _ in session.transferUserInfo(clear) })
                    } else {
                        session.transferUserInfo(clear)
                    }
                }
                resolve(true); return
            }
            guard let member=input["memberScope"] as? String, UUID(uuidString:member) != nil,
                  let round=input["roundId"] as? String, round.hasPrefix("phone:"),
                  let token=input["token"] as? String, UUID(uuidString:token) != nil,
                  let hole=input["hole"] as? Int, let count=input["count"] as? Int,
                  [9,18].contains(count), (1...count).contains(hole),
                  let strokes=input["strokes"] as? Int, (0...30).contains(strokes),
                  let putts=input["putts"] as? Int, (0...10).contains(putts),
                  let penalties=input["penalties"] as? Int, (0...10).contains(penalties),
                  (try? self.phoneRoundExists(memberScope:member,roundId:round,manualOnly:true)) == true else {
                reject("MANUAL_GOLF_INVALID","The manual round could not be verified.",nil); return
            }
            let now = Date()
            let issuedAt = max(self.lastManualGolfIssuedAt + 1, Int64(now.timeIntervalSince1970 * 1000))
            self.lastManualGolfIssuedAt = issuedAt
            var card:[String:Any]=["type":"soulgolf-manual-card-v1","token":token,"hole":hole,"count":count,
               "strokes":strokes,"putts":putts,"penalties":penalties,
               "expiresAt":issuedAt + 25_000,
               "displayExpiresAt":Int64(now.addingTimeInterval(6 * 60 * 60).timeIntervalSince1970*1000)]
            if let image = input["holeImage"] as? String, image.utf8.count <= 8_192 {
                card["holeImage"] = image
            }
            if let preview=input["riverbend"] as? String, preview.utf8.count <= 32_768 {
                card["riverbend"]=preview
            }
            if let name=input["courseName"] as? String, !name.isEmpty, name.utf8.count <= 640 {
                card["courseName"]=name
            }
            if let source = input["golfCoreSourceURL"] as? String, source.utf8.count <= 500 {
                card["golfCoreSourceURL"] = source
            }
            if let yards=input["yards"] as? Int, (1...1500).contains(yards) {
                card["yards"]=yards
                if let tee=input["teeName"] as? String, !tee.isEmpty, tee.utf8.count <= 320 {
                    card["teeName"]=tee
                }
            }
            if let reading = input["displayYardage"] as? [String: Any],
               let green = reading["greenYards"] as? Int, (0...2200).contains(green),
               let from = reading["greenFrom"] as? String, ["gps", "ball", "map"].contains(from) {
                var display: [String: Any] = ["greenYards": green, "greenFrom": from]
                if let target = reading["targetYards"] as? Int, (0...2200).contains(target) {
                    display["targetYards"] = target
                }
                card["displayYardage"] = display
            }
            if let par=input["par"] as? Int, (3...6).contains(par) { card["par"]=par }
            if let scorecard = input["scorecard"] as? String, scorecard.utf8.count <= 42_000,
               SoulGolfManualWatchScorecard.validRoundId(round) {
                card["scorecard"] = scorecard
                card["roundId"] = round
                card["memberScope"] = member
                card["mapsPreparing"] = input["mapsPreparing"] as? Bool ?? false
                if let clubs = input["shotClubs"] as? [[String: String]],
                   (1...18).contains(clubs.count),
                   let data = try? JSONSerialization.data(withJSONObject: clubs),
                   let validated = try? JSONDecoder().decode([SoulGolfShotClub].self, from: data),
                   validated.allSatisfy(\.isValid), Set(validated.map(\.id)).count == validated.count {
                    card["shotClubs"] = clubs
                }
                // The full round carries each hole's image descriptor. The
                // legacy outline is optional and can dwarf the whole scorecard.
                card.removeValue(forKey: "riverbend")
            }
            self.manualGolfMember=member
            self.manualGolfRound=round
            self.manualGolfCard=card
            if WCSession.isSupported() {
                if session.delegate !== self { session.delegate = self }
                if session.activationState != .activated { session.activate() }
                self.publishManualGolfCard(to: session) { status in resolve(status) }
            } else {
                resolve("disconnected")
            }
        }
    }

    private func activeManualGolfCard() -> [String: Any]? {
        guard let member = manualGolfMember, let round = manualGolfRound, let card = manualGolfCard,
              let expires = card["expiresAt"] as? Int64, expires > Int64(Date().timeIntervalSince1970 * 1000),
              (try? phoneRoundExists(memberScope: member, roundId: round, manualOnly: true)) == true else { return nil }
        return card
    }

    private func publishManualGolfCard(to session: WCSession, completion: ((String) -> Void)? = nil) {
        guard UIApplication.shared.applicationState == .active,
              session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable,
              let card = activeManualGolfCard() else {
            completion?("disconnected")
            return
        }
        let reply: (([String: Any]) -> Void)? = completion.map { complete in
            { response in
                if response["roundReady"] as? Bool == true { complete("round-ready") }
                else { complete(response["accepted"] as? Bool == true ? "received" : "reachable") }
            }
        }
        session.sendMessage(card, replyHandler: reply, errorHandler: { [weak self] error in
            self?.syncLogger.error("Manual Golf card delivery failed, code=\((error as NSError).code)")
            completion?("reachable")
        })
    }

    @objc(readManualWatchScorecards:resolver:rejecter:)
    func readManualWatchScorecards(_ input: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active, WCSession.isSupported(),
                  let member = input["memberScope"] as? String, UUID(uuidString: member) != nil,
                  let ids = input["roundIds"] as? [String], (1...12).contains(ids.count),
                  Set(ids).count == ids.count, ids.allSatisfy(SoulGolfManualWatchScorecard.validRoundId) else {
                resolve([]); return
            }
            let requestId = UUID().uuidString
            SoulGolfReachableWatchTransport.send(
                ["type": "soulgolf-manual-scorecards-v1", "requestId": requestId, "memberScope": member, "roundIds": ids],
                on: WCSession.default, timeout: 3
            ) { result in
                let now = Int64(Date().timeIntervalSince1970 * 1000)
                guard case let .success(reply) = result, reply["requestId"] as? String == requestId,
                      let data = reply["data"] as? Data, data.count <= 36_000,
                      let records = try? JSONDecoder().decode([SoulGolfManualWatchScorecard].self, from: data),
                      records.count <= ids.count, Set(records.map(\.roundId)).count == records.count,
                      records.allSatisfy({ ids.contains($0.roundId) && $0.isValid(now: now) }),
                      let output = try? JSONSerialization.jsonObject(with: data) else {
                    resolve([]); return
                }
                resolve(output)
            }
        }
    }

    @objc(completeManualGolfScore:accepted:roundComplete:)
    func completeManualGolfScore(_ requestId: String, accepted: Bool, roundComplete: Bool) {
        DispatchQueue.main.async {
            self.manualGolfReplies.removeValue(forKey: requestId)?([
                "accepted": accepted, "roundComplete": accepted && roundComplete,
            ])
        }
    }

    private func receiveManualGolf(_ message:[String:Any], session:WCSession, reply:@escaping ([String:Any])->Void) {
        DispatchQueue.main.async {
            guard session === WCSession.default, session.activationState == .activated, session.isPaired,
                  session.isWatchAppInstalled else { reply(["accepted":false]);return }
            let activeCard = self.activeManualGolfCard()
            if message["type"] as? String=="soulgolf-manual-get-v1" {
                if let card = activeCard {
                    reply(["accepted":true,"card":card])
                } else {
                    reply(["accepted":false,"inactive":UIApplication.shared.applicationState == .active])
                }
                return
            }
            guard let card = activeCard, let member = self.manualGolfMember, self.hasListeners, self.manualGolfReplies.isEmpty,
                  let id=message["requestId"] as? String, UUID(uuidString:id) != nil,
                  let token=message["token"] as? String, token==card["token"] as? String,
                  let hole=message["hole"] as? Int, hole==card["hole"] as? Int,
                  let strokes=message["strokes"] as? Int, (1...30).contains(strokes),
                  let putts=message["putts"] as? Int, (0...min(10,strokes)).contains(putts),
                  let penalties=message["penalties"] as? Int, (0...min(10,strokes)).contains(penalties) else { reply(["accepted":false]);return }
            self.manualGolfReplies[id]=reply
            self.sendEvent(withName:"onSoulGolfManualWatchScore",body:["memberScope":member,"requestId":id,"token":token,
                "hole":hole,"strokes":strokes,"putts":putts,"penalties":penalties])
            DispatchQueue.main.asyncAfter(deadline:.now()+12) {
                self.manualGolfReplies.removeValue(forKey:id)?(["accepted":false])
            }
        }
    }

    private func receiveSoulGolfRoundEvent(_ message: [String: Any], session: WCSession) -> Bool {
        guard session === WCSession.default, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled,
              message["type"] as? String == "soulgolf-round-event-v1",
              let raw = message["event"] as? [String: Any],
              Set(["schemaVersion", "id", "roundId", "publicId", "sequence", "kind", "puttFeet", "teeClubId", "bunkerShots", "penalties", "occurredAt"]).isSubset(of: Set(raw.keys)),
              Set(raw.keys).isSubset(of: ["schemaVersion", "id", "roundId", "publicId", "sequence", "kind", "hole", "strokes", "putts", "puttFeet", "teeClubId", "fairway", "bunkerShots", "penalties", "occurredAt"]),
              let bytes = try? JSONSerialization.data(withJSONObject: raw),
              let event = try? JSONDecoder().decode(SoulGolfRoundEvent.self, from: bytes),
              (try? event.validate()) != nil else { return false }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard event.occurredAt <= now + 300_000,
              let root = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundBindings", isDirectory: true),
              let bindings = try? SoulGolfRoundBindingStore(directory: root),
              let binding = try? bindings.binding(roundId: event.roundId),
              binding.memberScope.utf8.count <= 200, binding.publicId == event.publicId,
              binding.roundId == event.roundId, event.occurredAt <= binding.acceptEventsThrough else { return false }
        let eventsRoot = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
        let serviceSuffix = SoulGolfWatchVault.subject([binding.memberScope]).prefix(32)
        guard let eventsRoot,
              let journal = try? SoulGolfRoundJournal(directory: eventsRoot, keychainService: "com.soulanova.golf.round.\(serviceSuffix)"),
              let merged = try? journal.merge([event], roundId: event.roundId) else { return false }
        if hasListeners {
            let values = merged.compactMap { value -> Any? in guard let bytes = try? JSONEncoder().encode(value) else { return nil }; return try? JSONSerialization.jsonObject(with: bytes) }
            DispatchQueue.main.async { [weak self] in self?.sendEvent(withName: "onSoulGolfRoundEvent", body: ["roundId": event.roundId, "events": values]) }
        }
        return true
    }

    private func phoneRoundVault(memberScope: String, createDirectory: Bool) throws -> SoulGolfWatchVault {
        guard memberScope.range(of: "^[0-9a-fA-F-]{36}$", options: .regularExpression) != nil else { throw SoulGolfRoundEvent.Failure.invalid }
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: createDirectory).appendingPathComponent("SoulGolfPhoneRounds", isDirectory: true)
        if createDirectory { try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete, .posixPermissions: 0o700]) }
        let suffix = SoulGolfWatchVault.subject(["soulanova-phone-rounds-v1", memberScope]).prefix(32)
        return try SoulGolfWatchVault(directory: root, service: "com.soulanova.golf.phone-rounds.\(suffix)", prepareStorage: createDirectory)
    }

    private static let phoneRoundSnapshotMaxBytes = 1_900_000

    private func shotRoundIsAvailable(member: String, roundId: String, hole: Int? = nil, active: Bool = false) throws -> Bool {
        let vault = try phoneRoundVault(memberScope: member, createDirectory: false)
        let key = SoulGolfWatchVault.subject(["soulanova-phone-rounds-data-v1", member])
        guard let data = try vault.get(key), data.count <= Self.phoneRoundSnapshotMaxBytes,
              let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              value["schemaVersion"] as? String == "soulanova.phone-field-rounds.v1",
              value["memberScope"] as? String == member,
              let rounds = value["rounds"] as? [[String: Any]],
              let round = rounds.first(where: { $0["id"] as? String == roundId && $0["memberId"] as? String == member }),
              round["deletion"] == nil || round["deletion"] is NSNull else { return false }
        let count = round["holesToPlay"] as? Int ?? 18
        guard [9, 18].contains(count), hole.map({ (1...count).contains($0) }) ?? true else { return false }
        if active { return round["completedAt"] is NSNull && round["isActive"] as? Bool != false }
        return true
    }

    private func shotLogJSON(_ log: SoulGolfShotLog) throws -> Any {
        try JSONSerialization.jsonObject(with: JSONEncoder().encode(log))
    }

    @objc(readGolfShotHistory:resolver:rejecter:)
    func readGolfShotHistory(_ input: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            do {
                guard let member = input["memberScope"] as? String else { throw SoulGolfShotFailure.invalid }
                resolve(try self.shotLogJSON(SoulGolfShotStore(member: member).read()))
            } catch { reject("GOLF_SHOTS_UNAVAILABLE", "Your encrypted shot history could not be opened.", nil) }
        }
    }

    @objc(writeGolfShotHistory:resolver:rejecter:)
    func writeGolfShotHistory(_ input: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            do {
                guard let member = input["memberScope"] as? String,
                      let expected = input["expectedRevision"] as? Int,
                      let value = input["log"], JSONSerialization.isValidJSONObject(value) else { throw SoulGolfShotFailure.invalid }
                let proposed = try JSONDecoder().decode(SoulGolfShotLog.self, from: JSONSerialization.data(withJSONObject: value))
                let store = try SoulGolfShotStore(member: member)
                let previous = try store.read()
                guard previous.revision == expected else { throw SoulGolfShotFailure.conflict }
                guard proposed.records.starts(with: previous.records) else { throw SoulGolfShotFailure.invalid }
                for record in proposed.records.dropFirst(previous.records.count) {
                    guard record.device == "phone",
                          try self.shotRoundIsAvailable(member: member, roundId: record.roundId, hole: record.hole, active: true)
                    else { throw SoulGolfShotFailure.invalid }
                }
                for pending in proposed.pending where !previous.pending.contains(pending) {
                    guard pending.wristRate == nil, pending.estimatedSpeedMph == nil,
                          try self.shotRoundIsAvailable(member: member, roundId: pending.roundId, hole: pending.hole, active: true)
                    else { throw SoulGolfShotFailure.invalid }
                }
                let saved = try store.commit(proposed, expectedRevision: expected)
                resolve(try self.shotLogJSON(saved))
            } catch SoulGolfShotFailure.conflict {
                reject("GOLF_SHOTS_CONFLICT", "Your Watch updated the shot history. Try again.", nil)
            } catch { reject("GOLF_SHOTS_SAVE_FAILED", "The shot could not be saved in encrypted storage. Try again.", nil) }
        }
    }

    // Watch shot records are independently bound to the originating member and
    // an existing phone round. Only completed measurements cross the link.
    private func mergeWatchShotRecords(_ records: [SoulGolfShotRecord], member: String, roundId: String) throws {
        guard UUID(uuidString: member) != nil, SoulGolfManualWatchScorecard.validRoundId(roundId),
              records.count <= 40, records.allSatisfy({
                  $0.device == "watch" && $0.roundId == roundId && $0.isValid(now: SoulGolfShotStore.now)
              }), try shotRoundIsAvailable(member: member, roundId: roundId) else { throw SoulGolfShotFailure.invalid }
        let store = try SoulGolfShotStore(member: member)
        let previous = try store.read()
        var next = previous
        for record in records {
            guard try shotRoundIsAvailable(member: member, roundId: roundId, hole: record.hole) else { throw SoulGolfShotFailure.invalid }
            try next.append(record)
        }
        let saved = try store.commit(next, expectedRevision: previous.revision)
        if saved.revision != previous.revision && hasListeners {
            sendEvent(withName: "onSoulGolfShotsChanged", body: ["memberScope": member, "roundId": roundId])
        }
    }

    private func receiveWatchShot(_ message: [String: Any], session: WCSession) -> Bool {
        guard session === WCSession.default, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled,
              let member = message["memberScope"] as? String,
              let round = message["roundId"] as? String,
              let data = message["data"] as? Data, data.count < 4_096,
              let record = try? JSONDecoder().decode(SoulGolfShotRecord.self, from: data) else { return false }
        do { try mergeWatchShotRecords([record], member: member, roundId: round); return true }
        catch { return false }
    }

    @objc(recoverGolfWatchShots:resolver:rejecter:)
    func recoverGolfWatchShots(_ input: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active,
                  let member = input["memberScope"] as? String, UUID(uuidString: member) != nil,
                  let round = input["roundId"] as? String, SoulGolfManualWatchScorecard.validRoundId(round),
                  let offset = input["offset"] as? Int, (0...SoulGolfShotLog.perRoundCapacity).contains(offset),
                  (try? self.shotRoundIsAvailable(member: member, roundId: round)) == true else { resolve(["available": false]); return }
            let request = UUID().uuidString
            SoulGolfReachableWatchTransport.send(
                ["type": "soulgolf-watch-shots-v1", "requestId": request, "memberScope": member,
                 "roundId": round, "offset": offset], on: WCSession.default, timeout: 3
            ) { result in
                DispatchQueue.main.async {
                    guard case let .success(reply) = result, reply["requestId"] as? String == request,
                          let total = reply["total"] as? Int, (offset...SoulGolfShotLog.perRoundCapacity).contains(total),
                          let data = reply["data"] as? Data, data.count <= 48_000,
                          let records = try? JSONDecoder().decode([SoulGolfShotRecord].self, from: data),
                          records.count == min(40, total - offset) else { resolve(["available": false]); return }
                    do {
                        try self.mergeWatchShotRecords(records, member: member, roundId: round)
                        resolve(["available": true, "nextOffset": offset + records.count, "total": total])
                    } catch { reject("GOLF_SHOTS_IMPORT_FAILED", "Watch shots could not be saved. Your Watch retains its records.", nil) }
                }
            }
        }
    }

    private func phoneRoundExists(memberScope: String, roundId: String, publicId: String? = nil, manualOnly: Bool = false) throws -> Bool {
        let vault = try phoneRoundVault(memberScope: memberScope, createDirectory: false)
        let key = SoulGolfWatchVault.subject(["soulanova-phone-rounds-data-v1", memberScope])
        guard let data = try vault.get(key), data.count <= Self.phoneRoundSnapshotMaxBytes,
              let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              value["schemaVersion"] as? String == "soulanova.phone-field-rounds.v1",
              value["memberScope"] as? String == memberScope,
              let rounds = value["rounds"] as? [[String: Any]] else { return false }
        return rounds.contains { ($0["memberId"] as? String) == memberScope && ($0["id"] as? String) == roundId && (publicId == nil || ($0["publicId"] as? String) == publicId) && (!manualOnly || (($0["publicId"] as? String) == nil && $0["completedAt"] as? String == nil && $0["isActive"] as? Bool == true)) }
    }

    private func phoneRoundJournal(memberScope: String, readOnly: Bool = false) throws -> SoulGolfRoundJournal {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: !readOnly).appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
        let suffix = SoulGolfWatchVault.subject([memberScope]).prefix(32)
        return try SoulGolfRoundJournal(directory: root, keychainService: "com.soulanova.golf.round.\(suffix)", readOnly: readOnly)
    }

    private func serializedRoundEvents(_ events: [SoulGolfRoundEvent]) -> [[String: Any]] {
        events.map { [
            "schemaVersion": $0.schemaVersion, "id": $0.id, "roundId": $0.roundId,
            "publicId": $0.publicId, "sequence": $0.sequence, "kind": $0.kind.rawValue,
            "hole": $0.hole as Any? ?? NSNull(), "strokes": $0.strokes as Any? ?? NSNull(),
            "putts": $0.putts as Any? ?? NSNull(), "puttFeet": $0.puttFeet,
            "teeClubId": $0.teeClubId, "bunkerShots": $0.bunkerShots,
            "penalties": $0.penalties, "occurredAt": $0.occurredAt,
            "fairway": $0.fairway as Any? ?? NSNull()
        ] }
    }

    @objc(appendPhoneRoundEvent:resolver:rejecter:)
    func appendPhoneRoundEvent(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST || SOULGOLF_INTERNAL_BETA
        do {
            guard let memberScope = config["memberScope"] as? String,
                  let raw = config["event"] as? [String: Any],
                  let roundId = raw["roundId"] as? String,
                  let bytes = try? JSONSerialization.data(withJSONObject: raw),
                  let event = try? JSONDecoder().decode(SoulGolfRoundEvent.self, from: bytes),
                  try phoneRoundExists(memberScope: memberScope, roundId: roundId, publicId: event.publicId),
                  event.sequence % 2 == 0,
                  (try? event.validate()) != nil else { throw SoulGolfRoundEvent.Failure.invalid }
            let merged = try phoneRoundJournal(memberScope: memberScope).append(event)
            if event.kind == .endRound {
                let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundBindings", isDirectory: true)
                try SoulGolfRoundBindingStore(directory: root).remove(roundId: roundId)
            }
            resolve(["saved": true, "memberScope": memberScope, "roundId": roundId, "events": serializedRoundEvents(merged)])
        } catch { reject("GOLF_PHONE_EVENT_SAVE_FAILED", "The encrypted score event could not be verified and saved.", nil) }
        #else
        reject("GOLF_PHONE_EVENT_SAVE_FAILED", "Owner field-test scoring is unavailable.", nil)
        #endif
    }

    @objc(readPhoneRoundEvents:resolver:rejecter:)
    func readPhoneRoundEvents(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST || SOULGOLF_INTERNAL_BETA
        do {
            guard let memberScope = config["memberScope"] as? String,
                  let roundId = config["roundId"] as? String,
                  try phoneRoundExists(memberScope: memberScope, roundId: roundId) else { throw SoulGolfRoundEvent.Failure.invalid }
            let appSupport = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
            let eventsRoot = appSupport.appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
            guard FileManager.default.fileExists(atPath: eventsRoot.path) else {
                resolve(["roundId": roundId, "events": []])
                return
            }
            let events = try phoneRoundJournal(memberScope: memberScope, readOnly: true).read(roundId: roundId)
            resolve(["roundId": roundId, "events": serializedRoundEvents(events)])
        } catch { reject("GOLF_PHONE_EVENTS_UNAVAILABLE", "This member's encrypted round journal is unavailable.", nil) }
        #else
        reject("GOLF_PHONE_EVENTS_UNAVAILABLE", "Owner field-test scoring is unavailable.", nil)
        #endif
    }

    // Member scorecard snapshots are available in release builds. The paired
    // Watch event journal below retains its separate build checks.
    @objc(readPhoneFieldRounds:resolver:rejecter:)
    func readPhoneFieldRounds(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        do {
            guard let memberScope = config["memberScope"] as? String, UUID(uuidString: memberScope) != nil,
                  let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
                throw SoulGolfRoundEvent.Failure.invalid
            }
            let roundsRoot = appSupport.appendingPathComponent("SoulGolfPhoneRounds", isDirectory: true)
            guard FileManager.default.fileExists(atPath: roundsRoot.path) else {
                resolve(["schemaVersion": "soulanova.phone-field-rounds.v1", "memberScope": memberScope, "rounds": []])
                return
            }
            let vault = try phoneRoundVault(memberScope: memberScope, createDirectory: false)
            let key = SoulGolfWatchVault.subject(["soulanova-phone-rounds-data-v1", memberScope])
            guard let data = try vault.get(key) else {
                resolve(["schemaVersion": "soulanova.phone-field-rounds.v1", "memberScope": memberScope, "rounds": []])
                return
            }
            guard data.count <= Self.phoneRoundSnapshotMaxBytes,
                  let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  value["schemaVersion"] as? String == "soulanova.phone-field-rounds.v1",
                  value["memberScope"] as? String == memberScope,
                  let rounds = value["rounds"] as? [[String: Any]],
                  rounds.allSatisfy({ ($0["memberId"] as? String) == memberScope }) else { throw SoulGolfRoundEvent.Failure.invalid }
            resolve(value)
        } catch { reject("GOLF_PHONE_ROUNDS_UNAVAILABLE", "This member's encrypted phone scorecards are unavailable.", nil) }
    }

    @objc(writePhoneFieldRounds:resolver:rejecter:)
    func writePhoneFieldRounds(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        do {
            guard let memberScope = config["memberScope"] as? String, UUID(uuidString: memberScope) != nil,
                  let rounds = config["rounds"] as? [[String: Any]],
                  rounds.allSatisfy({ ($0["memberId"] as? String) == memberScope }),
                  JSONSerialization.isValidJSONObject(rounds) else {
                reject("GOLF_PHONE_ROUNDS_INVALID", "The scorecard data could not be verified for this account.", nil)
                return
            }
            let value: [String: Any] = ["schemaVersion": "soulanova.phone-field-rounds.v1", "memberScope": memberScope, "rounds": rounds]
            let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .fragmentsAllowed])
            guard data.count <= Self.phoneRoundSnapshotMaxBytes else {
                reject("GOLF_PHONE_ROUNDS_CAPACITY", "The iPhone’s encrypted scorecard storage limit was reached. Your existing rounds are still saved.", nil)
                return
            }
            let vault = try phoneRoundVault(memberScope: memberScope, createDirectory: true)
            let key = SoulGolfWatchVault.subject(["soulanova-phone-rounds-data-v1", memberScope])
            if let expected = config["expectedRounds"] as? [[String: Any]] {
                let rawRounds: [[String: Any]]
                if let prior = try vault.get(key) {
                    guard prior.count <= Self.phoneRoundSnapshotMaxBytes,
                          let current = try JSONSerialization.jsonObject(with: prior) as? [String: Any],
                          current["schemaVersion"] as? String == "soulanova.phone-field-rounds.v1",
                          current["memberScope"] as? String == memberScope,
                          let rounds = current["rounds"] as? [[String: Any]] else { throw SoulGolfRoundEvent.Failure.invalid }
                    rawRounds = rounds
                } else {
                    rawRounds = []
                }
                let previousData = try JSONSerialization.data(withJSONObject: rawRounds, options: [.sortedKeys])
                let expectedData = try JSONSerialization.data(withJSONObject: expected, options: [.sortedKeys])
                guard previousData == expectedData else {
                    reject("GOLF_PHONE_ROUNDS_CHANGED", "This scorecard changed while the Watch was syncing.", nil)
                    return
                }
            }
            try vault.put(data, id: key)
            resolve(["saved": true, "memberScope": memberScope, "roundCount": rounds.count])
        } catch {
            DispatchQueue.main.async {
                if UIApplication.shared.isProtectedDataAvailable {
                    reject("GOLF_PHONE_ROUNDS_SAVE_FAILED", "The iPhone could not write this scorecard to encrypted storage. Try again with SoulGolf open.", nil)
                } else {
                    reject("GOLF_PHONE_ROUNDS_DEVICE_LOCKED", "Unlock this iPhone and try starting the round again.", nil)
                }
            }
        }
    }

    private static let phoneGolfBagLock = NSLock()
    private static let phoneGolfBagMaxBytes = 16 * 1024

    private func phoneGolfBagVault(memberScope: String, createDirectory: Bool) throws -> SoulGolfWatchVault? {
        guard UUID(uuidString: memberScope) != nil,
              let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            throw SoulGolfWatchVault.Failure.closed
        }
        let directory = appSupport.appendingPathComponent("SoulGolfPhoneBags", isDirectory: true)
        if !createDirectory && !FileManager.default.fileExists(atPath: directory.path) { return nil }
        let keyScope = SoulGolfWatchVault.subject([memberScope])
        return try SoulGolfWatchVault(directory: directory,
                                      service: "com.soulanova.golf.bag.\(keyScope)",
                                      prepareStorage: createDirectory)
    }

    @objc(readGolfBagSnapshot:resolver:rejecter:)
    func readGolfBagSnapshot(_ memberScope: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        do {
            let key = SoulGolfWatchVault.subject(["soulanova.phone-golf-bag.v1", memberScope])
            guard let data = try phoneGolfBagVault(memberScope: memberScope, createDirectory: false)?.get(key) else {
                resolve(NSNull())
                return
            }
            guard data.count <= Self.phoneGolfBagMaxBytes, let text = String(data: data, encoding: .utf8) else {
                throw SoulGolfWatchVault.Failure.closed
            }
            resolve(text)
        } catch { reject("GOLF_BAG_READ_FAILED", "Your encrypted Golf Bag could not be read.", nil) }
    }

    @objc(replaceGolfBagSnapshot:expected:next:resolver:rejecter:)
    func replaceGolfBagSnapshot(_ memberScope: String, expected: String?, next: String,
                                resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        do {
            let data = Data(next.utf8)
            guard data.count <= Self.phoneGolfBagMaxBytes else { throw SoulGolfWatchVault.Failure.closed }
            let key = SoulGolfWatchVault.subject(["soulanova.phone-golf-bag.v1", memberScope])
            Self.phoneGolfBagLock.lock()
            defer { Self.phoneGolfBagLock.unlock() }
            guard let vault = try phoneGolfBagVault(memberScope: memberScope, createDirectory: true) else {
                throw SoulGolfWatchVault.Failure.closed
            }
            guard try vault.get(key) == expected.map({ Data($0.utf8) }) else {
                resolve(false)
                return
            }
            try vault.put(data, id: key)
            resolve(try vault.get(key) == data)
        } catch { reject("GOLF_BAG_SAVE_FAILED", "Your Golf Bag could not be saved to encrypted storage.", nil) }
    }

    @objc(readGolfRoundEvents:resolver:rejecter:)
    func readGolfRoundEvents(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST || SOULGOLF_INTERNAL_BETA
        do {
            guard let memberScope = config["memberScope"] as? String,
                  memberScope.range(of: "^[-A-Za-z0-9_:]{1,200}$", options: .regularExpression) != nil,
                  let roundId = config["roundId"] as? String,
                  roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil else { throw SoulGolfRoundBindingStore.Failure.invalid }
            let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundBindings", isDirectory: true)
            let bindings = try SoulGolfRoundBindingStore(directory: root)
            guard let binding = try bindings.binding(roundId: roundId), binding.memberScope == memberScope, binding.roundId == roundId else { throw SoulGolfRoundBindingStore.Failure.invalid }
            let eventsRoot = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfRoundEvents", isDirectory: true)
            let journal = try SoulGolfRoundJournal(directory: eventsRoot, keychainService: "com.soulanova.golf.round.\(SoulGolfWatchVault.subject([binding.memberScope]).prefix(32))")
            let events = try journal.read(roundId: roundId)
            resolve(["roundId": roundId, "events": events.map { [
                "schemaVersion": $0.schemaVersion,
                "id": $0.id,
                "roundId": $0.roundId,
                "publicId": $0.publicId,
                "sequence": $0.sequence,
                "kind": $0.kind.rawValue,
                "hole": $0.hole as Any? ?? NSNull(),
                "strokes": $0.strokes as Any? ?? NSNull(),
                "putts": $0.putts as Any? ?? NSNull(),
                "puttFeet": $0.puttFeet,
                "teeClubId": $0.teeClubId,
                "bunkerShots": $0.bunkerShots,
                "penalties": $0.penalties,
                "occurredAt": $0.occurredAt,
                "fairway": $0.fairway as Any? ?? NSNull()
            ] }])
        } catch { reject("GOLF_ROUND_UNAVAILABLE", "This member round is unavailable on this paired device.", nil) }
        #else
        reject("GOLF_ROUND_UNAVAILABLE", "Development round sync is unavailable.", nil)
        #endif
    }
    override func startObserving() {
        // React Native invokes startObserving from NativeEventEmitter.addListener,
        // a void TurboModule call. Do not call sendEvent (which can raise an
        // Objective-C exception if the bridge/listener registration is still
        // being established) inside that synchronous invocation. This matters
        // for a first-time member too: startup must not depend on any saved
        // round or previously cached Watch snapshot.
        setHasListeners(true)
        DispatchQueue.main.async { [weak self] in
            guard let self, self.hasListeners else { return }
            self.publishStatus()
            if !self.latestSnapshot.isEmpty {
                let snapshot = self.latestSnapshot
                self.syncLogger.info("emit cached snapshot state=\(snapshot["state"] as? String ?? "unknown", privacy: .public) revision=\(snapshot["revision"] as? Int ?? 0)")
                self.sendEvent(withName: "onSoulWalkWatchWorkout", body: ["type": "snapshot", "snapshot": snapshot])
            }
            if #available(iOS 17.0, *) {
                Task { @MainActor [weak self] in
                    guard let self, let snapshot = SoulWalkWorkoutMirror.shared.latest() else { return }
                    self.receive(snapshot, transport: "healthkit-mirror")
                }
            }
        }
    }
    override func stopObserving() { setHasListeners(false) }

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

    /// New volatile V2 transport. Synthetic fixtures only; no durable WCSession
    /// transport and no downgrade to the legacy golf-round protocol.
    @objc(readScorecardV2Recipient:rejecter:)
    func readScorecardV2Recipient(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
        guard WCSession.isSupported() else {
            resolve(["ready": false, "reason": "watchconnectivity-unsupported", "status": connectionStatus(), "proofState": SoulGolfPairedWatch.observationStatus()]); return
        }
        let session = WCSession.default
        // Reassert the owner pairing delegate at the point of use and ensure
        // activation has been requested; WCSession has a single delegate.
        session.delegate = self
        if session.activationState != .activated { session.activate() }
        let status = connectionStatus()
        func unavailable(_ reason: String) {
            resolve(["ready": false, "reason": reason, "status": status, "proofState": SoulGolfPairedWatch.observationStatus(), "proofMessageOutcome": watchPairingProofOutcome()])
        }
        guard session.activationState == .activated else { unavailable("wc-session-not-activated"); return }
        guard session.isPaired else { unavailable("watch-not-paired"); return }
        guard session.isWatchAppInstalled else { unavailable("watch-app-not-installed"); return }
        guard session.isReachable else { unavailable("watch-not-reachable"); return }
        let proofState = SoulGolfPairedWatch.observationStatus()
        guard let pair = SoulGolfPairedWatch.current() else {
            unavailable(proofState == "signed-proof-stale" ? "watch-signed-proof-stale" : proofState == "device-clock-before-proof" ? "device-clock-invalid" : "watch-signed-proof-not-received-or-rejected")
            return
        }
        resolve(["ready": true, "watchInstallationScope": pair.watchInstallation, "pairingBindingSHA256": pair.pairingBindingSHA256,
                 "watchPublicKeyX963Base64": pair.watchPublicKeyX963Base64, "watchPublicKeyX963SHA256": pair.watchPublicKeyX963SHA256,
                 "watchProofSHA256": pair.watchProofSHA256,
                 "watchProof": ["algorithm": "ECDSA-SHA256", "payloadBase64": pair.watchProofPayloadBase64, "signatureBase64": pair.watchProofSignatureBase64],
                 "proofVerifiedAt": pair.verifiedAt, "receiverNativeIntegrationCommit": pair.receiverCommit,
                 "status": status, "proofState": "signed-proof-fresh", "proofMessageOutcome": watchPairingProofOutcome()])
        #else
        resolve(["ready": false, "reason": "development-only"])
        #endif
    }

    /// Development-only, non-licensed request/reply ping. It carries no account,
    /// course, proof, or scorecard facts and is used only to verify WCSession.
    @objc(pingPairedWatch:rejecter:)
    func pingPairedWatch(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if SOULGOLF_OWNER_FIELD_TEST
        guard WCSession.isSupported() else {
            resolve(["ok": false, "stage": "native-bridge", "reason": "watchconnectivity-unsupported", "iphone": connectionStatus()]); return
        }
        let session = WCSession.default
        session.delegate = self
        if session.activationState != .activated { session.activate() }
        let startedAt = Date()
        let timeout: TimeInterval = 8
        let completionGate = SoulGolfPingCompletionGate()
        func complete(_ response: [String: Any], outcome: String) {
            DispatchQueue.main.async {
                guard completionGate.claim() else { return }
                self.recordPhonePing(outcome)
                resolve(response)
            }
        }
        func finish(_ stage: String, _ reason: String, attempts: Int) {
            complete(["ok": false, "stage": stage, "reason": reason, "attempts": attempts, "iphone": self.connectionStatus()], outcome: reason)
        }
        func attempt(_ number: Int) {
            guard Date().timeIntervalSince(startedAt) < timeout else {
                if session.activationState != .activated { finish("activation", "wc-session-not-activated", attempts: number) }
                else if !session.isPaired { finish("pairing", "watch-not-paired", attempts: number) }
                else if !session.isWatchAppInstalled { finish("installation", "watch-app-not-installed", attempts: number) }
                else { finish("reachability", "watch-not-reachable", attempts: number) }
                return
            }
            guard session.activationState == .activated else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { attempt(number + 1) }
                return
            }
            guard session.isPaired else { finish("pairing", "watch-not-paired", attempts: number); return }
            guard session.isWatchAppInstalled else { finish("installation", "watch-app-not-installed", attempts: number); return }
            guard session.isReachable else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { attempt(number + 1) }
                return
            }
            let nonce = UUID().uuidString.lowercased()
            let message: [String: Any] = ["type": "soulgolf.watchconnectivity.ping.v1", "schemaVersion": 1,
                                          "nonce": nonce, "sentAt": Int64(Date().timeIntervalSince1970 * 1000)]
            self.recordPhonePing("sent")
            session.sendMessage(message, replyHandler: { reply in
                let expectedKeys: Set<String> = ["type", "schemaVersion", "nonce", "watch"]
                let hasPongEnvelope = reply["type"] as? String == "soulgolf.watchconnectivity.pong.v1" &&
                    reply["schemaVersion"] as? Int == 1 && reply["watch"] is [String: Any]
                let nonceMatches = reply["nonce"] as? String == nonce
                let valid = Set(reply.keys) == expectedKeys && hasPongEnvelope && nonceMatches
                let reason = valid ? "bidirectional-ping-passed" : (hasPongEnvelope && !nonceMatches ? "watch-pong-nonce-mismatch" : "watch-pong-invalid")
                complete(["ok": valid, "stage": valid ? "reply-verified" : "reply-validation",
                          "reason": reason, "attempts": number, "iphone": self.connectionStatus(),
                          "watch": valid ? reply["watch"] as Any : NSNull()], outcome: valid ? "reply-verified" : "reply-invalid")
            }, errorHandler: { error in
                let safeError = self.sanitizedPingTransportError(error)
                self.syncLogger.error("WCSession ping send failed domain=\(safeError["domain"] as? String ?? "Other", privacy: .public) code=\(safeError["code"] as? Int ?? 0)")
                complete(["ok": false, "stage": "send-message", "reason": "watch-message-delivery-failed",
                          "attempts": number, "iphone": self.connectionStatus(), "transportError": safeError], outcome: "send-failed")
            })
            let remaining = max(0.05, timeout - Date().timeIntervalSince(startedAt))
            DispatchQueue.main.asyncAfter(deadline: .now() + remaining) {
                complete(["ok": false, "stage": "send-timeout", "reason": "watch-pong-timeout",
                          "attempts": number, "iphone": self.connectionStatus()], outcome: "reply-timeout")
            }
        }
        attempt(1)
        #else
        resolve(["ok": false, "stage": "owner-field-gate", "reason": "development-only"])
        #endif
    }

    /// Best-effort logout invalidation. This sends only a clear command (no course,
    /// round, score, member, or authorization data) over the already paired session.
    /// Queue the same scoped invalidation if the paired Watch is temporarily unreachable.
    @objc(clearDerivedWatchCourse:rejecter:)
    func clearDerivedWatchCourse(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard WCSession.isSupported() else { resolve(false); return }
        let session = WCSession.default
        DispatchQueue.main.async {
            guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { resolve(false); return }
            if let token = self.manualGolfCard?["token"] as? String {
                self.manualGolfCard = nil; self.manualGolfMember = nil; self.manualGolfRound = nil
                let clear: [String: Any] = ["type": "soulgolf-manual-clear-v1", "token": token]
                if session.isReachable {
                    session.sendMessage(clear, replyHandler: nil, errorHandler: { _ in session.transferUserInfo(clear) })
                } else {
                    session.transferUserInfo(clear)
                }
            }
            guard session.isReachable else { resolve(false); return }
            session.sendMessage(["type":"soulgolf-derived-watch-course-clear-v1","schemaVersion":1,"reason":"account-logout"], replyHandler: { reply in
                resolve(reply["accepted"] as? Bool == true)
            }, errorHandler: { _ in resolve(false) })
        }
    }

    @objc(sendGolfScorecardV2:resolver:rejecter:)
    func sendGolfScorecardV2(_ payload: [String: Any], resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
        let upsertKeys: Set<String> = ["type", "schemaVersion", "action", "sourceClass", "messageId", "sequence", "issuedAt", "observedAt", "sourceExpiresAt", "recipient", "course", "tee", "hole", "permission"]
        let clearKeys: Set<String> = ["type", "schemaVersion", "action", "sourceClass", "messageId", "sequence", "issuedAt", "reason", "recipient"]
        guard payload["type"] as? String == "soulgolf.watch.scorecard.v2",
              payload["schemaVersion"] as? Int == 2, payload["sourceClass"] as? String == "SYNTHETIC_FIXTURE",
              let action = payload["action"] as? String, ["upsert", "clear"].contains(action),
              Set(payload.keys) == (action == "upsert" ? upsertKeys : clearKeys),
              let id = payload["messageId"] as? String, id.hasPrefix(action == "upsert" ? "fixture-" : "fixture-clear-"), id.utf8.count <= 80,
              let sequence = payload["sequence"] as? Int, sequence > 0,
              let issuedAt = payload["issuedAt"] as? Int64, issuedAt <= Int64(Date().timeIntervalSince1970 * 1000) + 5_000,
              let recipient = payload["recipient"] as? [String: Any], Set(recipient.keys) == Set(["memberId", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256"]),
              let pair = SoulGolfPairedWatch.current(), recipient["watchInstallationScope"] as? String == pair.watchInstallation,
              recipient["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
              let member = recipient["memberId"] as? String, UUID(uuidString: member) != nil,
              let phone = recipient["phoneInstallationScope"] as? String, phone.hasPrefix("fixture-phone-"), phone.utf8.count <= 100 else {
            resolve(["accepted": false, "reason": "watch-authorization-unavailable"]); return
        }
        if action == "upsert" {
            let fixturePars=[4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4]
            let fixtureYards=[325,340,155,430,360,335,145,455,350,345,440,160,365,330,375,150,465,355]
            guard let course=payload["course"] as? [String:Any], Set(course.keys)==Set(["id","name"]),
                  course["id"] as? String == "fixture-course-soulanova-18", course["name"] as? String == "Fictional Test Course",
                  let tee=payload["tee"] as? [String:Any], Set(tee.keys)==Set(["id","name"]),
                  tee["id"] as? String == "fixture-tee-blue", tee["name"] as? String == "Blue",
                  let hole=payload["hole"] as? [String:Any], Set(hole.keys)==Set(["id","number","par","scorecardDistance","distanceUnit"]),
                  let holeNumber=hole["number"] as? Int, (1...18).contains(holeNumber),
                  hole["id"] as? String == "fixture-hole-\(holeNumber)",
                  hole["par"] as? Int == fixturePars[holeNumber-1],
                  hole["scorecardDistance"] as? Int == fixtureYards[holeNumber-1],
                  hole["distanceUnit"] as? String == "yd",
                  let permission=payload["permission"] as? [String:Any],
                  Set(permission.keys)==Set(["mode","permissionId","recipientMemberId","recipientPhoneInstallationScope","recipientWatchInstallationScope","recipientPairingBindingSHA256","courseId","teeId","holeId","allowedFields","expiresAt"]),
                  permission["mode"] as? String == "SYNTHETIC_TEST_ONLY",
                  permission["permissionId"] as? String == "fixture-permission-\(id)",
                  permission["recipientMemberId"] as? String == member,
                  permission["recipientPhoneInstallationScope"] as? String == phone,
                  permission["recipientWatchInstallationScope"] as? String == pair.watchInstallation,
                  permission["recipientPairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
                  permission["courseId"] as? String == course["id"] as? String,
                  permission["teeId"] as? String == tee["id"] as? String,
                  permission["holeId"] as? String == hole["id"] as? String,
                  permission["allowedFields"] as? [String] == ["course.name","tee.name","hole.number","hole.par","hole.scorecardDistance"],
                  let permissionExpiry=permission["expiresAt"] as? Int64,
                  permissionExpiry > Int64(Date().timeIntervalSince1970 * 1000),
                  permissionExpiry <= (payload["sourceExpiresAt"] as? Int64 ?? 0),
                  let bytes = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]), bytes.count <= 8_192 else {
                resolve(["accepted": false, "reason": "synthetic-fixture-invalid"]); return
            }
        } else {
            guard let reason = payload["reason"] as? String, ["account-changed", "course-changed", "authorization-invalid"].contains(reason) else {
                resolve(["accepted": false, "reason": "synthetic-fixture-invalid"]); return
            }
        }
        // Important: direct message only. Never queue or update application context.
        SoulGolfReachableWatchTransport.send(payload, on: WCSession.default) { result in
            switch result {
            case .success(let reply):
                resolve(["accepted": reply["accepted"] as? Bool == true, "reason": reply["reason"] as? String ?? "watch-rejected"])
            case .failure:
                resolve(["accepted": false, "reason": "watch-unreachable"])
            }
        }
        #else
        resolve(["accepted": false, "reason": "development-only"])
        #endif
    }

    /// Licensed scorecard V2 is independently signed and verified by the Watch.
    /// It is default-off and uses reachable-only sendMessage; no durable WCSession API.
    private func verifyLicensedScorecardV2(_ envelope: [String: Any], context: [String: Any], owner: String, pair: SoulGolfPairedWatch.Pair) -> Bool {
        let expectedFields = ["course.id", "course.name", "tee.id", "tee.name", "hole.id", "hole.number", "hole.par", "hole.scorecardDistance", "hole.distanceUnit"]
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard Set(envelope.keys) == Set(["algorithm", "payloadBase64", "signatureBase64"]),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = envelope["payloadBase64"] as? String, payloadText.utf8.count <= 32_768,
              let payload = Data(base64Encoded: payloadText), !payload.isEmpty, payload.count <= 16_384, payload.base64EncodedString() == payloadText,
              let signatureText = envelope["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), !signature.isEmpty, signature.base64EncodedString() == signatureText,
              let derText = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CADERBase64") as? String,
              let der = Data(base64Encoded: derText), !der.isEmpty, der.count <= 16_384, der.base64EncodedString() == derText,
              let pin = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CASHA256") as? String,
              pin.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              SHA256.hash(data: der).map({ String(format: "%02x", $0) }).joined() == pin,
              let certificate = SecCertificateCreateWithData(nil, der as CFData),
              let key = SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let value = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
              Set(value.keys) == Set(["schemaVersion", "memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "sequence", "course", "tee", "hole", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "sourceFetchedAt", "sourceExpiresAt", "accessValidUntil", "entitlementRevision", "providerUpdateRevision", "issuedAt", "expiresAt", "allowedFields", "watchPersistence", "serverPersistence", "providerRequests", "paidRequestsAuthorized"]),
              value["schemaVersion"] as? String == "soulgolf.scorecard-watch.v2",
              value["memberScope"] as? String == owner, value["phoneInstallationScope"] as? String == context["phoneInstallationScope"] as? String,
              value["watchInstallationScope"] as? String == pair.watchInstallation, value["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
              value["roundId"] as? String == context["roundId"] as? String,
              let pairGeneration = positiveRevision(value["pairGeneration"]), pairGeneration == positiveRevision(context["pairGeneration"]),
              let pairRevision = positiveRevision(value["pairRevision"]), pairRevision == positiveRevision(context["pairRevision"]),
              let roundRevision = positiveRevision(value["roundRevision"]), roundRevision == positiveRevision(context["roundRevision"]),
              let sequence = value["sequence"] as? Int, sequence > 0,
              let course = value["course"] as? [String: Any], Set(course.keys) == Set(["id", "name"]), course["id"] as? String == context["courseId"] as? String,
              let tee = value["tee"] as? [String: Any], Set(tee.keys) == Set(["id", "name"]), tee["id"] as? String == context["teeId"] as? String,
              let hole = value["hole"] as? [String: Any], Set(hole.keys) == Set(["id", "number", "par", "scorecardDistance", "distanceUnit"]), hole["id"] as? String == context["holeId"] as? String,
              let fetched = value["sourceFetchedAt"] as? Int64, let sourceExpiry = value["sourceExpiresAt"] as? Int64,
              let accessExpiry = value["accessValidUntil"] as? Int64, let issued = value["issuedAt"] as? Int64,
              let expiry = value["expiresAt"] as? Int64, fetched <= issued, issued <= now + 5_000,
              sourceExpiry > now, accessExpiry > now, expiry > now, expiry <= sourceExpiry, expiry <= accessExpiry,
              value["allowedFields"] as? [String] == expectedFields, value["watchPersistence"] as? Bool == false,
              value["serverPersistence"] as? Bool == false, value["providerRequests"] as? Int == 0,
              value["paidRequestsAuthorized"] as? Int == 0,
              let currentPair = SoulGolfPairedWatch.current(), currentPair.pairingBindingSHA256 == pair.pairingBindingSHA256 else { return false }
        for name in ["sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256"] {
            guard let digest = value[name] as? String, digest.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return false }
        }
        return true
    }

    /// Sender-side preflight for Session 5's additive signed 18-hole permission.
    /// The Watch repeats all signature, recipient, source, snapshot and expiry
    /// checks independently before displaying any course facts.
    private func verifyLicensedScorecardRound18(_ envelope: [String: Any], context: [String: Any], owner: String, pair: SoulGolfPairedWatch.Pair) -> Bool {
        let keys = ["schemaVersion", "deliveryMode", "challengeId", "challengePayloadSHA256", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "sequence", "course", "tee", "holes", "holesSnapshotSHA256", "attribution", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256", "assetReferences", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "sourceFetchedAt", "sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "challengeExpiresAt", "entitlementRevision", "providerUpdateRevision", "issuedAt", "expiresAt", "allowedFields", "watchPersistence", "serverPersistence", "providerRequests", "paidRequestsAuthorized"]
        let allowed = ["course.id", "course.name", "tee.id", "tee.name", "holes[].id", "holes[].number", "holes[].par", "holes[].scorecardDistance", "holes[].distanceUnit", "attribution.providerName", "attribution.disclosure", "assetReferences"]
        let contextKeys = ["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "courseId", "teeId", "sequence", "holesSnapshotSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "entitlementRevision", "providerUpdateRevision", "sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "expiresAt"]
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        func int(_ raw: Any?) -> Int64? {
            guard let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(), number.doubleValue.isFinite,
                  number.doubleValue.rounded(.towardZero) == number.doubleValue, number.doubleValue >= 0,
                  number.doubleValue <= 9_007_199_254_740_991 else { return nil }
            return number.int64Value
        }
        func id(_ raw: Any?) -> String? {
            if let text = raw as? String, !text.isEmpty, text.utf8.count <= 150 { return text }
            if let value = int(raw) { return String(value) }
            return nil
        }
        let ctx = context
        guard Set(envelope.keys) == Set(["algorithm", "payloadBase64", "signatureBase64"]), envelope["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = envelope["payloadBase64"] as? String, payloadText.utf8.count <= 65_536,
              let payload = Data(base64Encoded: payloadText), !payload.isEmpty, payload.count <= 32_768, payload.base64EncodedString() == payloadText,
              let signatureText = envelope["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), !signature.isEmpty, signature.base64EncodedString() == signatureText,
              let derText = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CADERBase64") as? String,
              let der = Data(base64Encoded: derText), der.base64EncodedString() == derText,
              let pin = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CASHA256") as? String,
              SHA256.hash(data: der).map({ String(format: "%02x", $0) }).joined() == pin,
              let cert = SecCertificateCreateWithData(nil, der as CFData), let key = SecCertificateCopyKey(cert),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let value = try? JSONSerialization.jsonObject(with: payload) as? [String: Any], Set(value.keys) == Set(keys),
              value["schemaVersion"] as? String == "soulgolf.scorecard-watch.v2", value["deliveryMode"] as? String == "round18-scorecard",
              Set(ctx.keys) == Set(contextKeys),
              value["memberScope"] as? String == owner, value["memberScope"] as? String == ctx["memberScope"] as? String,
              value["phoneInstallationScope"] as? String == ctx["phoneInstallationScope"] as? String,
              value["watchInstallationScope"] as? String == pair.watchInstallation,
              value["watchInstallationScope"] as? String == ctx["watchInstallationScope"] as? String,
              value["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
              value["pairingBindingSHA256"] as? String == ctx["pairingBindingSHA256"] as? String,
              value["roundId"] as? String == ctx["roundId"] as? String,
              pair.roundId == nil || value["roundId"] as? String == pair.roundId,
              int(value["pairGeneration"]) == int(ctx["pairGeneration"]), int(value["pairRevision"]) == int(ctx["pairRevision"]),
              int(value["roundRevision"]) == int(ctx["roundRevision"]), int(value["sequence"]) == int(ctx["sequence"]),
              let course = value["course"] as? [String: Any], Set(course.keys) == Set(["id", "name"]), id(course["id"]) == ctx["courseId"] as? String,
              let tee = value["tee"] as? [String: Any], Set(tee.keys) == Set(["id", "name"]), id(tee["id"]) == ctx["teeId"] as? String,
              let holes = value["holes"] as? [[String: Any]], holes.count == 18,
              let attribution = value["attribution"] as? [String: Any], Set(attribution.keys) == Set(["providerName", "disclosure"]),
              let attributionEnvelope = value["attributionEnvelopeSHA256"] as? String,
              let attributionEvidence = value["attributionSourceEvidenceSHA256"] as? String,
              let assets = value["assetReferences"] as? [Any], assets.isEmpty,
              value["allowedFields"] as? [String] == allowed, value["watchPersistence"] as? Bool == false,
              value["serverPersistence"] as? Bool == false, int(value["providerRequests"]) == 0, int(value["paidRequestsAuthorized"]) == 0,
              ["challengePayloadSHA256", "phoneCertificateSHA256", "pairingBindingSHA256", "holesSnapshotSHA256", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256"].allSatisfy({ (value[$0] as? String)?.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }),
              attributionEnvelope == value["sourcePermissionSHA256"] as? String,
              ["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "roundId", "courseId", "teeId", "holesSnapshotSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256"].allSatisfy({ value[$0] as? String == ctx[$0] as? String || ["courseId", "teeId"].contains($0) }),
              ["sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "expiresAt", "entitlementRevision", "providerUpdateRevision"].allSatisfy({ int(value[$0]) == int(ctx[$0]) }),
              let issued = int(value["issuedAt"]), let fetched = int(value["sourceFetchedAt"]),
              let challengeExpiry = int(value["challengeExpiresAt"]), challengeExpiry > issued, fetched <= issued, issued <= now + 5_000,
              let sourceExpiry = int(value["sourceExpiresAt"]), let accessExpiry = int(value["accessValidUntil"]),
              let pairExpiry = int(value["pairValidUntil"]), let roundExpiry = int(value["roundValidUntil"]),
              let entitlementExpiry = int(value["entitlementAccessUntil"]), let expiry = int(value["expiresAt"]),
              min(sourceExpiry, accessExpiry, pairExpiry, roundExpiry, entitlementExpiry) == expiry,
              [sourceExpiry, accessExpiry, pairExpiry, roundExpiry, entitlementExpiry, expiry].allSatisfy({ $0 > now }),
              let currentPair = SoulGolfPairedWatch.current(), currentPair.pairingBindingSHA256 == pair.pairingBindingSHA256 else { return false }
        for number in 0..<18 {
            guard let hole = holes[number] as? [String: Any], Set(hole.keys) == Set(["id", "number", "par", "scorecardDistance", "distanceUnit"]),
                  int(hole["number"]) == Int64(number + 1), let par = int(hole["par"]), (3...6).contains(par),
                  let distance = hole["scorecardDistance"] as? NSNumber, distance.doubleValue.isFinite,
                  distance.doubleValue > 0, distance.doubleValue <= 1_000,
                  ["yd", "m"].contains(hole["distanceUnit"] as? String ?? "") else { return false }
        }
        guard let serialized = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]), serialized.count <= 32_768 else { return false }
        return true
    }

    @objc(sendLicensedGolfScorecardV2:resolver:rejecter:)
    func sendLicensedGolfScorecardV2(_ payload: [String: Any], resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if SOULGOLF_OWNER_FIELD_TEST
        guard Bundle.main.object(forInfoDictionaryKey: "SoulGolfLicensedScorecardWatchV2Enabled") as? String == "true",
              Bundle.main.object(forInfoDictionaryKey: "SoulGolfDevelopmentProjectRef") as? String == "rhkaerduobytsmezllpe",
              WCSession.isSupported(), WCSession.default.activationState == .activated,
              WCSession.default.isPaired, WCSession.default.isWatchAppInstalled, WCSession.default.isReachable,
              let pair = SoulGolfPairedWatch.current(),
              let type = payload["type"] as? String, type == "soulgolf.scorecard-watch.v2",
              payload["schemaVersion"] as? Int == 2,
              let action = payload["action"] as? String, ["upsert", "upsertRound18", "clear"].contains(action) else {
            resolve(["accepted": false, "reason": "licensed-watch-v2-disabled-or-unavailable"]); return
        }
        // Legacy one-hole messages are bound to the short pairing challenge. The
        // signed round-18 permission carries its own pairValidUntil, pair revision,
        // generation and recipient binding, so it must remain usable for that
        // authenticated lease instead of expiring after the 120-second challenge.
        if action != "upsertRound18" {
            let now = Int64(Date().timeIntervalSince1970 * 1000)
            guard now >= pair.verifiedAt, now - pair.verifiedAt <= 120_000 else {
                resolve(["accepted": false, "reason": "licensed-watch-v2-pairing-challenge-stale"]); return
            }
        }
        if action == "upsert" {
            guard Set(payload.keys) == Set(["type", "schemaVersion", "action", "signedPermission", "context"]),
                  let context = payload["context"] as? [String: Any],
                  Set(context.keys) == Set(["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "courseId", "teeId", "holeId"]),
                  let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
                  context["memberScope"] as? String == owner,
                  context["watchInstallationScope"] as? String == pair.watchInstallation,
                  context["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
                  pair.roundId == nil || context["roundId"] as? String == pair.roundId,
                  let envelope = payload["signedPermission"] as? [String: Any],
                  verifyLicensedScorecardV2(envelope, context: context, owner: owner, pair: pair),
                  let bytesCheck = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]), bytesCheck.count <= 32_768 else {
                resolve(["accepted": false, "reason": "licensed-scorecard-context-invalid"]); return
            }
        } else if action == "upsertRound18" {
            guard Set(payload.keys) == Set(["type", "schemaVersion", "action", "signedPermission", "context"]),
                  let context = payload["context"] as? [String: Any],
                  let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
                  let envelope = payload["signedPermission"] as? [String: Any],
                  verifyLicensedScorecardRound18(envelope, context: context, owner: owner, pair: pair) else {
                resolve(["accepted": false, "reason": "licensed-round18-context-invalid"]); return
            }
        } else {
            guard Set(payload.keys) == Set(["type", "schemaVersion", "action", "sourceClass", "memberScope", "roundId", "sequence", "issuedAt", "pairingBindingSHA256", "watchInstallationScope", "reason"]),
                  let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
                  payload["sourceClass"] as? String == "SIGNED_PERMISSION_CONTEXT",
                  payload["memberScope"] as? String == owner,
                  let roundId = payload["roundId"] as? String, roundId.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
                  let sequence = payload["sequence"] as? Int, sequence > 0,
                  let issuedAt = payload["issuedAt"] as? Int64, issuedAt <= Int64(Date().timeIntervalSince1970 * 1000) + 5_000,
                  let reason = payload["reason"] as? String, ["account-changed", "course-changed", "authorization-invalid"].contains(reason),
                  payload["watchInstallationScope"] as? String == pair.watchInstallation,
                  payload["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256 else {
                resolve(["accepted": false, "reason": "licensed-scorecard-clear-invalid"]); return
            }
        }
        WCSession.default.sendMessage(payload, replyHandler: { reply in
            resolve(["accepted": reply["accepted"] as? Bool == true, "reason": reply["reason"] as? String ?? "watch-rejected"])
        }, errorHandler: { _ in resolve(["accepted": false, "reason": "watch-unreachable"]) })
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
        startMirroredWorkoutForActivity("outdoor-walk", resolver: resolve, rejecter: reject)
    }

    @objc(startMirroredWorkoutForActivity:resolver:rejecter:)
    func startMirroredWorkoutForActivity(_ activity: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard #available(iOS 17.0, *) else {
            resolve(["status": "unavailable", "reason": "Synchronized Apple Watch workouts require iOS 17 or later."])
            return
        }
        Task { @MainActor in
            SoulWalkWorkoutMirror.shared.launchWatchWorkout(activity: activity) { success, reason in
                resolve(["status": success ? "launched" : "failed", "reason": reason ?? ""])
            }
        }
    }

    @objc(requestSoulWalkMusicAccess:rejecter:)
    func requestSoulWalkMusicAccess(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        Task { @MainActor in resolve(await SoulWalkPhoneMusic.shared.requestAccess()) }
    }

    @objc(resumeSoulWalkMusic:resolver:rejecter:)
    func resumeSoulWalkMusic(_ sessionId: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        Task { @MainActor in resolve(SoulWalkPhoneMusic.shared.resumeQueuedMusic(sessionID: sessionId)) }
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
        guard WCSession.isSupported() else { return ["supported": false, "activationState": "unsupported", "activated": false, "paired": false, "appInstalled": false, "reachable": false, "delegateOwned": false, "applicationState": "unknown", "lifecycle": lifecycleStatus()] }
        let s = WCSession.default
        return ["supported": true, "activationState": activationName(s.activationState), "activated": s.activationState == .activated, "paired": s.isPaired,
                "appInstalled": s.isWatchAppInstalled, "reachable": s.isReachable, "delegateOwned": s.delegate === self,
                "applicationState": UIApplication.shared.applicationState == .active ? "active" : UIApplication.shared.applicationState == .inactive ? "inactive" : "background",
                "lifecycle": lifecycleStatus()]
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
        SoulWalkPhoneMusic.shared.considerWatchStart(snapshot)
        lastSnapshotReceipt = ["outcome": hasListeners ? "emitted" : "cached", "transport": transport,
                               "state": snapshot["state"] as? String ?? "unknown", "revision": rev]
        logReceive("rx accepted transport=\(transport) state=\(snapshot["state"] as? String ?? "unknown") revision=\(rev) listeners=\(hasListeners)", key: "\(id):\(transport):\(snapshot["state"] as? String ?? "unknown")")
        if hasListeners { sendEvent(withName: "onSoulWalkWatchWorkout", body: ["type": "snapshot", "snapshot": snapshot]) }
        return true
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler: @escaping ([String : Any]) -> Void) {
        if message["type"] as? String == "soulgolf.member-course-watch-v2-refresh" {
            guard session === WCSession.default, session.activationState == .activated,
                  session.isPaired, session.isWatchAppInstalled,
                  Set(message.keys) == Set(["type", "schemaVersion"]), message["schemaVersion"] as? Int == 1 else {
                replyHandler(["accepted": false]); return
            }
            DispatchQueue.main.async {
                let active = UIApplication.shared.applicationState == .active && self.hasListeners
                if active { self.sendEvent(withName: "onSoulGolfWatchRefresh", body: [:]) }
                replyHandler(["accepted": active])
            }
            return
        }
        if ["soulgolf-manual-get-v1","soulgolf-manual-score-v1"].contains(message["type"] as? String ?? "") {
            receiveManualGolf(message,session:session,reply:replyHandler);return
        }
        if message["type"] as? String == "soulgolf.member-course-watch-v2-display-ack" {
            guard session === WCSession.default,session.activationState == .activated,session.isPaired,
                  Set(message.keys)==Set(["type","schemaVersion","sequence"]),
                  message["schemaVersion"] as? Int==1,
                  let sequence=positiveRevision(message["sequence"]),
                  let member=SoulGolfMemberCourseV2Trace.shared.consumeDisplay(sequence:sequence) else {
                replyHandler(["accepted":false]);return
            }
            SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_display_confirmed",code:"member_hole_screen_appeared")
            replyHandler(["accepted":true]);return
        }
        if message["type"] as? String == "soulgolf-watch-installation-v2" {
            let accepted = SoulGolfPairedWatch.receive(message, session: session)
            pairingProofStatusLock.lock(); lastWatchPairingProofOutcome = accepted ? "accepted" : "rejected"; pairingProofStatusLock.unlock()
            syncLogger.info("watch pairing proof received accepted=\(accepted) activation=\(self.activationName(session.activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
            if accepted { DispatchQueue.main.async { self.publishStatus() } }
            replyHandler(["accepted": accepted]); return
        }
        if message["type"] as? String == "soulgolf-round-event-v1" { replyHandler(["accepted": receiveSoulGolfRoundEvent(message, session: session)]); return }
        if message["type"] as? String == "soulgolf-watch-shot-v1" {
            DispatchQueue.main.async { replyHandler(["accepted": self.receiveWatchShot(message, session: session)]) }
            return
        }
        if message["type"] as? String == "soulgolf-round-next-hole-v1" {
            if !receiveSoulGolfNextHoleRequest(message,session:session,replyHandler:replyHandler) { replyHandler(["accepted":false,"reason":"invalid_or_duplicate_next_hole_request"]) }
            return
        }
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
        if userInfo["type"] as? String == "soulgolf-round-event-v1" { _ = receiveSoulGolfRoundEvent(userInfo, session: session) }
        if userInfo["type"] as? String == "soulgolf-watch-shot-v1" {
            DispatchQueue.main.async { _ = self.receiveWatchShot(userInfo, session: session) }
        }
    }
    func sessionReachabilityDidChange(_ session: WCSession) {
        recordReachabilityCallback(session.isReachable)
        syncLogger.info("reachability changed activation=\(self.activationName(session.activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        DispatchQueue.main.async {
            self.publishStatus()
            self.publishManualGolfCard(to: session)
        }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        recordActivationCallback(activationState, errorCode: (error as NSError?)?.code)
        if activationState == .activated, let end = pendingGolfRoundEnd { pendingGolfRoundEnd = nil; session.transferUserInfo(end) }

        if let error {
            let value = error as NSError
            syncLogger.error("activation failed state=\(self.activationName(activationState), privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
        } else {
            syncLogger.info("activation complete state=\(self.activationName(activationState), privacy: .public) paired=\(session.isPaired) installed=\(session.isWatchAppInstalled) reachable=\(session.isReachable)")
        }
        DispatchQueue.main.async {
            self.publishStatus()
            self.publishManualGolfCard(to: session)
        }
    }
    func sessionDidBecomeInactive(_ session: WCSession) { SoulGolfPairedWatch.clear(); syncLogger.info("session became inactive") }
    func sessionDidDeactivate(_ session: WCSession) { SoulGolfPairedWatch.clear(); syncLogger.info("session deactivated; reactivating"); session.activate() }
}
