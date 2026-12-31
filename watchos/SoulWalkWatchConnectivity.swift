import Foundation
import WatchConnectivity
import Combine
import os
import CoreFoundation
import Security
import CryptoKit

/// Build a WatchConnectivity property-list payload. Optional workout values
/// must be omitted when unavailable; NSNull is valid JSON but is not a valid
/// WCSession message value and causes WCErrorDomain 7010.
func soulWalkWatchConnectivitySnapshot(sessionID: String, revision: Int, state: String,
                                       origin: String, startedAt: String?, seconds: Int,
                                       steps: Int?, miles: Double?, heartRate: Double?,
                                       activeCalories: Double?, status: String,
                                       updatedAt: String, activity: String? = nil, autoplayMusic: Bool = false) -> [String: Any] {
    var value: [String: Any] = ["sessionId": sessionID, "revision": revision,
                                "state": state, "origin": origin, "seconds": seconds,
                                "status": status, "updatedAt": updatedAt]
    if let startedAt { value["startedAt"] = startedAt }
    if let steps { value["steps"] = steps }
    if let miles { value["miles"] = miles }
    if let heartRate { value["heartRate"] = heartRate }
    if let activeCalories { value["activeCalories"] = activeCalories }
    if let activity { value["activity"] = activity }
    if autoplayMusic { value["autoplayMusic"] = true }
    return value
}

@MainActor
final class SoulWalkWatchConnectivity: NSObject, WCSessionDelegate, ObservableObject {
    @Published private(set) var golfHole: Int?
    @Published private(set) var golfDistance: Double?
    @Published private(set) var golfUpdatedAt: Date?
    @Published private(set) var golfExpiresAt: Date?
    @Published private(set) var golfReachable = false
    @Published private(set) var golfSource = "UNAVAILABLE"
    @Published private(set) var golfRound: GolfRoundMetadata?
    @Published private(set) var golfRoundActive = false
    @Published private(set) var scorecardV2: GolfScorecardV2Snapshot?
    @Published private(set) var scorecardV2Round: [GolfScorecardV2Snapshot] = []
    @Published private(set) var syntheticScorecardProgress = GolfSyntheticScorecardProgress()
    @Published private(set) var syntheticScoreOnlyAvailable = false
    var syntheticScorecardRoundForDisplay: [GolfScorecardV2Snapshot] {
        guard !scorecardV2Round.isEmpty else { return [] }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard scorecardV2Round.allSatisfy({ min($0.permissionExpiresAt, $0.sourceExpiresAt) > now }) else {
            clearScorecardV2("Synthetic permission expired; course details were cleared and scores were kept.", preserveSyntheticProgress: true)
            return []
        }
        return scorecardV2Round
    }
    var syntheticScorecardForDisplay: GolfScorecardV2Snapshot? {
        guard let value = scorecardV2 else { return nil }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard min(value.permissionExpiresAt, value.sourceExpiresAt) > now else {
            clearScorecardV2("Synthetic permission expired; course details were cleared and scores were kept.", preserveSyntheticProgress: true)
            return nil
        }
        return value
    }
    @Published private(set) var scorecardV2Status = "Awaiting recipient-bound Watch authorization."
    @Published private(set) var licensedScorecardV2: GolfLicensedScorecardV2.Snapshot?
    @Published private(set) var manualGolfCard: SoulGolfManualWatchCard?
    private var manualGolfExpiry: Task<Void, Never>?
    private var manualGolfSourceCard: SoulGolfManualWatchCard?
    private var manualGolfRound: SoulGolfManualWatchRound?
    private var manualGolfScores: [Int: SoulGolfManualWatchScore] = [:]
    private var manualAerialPreload: Task<Void, Never>?
    private var manualAerialURLs: Set<URL> = []
    var manualGolfRoundId: String? { manualGolfRound?.id }
    var manualGolfMapsPreparing: Bool { manualGolfRound?.mapsPreparing == true }
    var manualGolfOfflineReady: Bool { manualGolfRound != nil }
    private var retiredManualGolfTokens: [String: Date] = [:]
    @Published private(set) var memberCourseV2Hole: SoulGolfMemberCourseWatchHole?
    @Published private(set) var memberCourseV2MemberScope: String?
    @Published private(set) var publicHoleMap: (thumbnail: SoulGolfFairwayMapperThumbnail, holeNumber: Int)?
    private var publicHoleMapExpiry: Task<Void, Never>?
    private var publicHoleMapBinding: (member: String, round: String, course: String, hole: Int)?
    @Published private(set) var memberCourseV2Status = "No authorized course received from iPhone."
    @Published private(set) var licensedScorecardV2Status = "Select a course and start a round on iPhone to see it here."
    @Published private(set) var licensedScoreOnlyIdentity: GolfLicensedScoreOnlyIdentity?
    @Published private(set) var licensedScoreOnlyAvailable = false
    var licensedScorecardV2ForDisplay: GolfLicensedScorecardV2.Snapshot? {
        guard let value = licensedScorecardV2 else { return nil }
        let deadline = min(value.expiresAt, value.sourceExpiresAt, value.accessValidUntil, value.pairValidUntil, value.roundValidUntil, value.entitlementAccessUntil)
        guard Int64(Date().timeIntervalSince1970 * 1000) < deadline else {
            clearLicensedScorecardV2("Authorized course access expired; temporary course facts cleared.")
            return nil
        }
        return value
    }
    @Published private(set) var appForegroundState = "unknown"
    @Published private(set) var wcActivationState = "notActivated"
    @Published private(set) var wcCompanionInstalled = false
    @Published private(set) var wcReachable = false
    @Published private(set) var wcDelegateOwned = false
    @Published private(set) var lastActivationCallbackAt: Int64?
    @Published private(set) var lastActivationCallbackState = "not-received"
    @Published private(set) var lastActivationCallbackErrorCode: Int?
    @Published private(set) var lastReachabilityCallbackAt: Int64?
    @Published private(set) var lastReachabilityCallbackValue: Bool?
    @Published private(set) var lastPingReceivedAt: Int64?
    @Published private(set) var lastPingReplySentAt: Int64?
    @Published private(set) var lastPingReplyOutcome = "not-sent"
    @Published private(set) var lastNativeErrorAt: Int64?
    @Published private(set) var lastNativeErrorDomain: String?
    @Published private(set) var lastNativeErrorCode: Int?
    @Published private(set) var lastNativeErrorContext: String?
    @Published private(set) var lastAppLifecycleSource = "not-received"
    @Published private(set) var lastAppLifecycleAt: Int64?
    private let derivedGolf = SoulGolfDerivedWatchReceiver.shared
    private var permittedRoundExpiry: Task<Void, Never>?
    private var golfRoundRevision = -1
    private var golfRevision = -1
    private struct DerivedChunkState { let batch:String;let total:Int;let digest:String;var next=0;var bytes=Data() }
    private var derivedChunk:DerivedChunkState?
    private var scorecardV2Expiry: Task<Void, Never>?
    private var scorecardV2Sequence = 0
    private var scorecardV2Seen = Set<String>()
    private struct SyntheticContinuityRecord: Codable {
        let schema: Int
        let roundID: String?
        let memberId, phoneScope, watchScope, pairingBinding: String
        let snapshots: [GolfScorecardV2Snapshot]
        let progress: GolfSyntheticScorecardProgress
        let progressUpdatedAt: Int64?
        let sequence: Int
        let seen: [String]
        let expiresAt: Int64
    }
    private var syntheticScorecardVault: SoulGolfWatchVault?
    private let syntheticScorecardVaultID = SoulGolfWatchVault.subject(["soulgolf.synthetic-scorecard-continuity.v1"])
    private let syntheticScoreProgressVaultID = SoulGolfWatchVault.subject(["soulgolf.synthetic-score-progress.v1"])
    private var syntheticScoreProgressRecord: GolfSyntheticScoreProgressRecord?
    private var licensedScorecardV2Expiry: Task<Void, Never>?
    private var licensedScoreContinuityVault: SoulGolfWatchVault?
    private let licensedScoreIdentityVaultID = SoulGolfWatchVault.subject(["soulgolf.licensed-score-only-identity.v1"])
    private var licensedScorecardV2Sequence: Int64 = 0
    private var licensedScorecardV2Seen = Set<String>()
    private var licensedScorecardV2PairGeneration: Int64?
    private var licensedScorecardV2PairRevision: Int64 = 0
    private var licensedScorecardV2RoundRevisions: [String: Int64] = [:]
    // V3 replay state is metadata only and remains volatile with the in-memory
    // authorized course snapshot.
    private var directCacheWatchV3Sequence: Int64 = 0
    private var directCacheWatchV3PairRevision: Int64 = 0
    private var directCacheWatchV3PairGeneration: Int64?
    private var directCacheWatchV3RoundRevisions: [String:Int64] = [:]
    private var directCacheWatchV3Seen = Set<String>()
    private var memberCourseV2Sequence: Int64 = 0
    private var memberCourseV2DisplayAcknowledged = Set<Int64>()
    private var memberCourseV2Expiry: Task<Void, Never>?
    private var memberCourseV2Seen = Set<String>()
    // Ephemeral challenge prevents replay after process restart without storing
    // licensed course facts or a course-transfer receipt on the Watch.
    private var memberCourseV2Challenge = UUID().uuidString.lowercased()
    private var foregroundRetryTask: Task<Void, Never>?

    private func syntheticVault() throws -> SoulGolfWatchVault {
        if let syntheticScorecardVault { return syntheticScorecardVault }
        let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("SoulGolfSyntheticScorecard", isDirectory: true)
        let vault = try SoulGolfWatchVault(directory: base, service: "com.soulanova.golf.watch.synthetic-scorecard.v1")
        syntheticScorecardVault = vault
        return vault
    }

    private func licensedScoreVault() throws -> SoulGolfWatchVault {
        if let licensedScoreContinuityVault { return licensedScoreContinuityVault }
        let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("SoulGolfScoreContinuity", isDirectory: true)
        let vault = try SoulGolfWatchVault(directory: base, service: "com.soulanova.golf.watch.score-only.v1")
        licensedScoreContinuityVault = vault
        return vault
    }

    private func persistLicensedScoreIdentity(_ snapshot: GolfLicensedScorecardV2.Snapshot, selectedHole: Int? = nil) {
        guard let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
              let watch = SoulGolfWatchInstallation.existingScope(), watch == snapshot.watchInstallationScope,
              let pairing = SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope: watch),
              pairing == snapshot.pairingBindingSHA256 else { return }
        let prior = licensedScoreOnlyIdentity
        let hole = selectedHole ?? ((prior?.roundId == snapshot.roundId && prior?.memberScope == snapshot.memberScope) ? prior!.selectedHole : snapshot.holeNumber)
        let record = GolfLicensedScoreOnlyIdentity(schema: 1, memberScope: snapshot.memberScope,
            phoneInstallationScope: snapshot.phoneInstallationScope, watchInstallationScope: snapshot.watchInstallationScope,
            pairingBindingSHA256: snapshot.pairingBindingSHA256, roundId: snapshot.roundId,
            pairGeneration: snapshot.pairGeneration,
            selectedHole: hole, updatedAt: Int64(Date().timeIntervalSince1970 * 1000))
        guard record.isValid(owner: owner, watch: watch, pairing: pairing),
              let bytes = try? JSONEncoder().encode(record), let vault = try? licensedScoreVault() else { return }
        do {
            try vault.put(bytes, id: licensedScoreIdentityVaultID)
            licensedScoreOnlyIdentity = record
            licensedScoreOnlyAvailable = true
        } catch { syncLogger.error("licensed score identity save failed") }
    }

    private func restoreLicensedScoreOnlyIdentity() {
        guard let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
              let watch = SoulGolfWatchInstallation.existingScope(),
              let pairing = SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope: watch),
              let vault = try? licensedScoreVault() else { return }
        let stored: Data?
        do { stored = try vault.get(licensedScoreIdentityVaultID) } catch { return }
        guard let bytes = stored else { return }
        guard bytes.count <= 16_384,
              let record = try? JSONDecoder().decode(GolfLicensedScoreOnlyIdentity.self, from: bytes),
              record.isValid(owner: owner, watch: watch, pairing: pairing) else {
            try? vault.remove(licensedScoreIdentityVaultID)
            licensedScoreOnlyIdentity = nil
            licensedScoreOnlyAvailable = false
            return
        }
        licensedScoreOnlyIdentity = record
        licensedScoreOnlyAvailable = true
    }

    func selectLicensedScoreOnlyHole(_ hole: Int) {
        guard (1...18).contains(hole), var record = licensedScoreOnlyIdentity,
              let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
              let watch = SoulGolfWatchInstallation.existingScope(),
              let pairing = SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope: watch) else { return }
        record.selectedHole = hole
        record.updatedAt = Int64(Date().timeIntervalSince1970 * 1000)
        guard record.isValid(owner: owner, watch: watch, pairing: pairing),
              let bytes = try? JSONEncoder().encode(record), let vault = try? licensedScoreVault() else { return }
        do { try vault.put(bytes, id: licensedScoreIdentityVaultID); licensedScoreOnlyIdentity = record }
        catch { syncLogger.error("licensed score navigation save failed") }
    }

    private func clearLicensedScoreOnlyIdentity() {
        licensedScoreOnlyIdentity = nil
        licensedScoreOnlyAvailable = false
        if let vault = try? licensedScoreVault() { try? vault.remove(licensedScoreIdentityVaultID) }
    }

    private func retainLicensedRoundIdentity(_ snapshot: GolfLicensedScorecardV2.Snapshot) {
        if let prior = licensedScoreOnlyIdentity,
           prior.memberScope != snapshot.memberScope || prior.phoneInstallationScope != snapshot.phoneInstallationScope ||
           prior.watchInstallationScope != snapshot.watchInstallationScope || prior.pairingBindingSHA256 != snapshot.pairingBindingSHA256 ||
           prior.pairGeneration != snapshot.pairGeneration {
            clearLicensedScoreOnlyIdentity()
        }
        persistLicensedScoreIdentity(snapshot)
    }

    private func persistSyntheticScorecard() {
        let progressUpdatedAt = Int64(Date().timeIntervalSince1970 * 1000)
        guard !scorecardV2Round.isEmpty, let first = scorecardV2Round.first,
              let roundID = GolfSyntheticScoreProgressRecord.roundID(for: first.messageId),
              let expiresAt = scorecardV2Round.map({ min($0.permissionExpiresAt, $0.sourceExpiresAt) }).min(),
              let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String, owner == first.memberId,
              let bytes = try? JSONEncoder().encode(SyntheticContinuityRecord(schema: 1, roundID: roundID, memberId: first.memberId,
                phoneScope: first.phoneInstallationScope, watchScope: first.watchInstallationScope, pairingBinding: first.pairingBindingSHA256,
                snapshots: scorecardV2Round, progress: syntheticScorecardProgress, progressUpdatedAt: progressUpdatedAt, sequence: scorecardV2Sequence,
                seen: Array(scorecardV2Seen).sorted().suffix(64).map { $0 }, expiresAt: expiresAt)),
              let vault = try? syntheticVault() else { return }
        persistSyntheticScoreOnlyProgress(member: first.memberId, phone: first.phoneInstallationScope,
            watch: first.watchInstallationScope, pairing: first.pairingBindingSHA256, roundID: roundID, updatedAt: progressUpdatedAt)
        do { try vault.put(bytes, id: syntheticScorecardVaultID) }
        catch { syncLogger.error("synthetic scorecard continuity save failed") }
    }

    private func persistSyntheticScoreOnlyProgress(member: String, phone: String, watch: String, pairing: String,
                                                   roundID: String? = nil, updatedAt: Int64? = nil) {
        guard syntheticScorecardProgress.isValidScoreOnly(),
              let roundID = roundID ?? scorecardV2Round.first.flatMap({ GolfSyntheticScoreProgressRecord.roundID(for: $0.messageId) }) ?? syntheticScoreProgressRecord?.roundID,
              let vault = try? syntheticVault() else { return }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let persistedAt = updatedAt ?? now
        let record = GolfSyntheticScoreProgressRecord(schema: 1, roundID: roundID,
            memberID: member, phoneScope: phone, watchScope: watch, pairingBinding: pairing,
            progress: syntheticScorecardProgress, updatedAt: persistedAt)
        guard record.isValid(owner: member, watch: watch, pairing: pairing, now: now),
              let bytes = try? JSONEncoder().encode(record) else { return }
        do {
            try vault.put(bytes, id: syntheticScoreProgressVaultID)
            syntheticScoreProgressRecord = record
            syntheticScoreOnlyAvailable = scorecardV2Round.isEmpty
        } catch { syncLogger.error("synthetic score progress save failed") }
    }

    private func restoreSyntheticScoreOnlyProgress(owner: String, watch: String, pairing: String, now: Int64) {
        guard let vault = try? syntheticVault() else { return }
        let stored: Data?
        do { stored = try vault.get(syntheticScoreProgressVaultID) } catch { return }
        guard let bytes = stored else { return }
        guard bytes.count <= 32_768,
              let record = try? JSONDecoder().decode(GolfSyntheticScoreProgressRecord.self, from: bytes),
              record.isValid(owner: owner, watch: watch, pairing: pairing, now: now) else {
            try? vault.remove(syntheticScoreProgressVaultID)
            syntheticScoreProgressRecord = nil
            syntheticScoreOnlyAvailable = false
            return
        }
        syntheticScoreProgressRecord = record
        syntheticScorecardProgress = record.progress
        syntheticScoreOnlyAvailable = true
    }

    private func restoreSyntheticScorecard() {
        guard let vault = try? syntheticVault() else { return }
        guard let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
              let watch = SoulGolfWatchInstallation.existingScope(),
              let pairing = SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope: watch) else {
            return
        }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        // Restore the score-only journal even when expiry already removed the
        // separate course snapshot record in the previous process.
        restoreSyntheticScoreOnlyProgress(owner: owner, watch: watch, pairing: pairing, now: now)
        let stored: Data?
        do { stored = try vault.get(syntheticScorecardVaultID) } catch { return }
        guard let bytes = stored, bytes.count <= 1_500_000 else { return }
        guard let record = try? JSONDecoder().decode(SyntheticContinuityRecord.self, from: bytes) else {
            try? vault.remove(syntheticScorecardVaultID); return
        }
        let rows = record.snapshots.sorted { $0.holeNumber < $1.holeNumber }
        let roundID = rows.first.flatMap({ GolfSyntheticScoreProgressRecord.roundID(for: $0.messageId) })
        let identityValid = record.schema == 1 && record.memberId == owner && record.watchScope == watch && record.pairingBinding == pairing &&
            record.phoneScope == rows.first?.phoneInstallationScope && record.progress.isValidScoreOnly() &&
            roundID != nil && (record.roundID == nil || record.roundID == roundID)
        guard identityValid else {
            try? vault.remove(syntheticScorecardVaultID)
            try? vault.remove(syntheticScoreProgressVaultID)
            syntheticScoreProgressRecord = nil
            syntheticScoreOnlyAvailable = false
            return
        }
        guard let roundID else { return }
        let progressToRestore: GolfSyntheticScorecardProgress
        if let scoreOnlyRecord = syntheticScoreProgressRecord, scoreOnlyRecord.roundID == roundID,
           scoreOnlyRecord.updatedAt >= (record.progressUpdatedAt ?? 0) {
            progressToRestore = scoreOnlyRecord.progress
        } else {
            progressToRestore = record.progress
            syntheticScorecardProgress = progressToRestore
            persistSyntheticScoreOnlyProgress(member: record.memberId, phone: record.phoneScope,
                watch: record.watchScope, pairing: record.pairingBinding, roundID: roundID,
                updatedAt: record.progressUpdatedAt ?? now)
        }
        guard record.expiresAt > now else {
            // Migrate scores from Build 62's combined record before removing
            // its expired course snapshots. Scores have no course facts or
            // permission and remain bound to the same member and Watch.
            syntheticScorecardProgress = progressToRestore
            persistSyntheticScoreOnlyProgress(member: record.memberId, phone: record.phoneScope,
                watch: record.watchScope, pairing: record.pairingBinding, roundID: roundID)
            try? vault.remove(syntheticScorecardVaultID)
            scorecardV2 = nil; scorecardV2Round = []
            scorecardV2Status = "Course authorization expired; saved score progress remains on this Watch."
            return
        }
        guard record.expiresAt == rows.map({ min($0.permissionExpiresAt, $0.sourceExpiresAt) }).min(),
              record.sequence >= (rows.map(\.sequence).max() ?? Int.max),
              progressToRestore.isValid(for: rows, now: now, member: owner, watch: watch, pairing: pairing),
              Set(record.seen).count == record.seen.count, record.seen.count <= 64,
              rows.allSatisfy({ record.seen.contains($0.messageId) }) else {
            try? vault.remove(syntheticScorecardVaultID)
            scorecardV2Status = "Course details could not be restored; saved score progress remains on this Watch."
            return
        }
        scorecardV2Round = rows; scorecardV2 = rows.last; scorecardV2Sequence = record.sequence
        scorecardV2Seen = Set(record.seen); syntheticScorecardProgress = progressToRestore
        syntheticScoreOnlyAvailable = false
        scorecardV2Status = "Synthetic test scorecard restored · fictional data only."
        scorecardV2Expiry?.cancel()
        scorecardV2Expiry = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(max(0, Double(record.expiresAt - Int64(Date().timeIntervalSince1970 * 1000))) * 1_000_000))
            guard !Task.isCancelled, let self, self.scorecardV2Round.last?.messageId == rows.last?.messageId else { return }
            self.clearScorecardV2("Synthetic permission expired; course details were cleared and scores were kept.", preserveSyntheticProgress: true)
        }
    }

    func updateSyntheticScorecardProgress(_ progress: GolfSyntheticScorecardProgress) {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard progress.isValidScoreOnly() else { return }
        if let first = scorecardV2Round.first {
            let expiry = scorecardV2Round.map { min($0.permissionExpiresAt, $0.sourceExpiresAt) }.min() ?? 0
            if expiry <= now {
                clearScorecardV2("Synthetic permission expired; course details were cleared and scores were kept.", preserveSyntheticProgress: true)
            } else {
                guard progress.isValid(for: scorecardV2Round, now: now, member: first.memberId,
                    watch: first.watchInstallationScope, pairing: first.pairingBindingSHA256) else { return }
                syntheticScorecardProgress = progress
                persistSyntheticScorecard()
                return
            }
        }
        guard syntheticScoreOnlyAvailable, let record = syntheticScoreProgressRecord else { return }
        syntheticScorecardProgress = progress
        persistSyntheticScoreOnlyProgress(member: record.memberID, phone: record.phoneScope,
            watch: record.watchScope, pairing: record.pairingBinding, roundID: record.roundID)
    }

    private func positiveRevision(_ raw: Any?) -> Int64? {
        guard let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.isFinite, number.doubleValue.rounded(.towardZero) == number.doubleValue,
              number.doubleValue > 0, number.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return number.int64Value
    }

    private func nonnegativeRevision(_ raw: Any?) -> Int64? {
        guard let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.isFinite, number.doubleValue.rounded(.towardZero) == number.doubleValue,
              number.doubleValue >= 0, number.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return number.int64Value
    }

    private func clearScorecardV2(_ status: String, preserveSyntheticProgress: Bool = false) {
        let priorRound = scorecardV2Round
        scorecardV2Expiry?.cancel(); scorecardV2Expiry = nil
        scorecardV2 = nil; scorecardV2Round = []; scorecardV2Status = status
        if preserveSyntheticProgress, let record = syntheticScoreProgressRecord ?? priorRound.first.flatMap({ row -> GolfSyntheticScoreProgressRecord? in
            guard let roundID = GolfSyntheticScoreProgressRecord.roundID(for: row.messageId) else { return nil }
            return GolfSyntheticScoreProgressRecord(schema: 1, roundID: roundID,
                memberID: row.memberId, phoneScope: row.phoneInstallationScope, watchScope: row.watchInstallationScope,
                pairingBinding: row.pairingBindingSHA256, progress: syntheticScorecardProgress,
                updatedAt: Int64(Date().timeIntervalSince1970 * 1000))
        }) {
            persistSyntheticScoreOnlyProgress(member: record.memberID, phone: record.phoneScope,
                watch: record.watchScope, pairing: record.pairingBinding, roundID: record.roundID)
        } else if !preserveSyntheticProgress {
            syntheticScorecardProgress = GolfSyntheticScorecardProgress()
            syntheticScoreOnlyAvailable = false
            syntheticScoreProgressRecord = nil
            if let vault = try? syntheticVault() { try? vault.remove(syntheticScoreProgressVaultID) }
        }
        if let vault = try? syntheticVault() { try? vault.remove(syntheticScorecardVaultID) }
    }

    private func clearLicensedScorecardV2(_ status: String) {
        licensedScorecardV2Expiry?.cancel(); licensedScorecardV2Expiry = nil
        licensedScorecardV2 = nil; licensedScorecardV2Status = status
    }

    private func clearMemberCourseV2(_ status:String, keepPublicMap: Bool = false) {
        memberCourseV2Expiry?.cancel();memberCourseV2Expiry=nil
        memberCourseV2Hole=nil;memberCourseV2MemberScope=nil;memberCourseV2Status=status
        memberCourseV2Challenge=UUID().uuidString.lowercased()
        memberCourseV2DisplayAcknowledged.removeAll(keepingCapacity:true)
        if !keepPublicMap { clearPublicHoleMap() }
    }

    private func clearPublicHoleMap() {
        publicHoleMapExpiry?.cancel()
        publicHoleMapExpiry = nil
        publicHoleMap = nil
        publicHoleMapBinding = nil
    }
    /// Sends a data-free acknowledgment only after SwiftUI has actually shown
    /// the volatile, validated member hole screen. It contains a per-attempt
    /// sequence solely for correlation and never persists course facts.
    func confirmMemberCourseV2Displayed(sequence:Int64) {
        guard memberCourseV2Hole?.sequence==sequence,
              !memberCourseV2DisplayAcknowledged.contains(sequence) else{return}
        let session=WCSession.default
        // WCSession.isPaired is iOS-only. On watchOS require the companion app
        // to be installed and the live session to be reachable; the preceding
        // one-use challenge/sequence still binds this acknowledgment to the
        // same paired iPhone transfer.
        guard WCSession.isSupported(),session.activationState == .activated,
              session.isCompanionAppInstalled,session.isReachable else{return}
        memberCourseV2DisplayAcknowledged.insert(sequence)
        session.sendMessage(["type":"soulgolf.member-course-watch-v2-display-ack","schemaVersion":1,"sequence":sequence],replyHandler:{reply in
            if reply["accepted"] as? Bool != true { Task { @MainActor [weak self] in self?.memberCourseV2DisplayAcknowledged.remove(sequence) } }
        },errorHandler:{_ in Task { @MainActor [weak self] in self?.memberCourseV2DisplayAcknowledged.remove(sequence) }})
    }
    private func memberCourseV2SourceSignatureValid(_ message:[String:Any])->Bool {
        guard let receipt=message["sourceReceipt"] as? String,receipt.utf8.count<=8192,
              let envelopeBytes=Data(base64Encoded:receipt),envelopeBytes.base64EncodedString()==receipt,
              let envelope=try? JSONSerialization.jsonObject(with:envelopeBytes) as? [String:Any],
              Set(envelope.keys)==Set(["algorithm","payloadBase64","signatureBase64","signerCertificateDERBase64"]),
              envelope["algorithm"] as? String=="ECDSA-SHA256",
              let payloadText=envelope["payloadBase64"] as? String,let payload=Data(base64Encoded:payloadText),payload.base64EncodedString()==payloadText,
              let signatureText=envelope["signatureBase64"] as? String,let signature=Data(base64Encoded:signatureText),signature.base64EncodedString()==signatureText,
              let peerText=message["peerCertificateDERBase64"] as? String,let peer=Data(base64Encoded:peerText),peer.base64EncodedString()==peerText,
              let signerText=envelope["signerCertificateDERBase64"] as? String,let signer=Data(base64Encoded:signerText),signer==peer,
              let certificate=SecCertificateCreateWithData(nil,signer as CFData),let key=SecCertificateCopyKey(certificate) else{return false}
        return SecKeyVerifySignature(key,.ecdsaSignatureMessageX962SHA256,payload as CFData,signature as CFData,nil)
    }
    private func digest(_ data:Data)->String { SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined() }
    /// Receives only through the already-paired live WCSession. The source
    /// receipt is verified against its TLS leaf and enforces the provider's
    /// direct-volatile permission. Course facts are never written to disk.
    private func receiveMemberCourseWatchV2(_ message:[String:Any],session:WCSession)->[String:Any] {
        var diagnosticStages=["v2_watch_packet_received"]
        // A delayed refresh from a previous handshake must never remove the
        // authorized hole that is already on screen.
        guard session === WCSession.default, session.activationState == .activated,
              session.isCompanionAppInstalled,
              message["challenge"] as? String==memberCourseV2Challenge,
              let sequence = message["sequence"] as? Int64,
              sequence >= memberCourseV2Sequence else {
            return ["accepted":false,"reason":"member-course-v2-stale-delivery"]
        }
        guard memberCourseV2SourceSignatureValid(message) else {
            diagnosticStages.append("v2_watch_signature_rejected")
            clearMemberCourseV2("The iPhone course signature could not be verified.", keepPublicMap: true)
            return ["accepted":false,"reason":"member-course-v2-signature-invalid","diagnosticCode":"source_signature_invalid","diagnosticStages":diagnosticStages]
        }
        diagnosticStages.append("v2_watch_signature_validated")
        let keys:Set<String>=["type","schemaVersion","challenge","phoneCacheReopened","memberId","phoneInstallationScope","roundId","publicId","courseId","teeId","holeNumber","sequence","issuedAt","acquiredAt","courseExpiresAt","requestId","sourceDataSHA256","sourceReceipt","peerCertificateDERBase64","hole","holeProjectionSHA256"]
        let now=Int64(Date().timeIntervalSince1970*1000)
        guard Set(message.keys)==keys,message["type"] as? String=="soulgolf.member-course-watch.v2",message["schemaVersion"] as? Int==2,
              message["phoneCacheReopened"] as? Bool==true,
              let member=message["memberId"] as? String,UUID(uuidString:member) != nil,
              let phone=message["phoneInstallationScope"] as? String,UUID(uuidString:phone) != nil,
              let round=message["roundId"] as? String,round.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let publicId=message["publicId"] as? String,publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let course=message["courseId"] as? String,!course.isEmpty,course.utf8.count<=150,
              let tee=message["teeId"] as? String,!tee.isEmpty,tee.utf8.count<=150,
              let holeNumber=message["holeNumber"] as? Int,(1...18).contains(holeNumber),
              let issued=message["issuedAt"] as? Int64,issued<=now+5_000,issued>=now-120_000,
              let acquired=message["acquiredAt"] as? Int64,acquired>0,acquired<=issued,
              let expires=message["courseExpiresAt"] as? Int64,expires==acquired+365*24*60*60*1000,now<expires,
              let requestId=message["requestId"] as? String,requestId.range(of:"^[A-Za-z0-9._:-]{1,160}$",options:.regularExpression) != nil,
              let sourceHash=message["sourceDataSHA256"] as? String,sourceHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
              let projectionHash=message["holeProjectionSHA256"] as? String,projectionHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
              let receipt=message["sourceReceipt"] as? String,receipt.utf8.count<=8192,let envelopeBytes=Data(base64Encoded:receipt),envelopeBytes.base64EncodedString()==receipt,
              let envelope=try? JSONSerialization.jsonObject(with:envelopeBytes) as? [String:Any],Set(envelope.keys)==Set(["algorithm","payloadBase64","signatureBase64","signerCertificateDERBase64"]),
              envelope["algorithm"] as? String=="ECDSA-SHA256",
              let payloadText=envelope["payloadBase64"] as? String,let signedBytes=Data(base64Encoded:payloadText),signedBytes.base64EncodedString()==payloadText,
              let signatureText=envelope["signatureBase64"] as? String,let signature=Data(base64Encoded:signatureText),signature.base64EncodedString()==signatureText,
              let peerText=message["peerCertificateDERBase64"] as? String,let peer=Data(base64Encoded:peerText),peer.base64EncodedString()==peerText,
              let signerText=envelope["signerCertificateDERBase64"] as? String,let signer=Data(base64Encoded:signerText),signer==peer,
              let certificate=SecCertificateCreateWithData(nil,signer as CFData),let publicKey=SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(publicKey,.ecdsaSignatureMessageX962SHA256,signedBytes as CFData,signature as CFData,nil),
              let signed=try? JSONSerialization.jsonObject(with:signedBytes) as? [String:Any],
              signed["schemaVersion"] as? String=="soulgolf.course-source-receipt.v1",signed["environment"] as? String=="development",
              signed["providerId"] as? String=="STRACKA_GI",signed["sourceClass"] as? String=="STRACKA_INTERNAL",
              signed["licenseEvidence"] as? String=="ryan-powell-written-2026-11-25",signed["memberId"] as? String==member,
              signed["publicId"] as? String==publicId,signed["requestId"] as? String==requestId,signed["sourceDataSHA256"] as? String==sourceHash,
              signed["acquiredAt"] as? Int64==acquired,signed["courseExpiresAt"] as? Int64==expires,
              signed["watchDelivery"] as? String=="paired-device-direct-volatile",signed["watchPersistence"] as? Bool==false,
              signed["serverPersistence"] as? Bool==false,signed["noAITransfer"] as? Bool==true,
              signed["providerAuthorization"] as? String=="active-api-token-accepted-at-acquisition",
              let cache=signed["phoneCache"] as? [String:Any],Set(cache.keys)==Set(["allowed","encrypted","expiresAt"]),
              cache["allowed"] as? Bool==true,cache["encrypted"] as? Bool==true,(cache["expiresAt"] as? Int64)==expires,
              signed["deviceRetentionMs"] as? Int64==365*24*60*60*1000,
              let membership=signed["membershipRevision"] as? Int,membership>0,
              SoulGolfCourseSourceReceiptFields.accepts(signed,publicId:publicId),
              let rawHole=message["hole"] as? [String:Any],
              Set(["courseName","teeName","holeId","holeNumber","par","handicap","publishedDistance","publishedUnit","references","chains"]).isSubset(of:Set(rawHole.keys)),
              Set(rawHole.keys).isSubset(of:["courseName","teeName","holeId","holeNumber","par","handicap","publishedDistance","publishedUnit","references","chains","fairwayMapperThumbnail","chainDetail"]),
              rawHole["holeNumber"] as? Int==holeNumber,let holeId=rawHole["holeId"] as? Int,holeId>0,
              let name=rawHole["courseName"] as? String,!name.isEmpty,name.utf8.count<=300,
              let teeName=rawHole["teeName"] as? String,!teeName.isEmpty,teeName.utf8.count<=200,
              let unit=rawHole["publishedUnit"] as? String,unit=="provider-unconfirmed",
              let refs=rawHole["references"] as? [String:[String:Double]],Set(refs.keys).isSubset(of:["tee-reference","approach-reference","green-reference","green-front","green-center","green-back","tee","approach"]),
              refs.values.allSatisfy({Set($0.keys)==Set(["latitude","longitude"]) && ($0["latitude"] ?? 90).isFinite && abs($0["latitude"] ?? 90)<85 && ($0["longitude"] ?? 181).isFinite && abs($0["longitude"] ?? 181)<=180}),
              let rawChains=rawHole["chains"] as? [[String:Any]],rawChains.count<=256,
              rawHole["chainDetail"]==nil || (rawHole["chainDetail"] as? String=="omitted-size" && rawChains.isEmpty),
              let holeBytes=try? JSONSerialization.data(withJSONObject:rawHole,options:[.sortedKeys]),digest(holeBytes)==projectionHash,holeBytes.count<=48_000,
              let parValue=rawHole["par"],parValue is NSNull || ((parValue as? Int).map{(1...10).contains($0)} ?? false),
              let handicapValue=rawHole["handicap"],handicapValue is NSNull || ((handicapValue as? Int).map{(1...18).contains($0)} ?? false),
              let distanceValue=rawHole["publishedDistance"],distanceValue is NSNull || ((distanceValue as? Double).map{$0.isFinite && (0...2000).contains($0)} ?? false) else {
            diagnosticStages.append("v2_watch_payload_rejected")
            clearMemberCourseV2("The iPhone course could not be verified or has expired.", keepPublicMap: true);return ["accepted":false,"reason":"member-course-v2-validation-failed","diagnosticCode":"watch_payload_binding_or_schema_invalid","diagnosticStages":diagnosticStages]
        }
        var chains:[SoulGolfDerivedHoleView.Chain]=[]
        for item in rawChains {
            guard Set(item.keys)==Set(["key","kind","points"]),let key=item["key"] as? String,key.utf8.count<=200,
                  let kind=item["kind"] as? String,SoulGolfDerivedHoleView.kinds.contains(kind),
                  let points=item["points"] as? [[String:Double]],(2...4096).contains(points.count) else{return ["accepted":false,"reason":"invalid-hole-geometry","diagnosticCode":"watch_geometry_invalid","diagnosticStages":diagnosticStages+["v2_watch_payload_rejected"]]}
            let values=points.compactMap{p->SoulGolfDerivedHoleView.Point? in guard Set(p.keys)==Set(["latitude","longitude"]),let lat=p["latitude"],let lon=p["longitude"],lat.isFinite,lon.isFinite,abs(lat)<85,abs(lon)<=180 else{return nil};return .init(latitude:lat,longitude:lon)}
            guard values.count==points.count else{return ["accepted":false,"reason":"invalid-hole-geometry","diagnosticCode":"watch_geometry_invalid","diagnosticStages":diagnosticStages+["v2_watch_payload_rejected"]]}
            chains.append(.init(key:key,kind:kind,points:values))
        }
        guard Set(chains.map(\.key)).count==chains.count else{return ["accepted":false,"reason":"invalid-hole-geometry","diagnosticCode":"watch_geometry_invalid","diagnosticStages":diagnosticStages+["v2_watch_payload_rejected"]]}
        let references=refs.mapValues{SoulGolfDerivedHoleView.Point(latitude:$0["latitude"]!,longitude:$0["longitude"]!)}
        let par=(rawHole["par"] as? Int),handicap=(rawHole["handicap"] as? Int),distance=rawHole["publishedDistance"] as? Double
        var fairwayMapperThumbnail:SoulGolfFairwayMapperThumbnail?
        let thumbnailKeys:Set<String>=["courseId","sourceSHA256","sourceURL","attribution","scope","fetchedAt","expiresAt","shapes"]
        if let raw=rawHole["fairwayMapperThumbnail"] as? [String:Any],
           (raw["scope"] as? String=="active-hole" ? Set(raw.keys)==thumbnailKeys.union(["holeNumber"]) && raw["holeNumber"] as? Int==holeNumber : Set(raw.keys)==thumbnailKeys),
           let data=try? JSONSerialization.data(withJSONObject:raw,options:[.sortedKeys]),
           let parsed=try? JSONDecoder().decode(SoulGolfFairwayMapperThumbnail.self,from:data),
           parsed.courseId==publicId,parsed.sourceURL=="https://api.fairwaymapper.com/api/interpreter",
           parsed.sourceSHA256.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
           ["hole-one","course-overview","active-hole"].contains(parsed.scope),
           parsed.attribution.contains("OpenStreetMap contributors"),parsed.attribution.contains("ODbL"),
           parsed.fetchedAt>0,parsed.fetchedAt<=now,parsed.expiresAt>now,
           (1...80).contains(parsed.shapes.count),parsed.shapes.allSatisfy({ shape in
               !shape.kind.isEmpty && shape.kind.utf8.count<=64 && (shape.closed ? (4...4096).contains(shape.points.count):(2...4096).contains(shape.points.count)) &&
               shape.points.allSatisfy({$0.latitude.isFinite && abs($0.latitude)<=90 && $0.longitude.isFinite && abs($0.longitude)<=180}) &&
               (!shape.closed || shape.points.first==shape.points.last)
           }),parsed.shapes.reduce(0,{$0+$1.points.count})<=6000 {
            fairwayMapperThumbnail=parsed
        }
        let view=SoulGolfMemberCourseWatchHole(schemaVersion:"soulgolf.member-course-watch-hole.v2",publicId:publicId,roundId:round,sourceNormalizedSHA256:projectionHash,courseName:name,courseId:course,teeId:tee,teeName:teeName,holeNumber:holeNumber,holeId:holeId,sequence:sequence,originalFetchedAt:acquired,cacheExpiresAt:expires,par:par,handicap:handicap,publishedDistance:distance,publishedUnit:unit,references:references,chains:chains,fairwayMapperThumbnail:fairwayMapperThumbnail)
        guard let viewBytes=try? JSONEncoder().encode(view) else{return ["accepted":false,"reason":"invalid-hole-view","diagnosticCode":"watch_view_encoding_failed","diagnosticStages":diagnosticStages+["v2_watch_payload_rejected"]]}
        let nowHash=digest(viewBytes)
        if sequence==memberCourseV2Sequence {
            guard memberCourseV2Seen.contains(nowHash) else{return ["accepted":false,"reason":"replayed-sequence","diagnosticCode":"watch_sequence_replayed","diagnosticStages":diagnosticStages+["v2_watch_payload_rejected"]]}
            memberCourseV2Challenge=UUID().uuidString.lowercased()
            guard memberCourseV2Hole?.sequence == sequence else {
                return ["accepted":false,"reason":"member-course-v2-display-cleared","diagnosticStages":diagnosticStages]
            }
            return ["accepted":true,"reason":"already-accepted","sequence":sequence,"diagnosticCode":"watch_packet_already_accepted","diagnosticStages":diagnosticStages+["v2_watch_payload_validated","v2_watch_display_model_published"]]
        }
        let samePublicHole = publicHoleMapBinding.map {
            $0.member == member && $0.round == round && $0.course == publicId && $0.hole == holeNumber
        } ?? false
        if let existing=memberCourseV2MemberScope,existing != member {
            clearMemberCourseV2("Account changed; prior temporary course details cleared.")
            memberCourseV2Sequence=0;memberCourseV2Seen.removeAll(keepingCapacity:true)
        } else {
            clearMemberCourseV2("Authorized course received from iPhone · temporary on Watch.", keepPublicMap: samePublicHole)
        }
        memberCourseV2Hole=view;memberCourseV2MemberScope=member;memberCourseV2Sequence=sequence;memberCourseV2Seen.insert(nowHash)
        if let thumbnail = fairwayMapperThumbnail,
           thumbnail.scope == "active-hole" || (thumbnail.scope == "hole-one" && holeNumber == 1) {
            clearPublicHoleMap()
            publicHoleMap = (thumbnail, holeNumber)
            publicHoleMapBinding = (member, round, publicId, holeNumber)
            let deadline = min(expires, thumbnail.expiresAt)
            publicHoleMapExpiry = Task { @MainActor [weak self] in
                let now = Int64(Date().timeIntervalSince1970 * 1000)
                do { try await Task.sleep(for: .milliseconds(max(0, deadline - now))) } catch { return }
                self?.clearPublicHoleMap()
            }
        }
        if memberCourseV2Seen.count>64,let first=memberCourseV2Seen.first{memberCourseV2Seen.remove(first)}
        memberCourseV2Expiry=Task{@MainActor [weak self] in
            try? await Task.sleep(nanoseconds:UInt64(max(0,Double(expires-Int64(Date().timeIntervalSince1970*1000)))*1_000_000))
            guard !Task.isCancelled,let self,self.memberCourseV2Hole?.sourceNormalizedSHA256==projectionHash else{return}
            self.clearMemberCourseV2("Course authorization expired; temporary course details cleared.")
        }
        diagnosticStages.append(contentsOf:["v2_watch_payload_validated","v2_watch_display_model_published"])
        return ["accepted":true,"sequence":sequence,"holeNumber":holeNumber,"publicId":publicId,"courseId":course,"teeId":tee,"diagnosticCode":"watch_display_model_published","diagnosticStages":diagnosticStages]
    }

    private func receiveDirectCacheWatchV3(_ message:[String:Any],session:WCSession)->[String:Any] {
        let enabled=Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String == "YES"
        guard enabled,session === WCSession.default,session.activationState == .activated,session.isCompanionAppInstalled,
              let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
              let watchScope=SoulGolfWatchInstallation.existingScope(),
              let pairing=SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope:watchScope),
              let caText=Bundle.main.object(forInfoDictionaryKey:"SoulGolfScorecardWatchV2CADERBase64") as? String,
              let caDER=Data(base64Encoded:caText),caDER.base64EncodedString()==caText,
              let caSHA=Bundle.main.object(forInfoDictionaryKey:"SoulGolfScorecardWatchV2CASHA256") as? String,
              caSHA.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else {
            clearLicensedScorecardV2(enabled ? "Paired Watch identity or pinned Development CA is unavailable; no course data accepted." : "Direct-cache Watch V3 is disabled in this build.")
            return ["accepted":false,"reason":enabled ? "direct-v3-watch-identity-or-pinned-ca-unavailable":"direct-v3-disabled"]
        }
        let now=Int64(Date().timeIntervalSince1970*1000)
        var proposalRound:String?
        if let proposal=(message["signedAuthorization"] as? [String:Any])?["payloadBase64"] as? String,
           let proposalBytes=Data(base64Encoded:proposal),
           let proposalObject=try? JSONSerialization.jsonObject(with:proposalBytes) as? [String:Any] {
            proposalRound=proposalObject["roundId"] as? String
        }
        guard let proposalRound else {
            clearLicensedScorecardV2("Direct-cache V3 authorization envelope is malformed.")
            return ["accepted":false,"reason":"direct-v3-authorization-envelope-invalid"]
        }
        guard let value=GolfDirectCacheWatchV3.decode(message,caDER:caDER,caSHA256:caSHA,ownerMember:owner,
              watchScope:watchScope,pairingBinding:pairing,now:now,afterSequence:directCacheWatchV3Sequence,
              afterPairRevision:directCacheWatchV3PairRevision,
              afterRoundRevision:directCacheWatchV3RoundRevisions[proposalRound] ?? 0,
              seen:directCacheWatchV3Seen,allowIdenticalRetry:true) else {
            clearLicensedScorecardV2("Direct-cache V3 packet failed signature, device binding, source, sequence, digest or expiry validation.")
            return ["accepted":false,"reason":"direct-v3-packet-invalid"]
        }
        guard let courseData=message["courseData"] as? [String:Any],let holesSnapshotSHA256=courseData["holesSnapshotSHA256"] as? String else {
            return ["accepted":false,"reason":"direct-v3-course-digest-missing"]
        }
        if value.sequence == directCacheWatchV3Sequence, directCacheWatchV3Seen.contains(value.digest),
           licensedScorecardV2?.digest == value.digest {
            return ["type":"soulgolf.watch.scorecard.v3.ack","authorizationId":value.digest,"sequence":value.sequence,
                    "courseId":value.courseId,"teeId":value.teeId,"holesSnapshotSHA256":holesSnapshotSHA256,
                    "result":"alreadyAccepted","receivedAt":now]
        }
        if let generation=directCacheWatchV3PairGeneration,generation != value.pairGeneration {
            clearLicensedScorecardV2("Watch pairing generation changed; direct-cache data rejected.")
            clearLicensedScoreOnlyIdentity()
            return ["accepted":false,"reason":"direct-v3-pair-generation-changed"]
        }
        if let active=licensedScorecardV2,active.memberScope != value.memberScope {
            clearLicensedScorecardV2("Account changed; previous temporary course facts cleared.")
            clearLicensedScoreOnlyIdentity()
            return ["accepted":false,"reason":"direct-v3-member-changed"]
        }
        if let identity = licensedScoreOnlyIdentity, identity.memberScope != value.memberScope { clearLicensedScoreOnlyIdentity() }
        clearLicensedScorecardV2("Authorized course scorecard · temporary on Watch · not live GPS.")
        licensedScorecardV2=value
        retainLicensedRoundIdentity(value)
        directCacheWatchV3Sequence=value.sequence
        directCacheWatchV3PairGeneration=value.pairGeneration
        directCacheWatchV3PairRevision=value.pairRevision
        directCacheWatchV3RoundRevisions[value.roundId]=value.roundRevision
        directCacheWatchV3Seen.insert(value.digest)
        if directCacheWatchV3Seen.count>64,let first=directCacheWatchV3Seen.first{directCacheWatchV3Seen.remove(first)}
        let validUntil=min(value.expiresAt,value.sourceExpiresAt,value.accessValidUntil,value.pairValidUntil,value.roundValidUntil,value.entitlementAccessUntil)
        licensedScorecardV2Expiry=Task{@MainActor [weak self] in
            try? await Task.sleep(nanoseconds:UInt64(max(0,Double(validUntil-Int64(Date().timeIntervalSince1970*1000)))*1_000_000))
            guard !Task.isCancelled,let self,self.licensedScorecardV2?.digest==value.digest else{return}
            self.clearLicensedScorecardV2("Authorized course data expired; temporary course facts cleared.")
        }
        return ["type":"soulgolf.watch.scorecard.v3.ack","authorizationId":value.digest,"sequence":value.sequence,
                "courseId":value.courseId,"teeId":value.teeId,"holesSnapshotSHA256":holesSnapshotSHA256,
                "result":"accepted","receivedAt":now]
    }

    /// Dedicated signed V2 receiver. Licensed fields are held in RAM only.
    private func receiveLicensedScorecardV2(_ message: [String: Any], session: WCSession) -> [String: Any] {
        if message["action"] as? String == "upsertRound18" {
            return receiveLicensedRound18(message, session: session)
        }
        let enabled = Bundle.main.object(forInfoDictionaryKey: "SoulGolfLicensedScorecardWatchV2Enabled") as? String == "true"
        // watchOS has no WCSession.isPaired API: the receiver is already running
        // on the paired Watch. Require the counterpart app and live reachability.
        guard enabled, session === WCSession.default, session.activationState == .activated,
              session.isCompanionAppInstalled,
              SoulWalkWorkout.shared.state == .ready || SoulWalkWorkout.shared.state == .completed,
              let watchScope = SoulGolfWatchInstallation.scope(),
              let pair = SoulGolfWatchInstallation.pendingChallenge(),
              Int64(Date().timeIntervalSince1970 * 1000) >= pair.issuedAt,
              Int64(Date().timeIntervalSince1970 * 1000) - pair.issuedAt <= 120_000,
              let derText = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CADERBase64") as? String,
              let der = Data(base64Encoded: derText), der.base64EncodedString() == derText,
              let pin = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CASHA256") as? String else {
            let reason = enabled
                ? "Watch session, pairing challenge, or trusted signer is unavailable; no course details are displayed."
                : "No course packet was accepted: licensed Watch delivery is unavailable in this build."
            clearLicensedScorecardV2(reason)
            return ["accepted": false, "reason": enabled ? "watch-v2-prerequisite-unavailable" : "licensed-watch-v2-disabled"]
        }
        guard message["type"] as? String == "soulgolf.scorecard-watch.v2", message["schemaVersion"] as? Int == 2,
              let action = message["action"] as? String else {
            clearLicensedScorecardV2("Invalid licensed scorecard message; details cleared.")
            return ["accepted": false, "reason": "licensed-scorecard-message-invalid"]
        }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        if action == "clear" {
            guard Set(message.keys) == Set(["type", "schemaVersion", "action", "sourceClass", "memberScope", "roundId", "sequence", "issuedAt", "pairingBindingSHA256", "watchInstallationScope", "reason"]),
                  message["sourceClass"] as? String == "SIGNED_PERMISSION_CONTEXT",
                  let current = licensedScorecardV2,
                  message["memberScope"] as? String == current.memberScope,
                  message["roundId"] as? String == current.roundId,
                  message["pairingBindingSHA256"] as? String == pair.sha,
                  message["watchInstallationScope"] as? String == watchScope,
                  let sequence = message["sequence"] as? Int64, sequence > licensedScorecardV2Sequence,
                  let issued = message["issuedAt"] as? Int64, issued <= now + 5_000,
                  let reason = message["reason"] as? String, ["account-changed", "course-changed", "authorization-invalid"].contains(reason) else {
                clearLicensedScorecardV2("Licensed authorization invalidated; course details cleared.")
                return ["accepted": false, "reason": "licensed-scorecard-clear-invalid"]
            }
            licensedScorecardV2Sequence = sequence
            if reason == "account-changed" { clearLicensedScoreOnlyIdentity() }
            clearLicensedScorecardV2("Licensed course details cleared: \(reason).")
            return ["accepted": true]
        }
        // The signed 18-hole format has its own action handled above. Keep this
        // legacy `upsert` route strictly one-hole and match the phone's existing
        // wire envelope exactly.
        guard action == "upsert", Set(message.keys) == Set(["type", "schemaVersion", "action", "signedPermission", "context"]),
              let envelope = message["signedPermission"] as? [String: Any],
              let context = message["context"] as? [String: Any],
              let member = context["memberScope"] as? String,
              let phone = context["phoneInstallationScope"] as? String,
              context["watchInstallationScope"] as? String == watchScope,
              context["pairingBindingSHA256"] as? String == pair.sha,
              let round = context["roundId"] as? String,
              let pairGeneration = positiveRevision(context["pairGeneration"]),
              let pairRevision = positiveRevision(context["pairRevision"]),
              let roundRevision = positiveRevision(context["roundRevision"]),
              let course = context["courseId"] as? String,
              let tee = context["teeId"] as? String else {
            clearLicensedScorecardV2("Recipient binding unavailable; licensed details cleared.")
            return ["accepted": false, "reason": "licensed-scorecard-context-invalid"]
        }
        guard Set(context.keys) == Set(["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "courseId", "teeId", "holeId"]),
              let hole = context["holeId"] as? String else {
            clearLicensedScorecardV2("Selected-hole context is incomplete; licensed details cleared.")
            return ["accepted": false, "reason": "licensed-hole-context-invalid"]
        }
        let expected = GolfLicensedScorecardV2.Context(now: now, afterSequence: licensedScorecardV2Sequence,
            pairGeneration: pairGeneration, pairRevision: pairRevision, roundRevision: roundRevision,
            afterPairRevision: licensedScorecardV2PairRevision,
            afterRoundRevision: licensedScorecardV2RoundRevisions[round] ?? 0,
            memberScope: member, phoneInstallationScope: phone, watchInstallationScope: watchScope,
            pairingBindingSHA256: pair.sha, roundId: round, courseId: course, teeId: tee, holeId: hole,
            seenDigests: licensedScorecardV2Seen)
        guard let value = GolfLicensedScorecardV2.decode(envelope, certificateDER: der, pinnedCertificateSHA256: pin, context: expected) else {
            clearLicensedScorecardV2("Signed permission failed identity or expiry checks; licensed details cleared.")
            return ["accepted": false, "reason": "licensed-scorecard-permission-invalid"]
        }
        if let priorGeneration = licensedScorecardV2PairGeneration, priorGeneration != value.pairGeneration {
            clearLicensedScorecardV2("Pair generation changed; signed re-enrollment is required.")
            clearLicensedScoreOnlyIdentity()
            return ["accepted": false, "reason": "pair-generation-stale-or-mismatched"]
        }
        if let active = licensedScorecardV2, active.memberScope != value.memberScope {
            clearLicensedScorecardV2("Member changed; previous licensed details cleared. Send the new member permission again.")
            clearLicensedScoreOnlyIdentity()
            return ["accepted": false, "reason": "member-change-cleared"]
        }
        if let identity = licensedScoreOnlyIdentity, identity.memberScope != value.memberScope { clearLicensedScoreOnlyIdentity() }
        clearLicensedScorecardV2("Licensed scorecard received.")
        licensedScorecardV2 = value
        retainLicensedRoundIdentity(value)
        licensedScorecardV2Sequence = value.sequence
        licensedScorecardV2PairGeneration = value.pairGeneration
        licensedScorecardV2PairRevision = value.pairRevision
        licensedScorecardV2RoundRevisions[value.roundId] = value.roundRevision
        if licensedScorecardV2RoundRevisions.count > 8, let stale = licensedScorecardV2RoundRevisions.keys.first(where: { $0 != value.roundId }) { licensedScorecardV2RoundRevisions.removeValue(forKey: stale) }
        licensedScorecardV2Seen.insert(value.digest)
        if licensedScorecardV2Seen.count > 64, let first = licensedScorecardV2Seen.first { licensedScorecardV2Seen.remove(first) }
        licensedScorecardV2Status = "Authorized scorecard · not live GPS"
        let expiry = min(value.expiresAt, value.sourceExpiresAt, value.accessValidUntil)
        licensedScorecardV2Expiry = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(max(0, Double(expiry - Int64(Date().timeIntervalSince1970 * 1000))) * 1_000_000))
            guard !Task.isCancelled, let self, self.licensedScorecardV2?.digest == value.digest else { return }
            self.clearLicensedScorecardV2("Licensed scorecard expired; course details cleared.")
        }
        return ["accepted": true, "sourceClass": "STRACKA_INTERNAL", "sequence": value.sequence]
    }

    /// Contract-specific V2 round18 receiver. This path deliberately does not
    /// require a short-lived enrollment challenge in Watch Keychain: the signed
    /// issuer permission itself binds the stable enrolled Watch recipient. The
    /// packet and facts remain RAM-only and are never written to the score vault.
    private func receiveLicensedRound18(_ message: [String: Any], session: WCSession) -> [String: Any] {
        let enabled = Bundle.main.object(forInfoDictionaryKey: "SoulGolfLicensedScorecardWatchV2Enabled") as? String == "true"
        guard enabled, session === WCSession.default, session.activationState == .activated,
              session.isCompanionAppInstalled, session.isReachable,
              let watchScope = SoulGolfWatchInstallation.existingScope(),
              let pairing = SoulGolfWatchInstallation.pairingBindingSHA256(watchInstallationScope: watchScope),
              let derText = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CADERBase64") as? String,
              let der = Data(base64Encoded: derText), der.base64EncodedString() == derText,
              let pin = Bundle.main.object(forInfoDictionaryKey: "SoulGolfScorecardWatchV2CASHA256") as? String,
              pin.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else {
            clearLicensedScorecardV2(enabled ? "Paired Watch identity or trusted signer is unavailable; no round details displayed." : "Licensed Watch V2 is disabled in this build.")
            return ["accepted": false, "reason": enabled ? "round18-watch-identity-or-signer-unavailable" : "licensed-watch-v2-disabled"]
        }
        let contextKeys = ["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "courseId", "teeId", "sequence", "holesSnapshotSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256", "entitlementRevision", "providerUpdateRevision", "sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "expiresAt"]
        guard message["type"] as? String == "soulgolf.watch.scorecard.v2", message["schemaVersion"] as? Int == 2,
              Set(message.keys) == Set(["type", "schemaVersion", "action", "signedPermission", "context"]),
              let context = message["context"] as? [String: Any], Set(context.keys) == Set(contextKeys),
              let owner = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
              let member = context["memberScope"] as? String, member == owner,
              let phone = context["phoneInstallationScope"] as? String, !phone.isEmpty, phone.utf8.count <= 150,
              context["watchInstallationScope"] as? String == watchScope,
              context["pairingBindingSHA256"] as? String == pairing,
              let round = context["roundId"] as? String, round.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
              let generation = positiveRevision(context["pairGeneration"]),
              let pairRevision = positiveRevision(context["pairRevision"]),
              let roundRevision = nonnegativeRevision(context["roundRevision"]),
              let course = context["courseId"] as? String, !course.isEmpty,
              let tee = context["teeId"] as? String, !tee.isEmpty,
              let sequence = positiveRevision(context["sequence"]),
              let holesDigest = context["holesSnapshotSHA256"] as? String,
              let sourcePermission = context["sourcePermissionSHA256"] as? String,
              let sourceAcquisition = context["sourceAcquisitionSHA256"] as? String,
              let sourceNormalized = context["sourceNormalizedSHA256"] as? String,
              let attributionEnvelope = context["attributionEnvelopeSHA256"] as? String,
              let attributionEvidence = context["attributionSourceEvidenceSHA256"] as? String,
              let entitlementRevision = nonnegativeRevision(context["entitlementRevision"]),
              let providerRevision = nonnegativeRevision(context["providerUpdateRevision"]),
              let sourceExpiry = nonnegativeRevision(context["sourceExpiresAt"]),
              let accessExpiry = nonnegativeRevision(context["accessValidUntil"]),
              let pairExpiry = nonnegativeRevision(context["pairValidUntil"]),
              let roundExpiry = nonnegativeRevision(context["roundValidUntil"]),
              let entitlementExpiry = nonnegativeRevision(context["entitlementAccessUntil"]),
              let expiry = nonnegativeRevision(context["expiresAt"]),
              let envelope = message["signedPermission"] as? [String: Any] else {
            clearLicensedScorecardV2("Round permission context did not match this paired owner Watch.")
            return ["accepted": false, "reason": "round18-context-invalid"]
        }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard sequence > licensedScorecardV2Sequence,
              generation == (licensedScorecardV2PairGeneration ?? generation),
              pairRevision >= licensedScorecardV2PairRevision,
              roundRevision >= (licensedScorecardV2RoundRevisions[round] ?? 0),
              licensedScorecardV2 == nil || licensedScorecardV2?.memberScope == member else {
            clearLicensedScorecardV2("Round permission is stale or belongs to a different active identity.")
            return ["accepted": false, "reason": "round18-stale-or-identity-mismatch"]
        }
        let expected = GolfLicensedScorecardV2.RoundContext(now: now, afterSequence: licensedScorecardV2Sequence,
            pairGeneration: generation, pairRevision: pairRevision, roundRevision: roundRevision,
            afterPairRevision: licensedScorecardV2PairRevision,
            afterRoundRevision: licensedScorecardV2RoundRevisions[round] ?? 0,
            entitlementRevision: entitlementRevision, providerUpdateRevision: providerRevision,
            sourceExpiresAt: sourceExpiry, accessValidUntil: accessExpiry, pairValidUntil: pairExpiry,
            roundValidUntil: roundExpiry, entitlementAccessUntil: entitlementExpiry, expiresAt: expiry,
            memberScope: member, phoneInstallationScope: phone, watchInstallationScope: watchScope,
            pairingBindingSHA256: pairing, roundId: round, courseId: course, teeId: tee,
            holesSnapshotSHA256: holesDigest, sourcePermissionSHA256: sourcePermission,
            sourceAcquisitionSHA256: sourceAcquisition, sourceNormalizedSHA256: sourceNormalized,
            attributionEnvelopeSHA256: attributionEnvelope, attributionSourceEvidenceSHA256: attributionEvidence,
            seenDigests: licensedScorecardV2Seen)
        guard let value = GolfLicensedScorecardV2.decodeRound18(envelope, transportContext: context,
                certificateDER: der, pinnedCertificateSHA256: pin, context: expected) else {
            clearLicensedScorecardV2("Signed 18-hole packet failed signature, identity, source, revision, replay or expiry validation.")
            return ["accepted": false, "reason": "round18-permission-invalid"]
        }
        if let active = licensedScorecardV2, active.memberScope != value.memberScope {
            clearLicensedScorecardV2("Account changed; previous temporary course details cleared.")
            clearLicensedScoreOnlyIdentity()
            return ["accepted": false, "reason": "round18-member-changed"]
        }
        if let identity = licensedScoreOnlyIdentity, identity.memberScope != value.memberScope { clearLicensedScoreOnlyIdentity() }
        clearLicensedScorecardV2("Authorized 18-hole scorecard received · not live GPS.")
        licensedScorecardV2 = value
        retainLicensedRoundIdentity(value)
        licensedScorecardV2Sequence = value.sequence
        licensedScorecardV2PairGeneration = value.pairGeneration
        licensedScorecardV2PairRevision = value.pairRevision
        licensedScorecardV2RoundRevisions[value.roundId] = value.roundRevision
        licensedScorecardV2Seen.insert(value.digest)
        if licensedScorecardV2Seen.count > 64, let first = licensedScorecardV2Seen.first { licensedScorecardV2Seen.remove(first) }
        let validUntil = min(value.expiresAt, value.sourceExpiresAt, value.accessValidUntil, value.pairValidUntil, value.roundValidUntil, value.entitlementAccessUntil)
        licensedScorecardV2Expiry = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(max(0, Double(validUntil - Int64(Date().timeIntervalSince1970 * 1000))) * 1_000_000))
            guard !Task.isCancelled, let self, self.licensedScorecardV2?.digest == value.digest else { return }
            self.clearLicensedScorecardV2("Signed round authorization expired; temporary course details cleared.")
        }
        return ["accepted": true, "deliveryMode": "round18-scorecard", "sequence": value.sequence, "holes": value.holes.count]
    }

    private func receiveScorecardV2(_ message: [String: Any], session: WCSession) -> [String: Any] {
        guard session === WCSession.default, session.activationState == .activated,
              session.isCompanionAppInstalled,
              let watchScope = SoulGolfWatchInstallation.scope(),
              let pairing = SoulGolfWatchInstallation.pendingChallenge(),
              Int64(Date().timeIntervalSince1970 * 1000) >= pairing.issuedAt,
              Int64(Date().timeIntervalSince1970 * 1000) - pairing.issuedAt <= 120_000,
              let pairingBinding = SoulGolfWatchInstallation.pairingBindingSHA256() else {
            clearScorecardV2("Watch authorization unavailable; saved score progress remains on this Watch.", preserveSyntheticProgress: true)
            return ["accepted": false, "reason": "watch-authorization-unavailable"]
        }
        guard message["type"] as? String == "soulgolf.watch.scorecard.v2",
              message["schemaVersion"] as? Int == 2,
              message["sourceClass"] as? String == "SYNTHETIC_FIXTURE",
              let action = message["action"] as? String else {
            clearScorecardV2("Authorization unavailable; course details were cleared and score progress was kept.", preserveSyntheticProgress: true)
            return ["accepted": false, "reason": "invalid-scorecard-v2"]
        }
        if action == "clear" {
            guard Set(message.keys) == Set(["type", "schemaVersion", "action", "sourceClass", "messageId", "sequence", "issuedAt", "reason", "recipient"]),
                  let seq = message["sequence"] as? Int, seq > scorecardV2Sequence,
                  let recipient = message["recipient"] as? [String: Any],
                  Set(recipient.keys) == Set(["memberId", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256"]),
                  recipient["watchInstallationScope"] as? String == watchScope,
                  recipient["pairingBindingSHA256"] as? String == pairingBinding,
                  recipient["memberId"] as? String == scorecardV2?.memberId,
                  let reason = message["reason"] as? String,
                  ["account-changed", "course-changed", "authorization-invalid"].contains(reason) else {
                clearScorecardV2("Authorization unavailable; course details were cleared and score progress was kept.", preserveSyntheticProgress: true)
                return ["accepted": false, "reason": "scorecard-v2-clear-rejected"]
            }
            scorecardV2Sequence = seq
            clearScorecardV2("Course details cleared: \(reason).")
            return ["accepted": true]
        }
        guard action == "upsert",
              let value = GolfScorecardV2Snapshot.decode(message, now: Int64(Date().timeIntervalSince1970 * 1000), after: scorecardV2Sequence,
                  seen: scorecardV2Seen, expectedWatchScope: watchScope, expectedPairingBindingSHA256: pairingBinding) else {
            clearScorecardV2("Authorization unavailable or expired; course details were cleared and score progress was kept.", preserveSyntheticProgress: true)
            return ["accepted": false, "reason": "scorecard-v2-authorization-unavailable"]
        }
        if let active = scorecardV2, active.memberId != value.memberId {
            clearScorecardV2("Member changed; old course details were cleared.")
            return ["accepted": false, "reason": "member-changed-clear-required"]
        }
        guard let incomingRoundID = GolfSyntheticScoreProgressRecord.roundID(for: value.messageId) else {
            return ["accepted": false, "reason": "synthetic-round-identity-invalid"]
        }
        if let progressRecord = syntheticScoreProgressRecord,
           (progressRecord.memberID != value.memberId || progressRecord.phoneScope != value.phoneInstallationScope ||
            progressRecord.watchScope != value.watchInstallationScope || progressRecord.pairingBinding != value.pairingBindingSHA256) {
            clearScorecardV2("Synthetic round identity changed; prior score progress was cleared.")
            return ["accepted": false, "reason": "synthetic-round-identity-changed"]
        }
        if let progressRecord = syntheticScoreProgressRecord, progressRecord.roundID != incomingRoundID {
            clearScorecardV2("A new synthetic round started; prior round scores were kept separate.")
        }
        // Accumulate only a contiguous synthetic fixture sequence for one course/tee.
        // It remains volatile and is replaced when selection, identity, or order changes.
        scorecardV2Expiry?.cancel(); scorecardV2Expiry = nil
        scorecardV2 = value; scorecardV2Sequence = value.sequence
        scorecardV2Round = GolfScorecardV2Snapshot.appending(value, to: scorecardV2Round)
        scorecardV2Seen.insert(value.messageId)
        if scorecardV2Seen.count > 64, let first = scorecardV2Seen.first { scorecardV2Seen.remove(first) }
        scorecardV2Status = "Synthetic test data only; licensed course authorization is unavailable."
        if scorecardV2Round.count == 18 && !syntheticScorecardProgress.isValid(for: scorecardV2Round,
            now: Int64(Date().timeIntervalSince1970 * 1000), member: value.memberId,
            watch: value.watchInstallationScope, pairing: value.pairingBindingSHA256) {
            syntheticScorecardProgress = GolfSyntheticScorecardProgress()
        }
        let expiry = scorecardV2Round.map { min($0.permissionExpiresAt, $0.sourceExpiresAt) }.min() ?? min(value.permissionExpiresAt, value.sourceExpiresAt)
        scorecardV2Expiry = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(max(0, Double(expiry - Int64(Date().timeIntervalSince1970 * 1000))) * 1_000_000))
            guard !Task.isCancelled, let self, self.scorecardV2?.messageId == value.messageId else { return }
            self.clearScorecardV2("Synthetic permission expired; course details were cleared and scores were kept.", preserveSyntheticProgress: true)
        }
        persistSyntheticScorecard()
        return ["accepted": true, "sourceClass": "SYNTHETIC_FIXTURE", "sequence": value.sequence]
    }

    private func acceptDerivedChunk(_ data:Data,session:WCSession)->[String:Any]{
        guard SoulWalkWorkout.shared.state == .ready || SoulWalkWorkout.shared.state == .completed,
              data.count>0,data.count<=33_000,let newline=data.firstIndex(of:10),newline<160,
              let header=String(data:data[..<newline],encoding:.utf8) else{derivedChunk=nil;return ["accepted":false,"reason":"watch-not-ready"]}
        let fields=header.split(separator:":",omittingEmptySubsequences:false).map(String.init)
        guard fields.count==5,fields[0]=="SGW1",UUID(uuidString:fields[1]) != nil,
              let index=Int(fields[2]),let total=Int(fields[3]),(1...52).contains(total),
              fields[4].range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
              let pending=SoulGolfWatchInstallation.pendingRequest(),
              Int64(Date().timeIntervalSince1970*1000)-pending.issuedAt<=120_000 else{derivedChunk=nil;return ["accepted":false,"reason":"expired-or-invalid-transfer"]}
        let chunk=data[(newline+1)...]
        guard chunk.count<=32_768 else{derivedChunk=nil;return ["accepted":false,"reason":"invalid-transfer-size"]}
        if index==0 { derivedChunk=DerivedChunkState(batch:fields[1],total:total,digest:fields[4]) }
        guard var state=derivedChunk,state.batch==fields[1],state.total==total,state.digest==fields[4],state.next==index,
              state.bytes.count+chunk.count<=1_650_000 else{derivedChunk=nil;return ["accepted":false,"reason":"transfer-sequence-invalid"]}
        state.bytes.append(chunk)
        if index+1<total {state.next+=1;derivedChunk=state;return ["accepted":true,"committed":false,"nextIndex":state.next]}
        derivedChunk=nil
        let digest=SoulGolfDerivedWatchPermission.digest(state.bytes)
        guard digest==state.digest else{return ["accepted":false,"reason":"transfer-digest-invalid"]}
        let accepted=SoulGolfDerivedWatchReceiver.shared.receive(packetData:state.bytes,session:session)
        return ["accepted":accepted,"committed":accepted,"reason":accepted ? "verified-and-persisted" : "course-view-rejected"]
    }

    private func receiveGolf(_ message: [String: Any]) -> Bool {
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
        if ["golf-round-v1","golf-permitted-round-v1"].contains(message["type"] as? String ?? "") {
            guard let value = GolfRoundMessage.decode(message, now: Date(), after: golfRoundRevision) else { return false }
            golfRoundRevision = value.revision; golfRound = value.round; golfReachable = WCSession.default.isReachable
            golfRoundActive = !value.ended; permittedRoundExpiry?.cancel(); permittedRoundExpiry = nil
            if let deadline = value.round?.retainUntil {
                let version = value.revision
                permittedRoundExpiry = Task { @MainActor [weak self] in
                    try? await Task.sleep(nanoseconds: UInt64(max(0, deadline.timeIntervalSinceNow) * 1_000_000_000))
                    guard !Task.isCancelled, let self, self.golfRoundRevision == version else { return }
                    self.golfRound = nil; self.golfHole = nil; self.golfDistance = nil; self.golfUpdatedAt = nil; self.golfExpiresAt = nil
                    // Only an opaque active-round shell remains. Licensed fields never outlive the grant.
                }
            }
            // Only validated public CC0 fictional round metadata. Never observations or STRACKA data.
            UserDefaults.standard.set(value.revision, forKey: "soulgolf.synthetic.round.revision")
            if let round = value.round, round.sourceClass == nil || round.sourceClass == "SYNTHETIC", let data = try? JSONEncoder().encode(round) { UserDefaults.standard.set(data, forKey: "soulgolf.synthetic.round") }
            else { UserDefaults.standard.removeObject(forKey: "soulgolf.synthetic.round") }
            // A different hole/source cannot inherit the prior hole's live observation.
            golfHole = nil; golfDistance = nil; golfUpdatedAt = nil; golfExpiresAt = nil
            return true
        }
        guard let value = GolfWatchPayload.decode(message, now: Date(), after: golfRevision) else { return false }
        golfRevision = value.revision
        if !value.clear { golfSource = value.source }
        golfHole = value.hole; golfDistance = value.distance
        golfUpdatedAt = value.observedAt; golfExpiresAt = value.expiresAt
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
    private override init() {
        super.init()
        restoreSyntheticScorecard()
        restoreLicensedScoreOnlyIdentity()
        if UserDefaults.standard.object(forKey: "soulgolf.synthetic.round.revision") != nil { golfRoundRevision = UserDefaults.standard.integer(forKey: "soulgolf.synthetic.round.revision") }
        if let data = UserDefaults.standard.data(forKey: "soulgolf.synthetic.round") { golfRound = GolfRoundMetadata.restored(data); golfRoundActive = golfRound != nil }
    }

    func activate() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        // This object is the sole Watch WCSession delegate. Install and retain
        // it before requesting activation so ping/proof handlers are live.
        golfReachable = session.isReachable
        session.delegate = self
        refreshConnectivityDiagnostics(session)
        syncLogger.info("session activate requested state=\(self.activationName(session.activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        if session.activationState != .activated { session.activate() }
        observeWorkout()
        if session.activationState == .activated { publishSnapshot() }
    }

    func updateAppForeground(_ active: Bool, source: String = "scene-phase") {
        appForegroundState = active ? "active" : "inactive-or-background"
        lastAppLifecycleSource = source
        lastAppLifecycleAt = Int64(Date().timeIntervalSince1970 * 1000)
        // Wrist-lowering can make a Watch scene inactive without backgrounding
        // the app. Keep the authorized RAM view during that short transition, but
        // clear it when WatchKit or SwiftUI reports actual backgrounding.
        if source == "scene-phase-background" || source == "watchkit-did-enter-background" {
            derivedGolf.clearLicensedCourseFacts(reason:.background)
            clearMemberCourseV2("Course details cleared while SoulGolf was closed. Reopen the round on iPhone to sync again.", keepPublicMap: true)
        }
        refreshConnectivityDiagnostics(WCSession.default)
        syncLogger.info("app lifecycle source=\(source, privacy: .public) foreground=\(self.appForegroundState, privacy: .public) activation=\(self.activationName(WCSession.default.activationState), privacy: .public) reachable=\(WCSession.default.isReachable)")
        guard active, WCSession.isSupported() else { return }
        activate()
        foregroundRetryTask?.cancel()
        foregroundRetryTask = Task { @MainActor [weak self] in
            guard let self else { return }
            for _ in 0..<16 {
                guard !Task.isCancelled, self.appForegroundState == "active" else { return }
                let session = WCSession.default
                if session.delegate !== self { session.delegate = self }
                self.refreshConnectivityDiagnostics(session)
                if session.activationState == .activated && session.isReachable {
                    // Re-announce the existing signed key-possession proof
                    // after foregrounding. This is retry-only and transmits no
                    // licensed course/round data.
                    SoulGolfWatchInstallation.announce(session)
                    self.requestManualGolfCard()
                    self.requestMemberCourseRefreshIfNeeded(session)
                    return
                }
                try? await Task.sleep(nanoseconds: 500_000_000)
            }
        }
    }

    private func refreshConnectivityDiagnostics(_ session: WCSession) {
        wcActivationState = activationName(session.activationState)
        wcCompanionInstalled = session.isCompanionAppInstalled
        wcReachable = session.isReachable
        wcDelegateOwned = session.delegate === self
    }

    func recordNativeError(_ error: Error, context: String) {
        let value = error as NSError
        lastNativeErrorAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastNativeErrorDomain = String(value.domain.prefix(100))
        lastNativeErrorCode = value.code
        lastNativeErrorContext = context
    }

    var ownerConnectivityDiagnostic: String {
        "WCSession \(wcActivationState) · iPhone app \(wcCompanionInstalled ? "installed" : "missing") · iPhone reachable \(wcReachable ? "yes" : "no") · delegate \(wcDelegateOwned ? "owned" : "not-owned") · Watch app \(appForegroundState) · app lifecycle \(lastAppLifecycleSource) / \(lastAppLifecycleAt.map { String($0) } ?? "none") · activation callback \(lastActivationCallbackState) / \(lastActivationCallbackAt.map { String($0) } ?? "none") · error \(lastActivationCallbackErrorCode.map { String($0) } ?? "none") · reachability callback \(lastReachabilityCallbackAt.map { String($0) } ?? "none") / \(lastReachabilityCallbackValue.map { $0 ? "yes" : "no" } ?? "none") · ping received \(lastPingReceivedAt.map { String($0) } ?? "none")"
    }

    private func receiveConnectivityPing(_ message: [String: Any], session: WCSession) -> [String: Any] {
        let expected: Set<String> = ["type", "schemaVersion", "nonce", "sentAt"]
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard session === WCSession.default, session.activationState == .activated,
              Set(message.keys) == expected,
              message["type"] as? String == "soulgolf.watchconnectivity.ping.v1",
              message["schemaVersion"] as? Int == 1,
              let nonce = message["nonce"] as? String,
              nonce.range(of: "^[a-f0-9-]{36}$", options: .regularExpression) != nil,
              let sentAt = message["sentAt"] as? Int64, sentAt <= now + 5_000, now - sentAt <= 30_000 else {
            return ["type": "soulgolf.watchconnectivity.pong.v1", "schemaVersion": 1, "nonce": "invalid", "watch": connectivityStatusPayload()]
        }
        syncLogger.info("non-licensed iPhone connectivity ping received activation=\(self.activationName(session.activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable) foreground=\(self.appForegroundState, privacy: .public)")
        return ["type": "soulgolf.watchconnectivity.pong.v1", "schemaVersion": 1, "nonce": nonce, "watch": connectivityStatusPayload()]
    }

    private func connectivityStatusPayload() -> [String: Any] {
        let session = WCSession.default
        // WCSession reply dictionaries are property lists; NSNull is not a
        // supported property-list value. Omit unavailable diagnostics instead
        // of making an otherwise valid pong undeliverable (WCErrorDomain 7014).
        var payload: [String: Any] = ["activationState": activationName(session.activationState),
                                      "activated": session.activationState == .activated,
                                      "companionAppInstalled": session.isCompanionAppInstalled,
                                      "reachable": session.isReachable,
                                      "appForeground": appForegroundState,
                                      "delegateOwned": session.delegate === self,
                                      "lastActivationCallbackState": lastActivationCallbackState]
        if let value = lastActivationCallbackErrorCode { payload["lastActivationCallbackErrorCode"] = value }
        if let value = lastActivationCallbackAt { payload["lastActivationCallbackAt"] = value }
        if let value = lastReachabilityCallbackAt { payload["lastReachabilityCallbackAt"] = value }
        if let value = lastReachabilityCallbackValue { payload["lastReachabilityCallbackReachable"] = value }
        if let value = lastPingReceivedAt { payload["lastPingReceivedAt"] = value }
        return payload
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
        return soulWalkWatchConnectivitySnapshot(
            sessionID: w.currentWorkoutID.uuidString,
            revision: revision,
            state: state,
            origin: w.workoutOrigin,
            startedAt: w.workoutStartedAt?.ISO8601Format(),
            seconds: w.seconds,
            steps: w.steps,
            miles: w.miles,
            heartRate: w.heartRate,
            activeCalories: w.activeCalories,
            status: w.status,
            updatedAt: Date().ISO8601Format(), activity: w.activity.rawValue, autoplayMusic: w.wantsMusicAutoplay
        )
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
                Task { @MainActor [weak self] in self?.recordNativeError(error, context: "SoulWalk snapshot sendMessage") }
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
    func requestManualGolfCard() {
        let session=WCSession.default
        guard session.activationState == .activated, session.isReachable, session.isCompanionAppInstalled else { return }
        session.sendMessage(["type":"soulgolf-manual-get-v1"],replyHandler:{ reply in
            if let card=reply["card"] as? [String:Any] {
                Task { @MainActor in self.installManualGolfCard(card) }
            }
        },errorHandler:{ _ in })
    }
    private func requestMemberCourseRefreshIfNeeded(_ session: WCSession) {
        guard manualGolfCard == nil,
              session.activationState == .activated, session.isReachable, session.isCompanionAppInstalled else { return }
        session.sendMessage(["type":"soulgolf.member-course-watch-v2-refresh","schemaVersion":1],
                            replyHandler:{ _ in },errorHandler:{ _ in })
    }
    private func manualGolfScoreVault(member: String) throws -> (SoulGolfWatchVault, String) {
        guard let scope = SoulGolfWatchInstallation.scope(), UUID(uuidString: member) != nil else {
            throw SoulGolfWatchVault.Failure.closed
        }
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("SoulGolfManualScores", isDirectory: true)
        let id = SoulGolfWatchVault.subject([scope, member])
        return (try SoulGolfWatchVault(directory: root, service: "com.soulanova.golf.watch.manual-scores.\(id.prefix(32))"), id)
    }

    private func readManualGolfScores(member: String) throws -> [String: SoulGolfManualWatchScorecard] {
        let (vault, id) = try manualGolfScoreVault(member: member)
        guard let data = try vault.get(id) else { return [:] }
        return try JSONDecoder().decode([String: SoulGolfManualWatchScorecard].self, from: data)
    }

    private func golfShotStore(member: String) throws -> SoulGolfShotStore {
        guard let installation = SoulGolfWatchInstallation.scope() else { throw SoulGolfShotFailure.unavailable }
        return try SoulGolfShotStore(member: member, installation: installation)
    }

    func readManualGolfShotLog(roundId: String, token: String) throws -> SoulGolfShotLog {
        guard let round = manualGolfRound, let card = manualGolfCard,
              round.id == roundId, card.token == token, !card.shotClubs.isEmpty else { throw SoulGolfShotFailure.invalid }
        return try golfShotStore(member: round.memberScope).read()
    }

    func saveManualGolfShotLog(_ proposed: SoulGolfShotLog, roundId: String, token: String) throws -> SoulGolfShotLog {
        guard let round = manualGolfRound, let card = manualGolfCard, round.id == roundId,
              card.token == token, !card.shotClubs.isEmpty, proposed.memberScope == round.memberScope else { throw SoulGolfShotFailure.invalid }
        let store = try golfShotStore(member: round.memberScope)
        let previous = try store.read()
        guard proposed.revision == previous.revision, proposed.records.starts(with: previous.records) else { throw SoulGolfShotFailure.conflict }
        let appended = Array(proposed.records.dropFirst(previous.records.count))
        guard appended.count <= 1, appended.allSatisfy({
            $0.device == "watch" && $0.roundId == round.id && $0.hole == card.hole
        }), proposed.pending.filter({ !previous.pending.contains($0) }).allSatisfy({
            $0.roundId == round.id && $0.hole == card.hole
        }) else { throw SoulGolfShotFailure.invalid }
        let saved = try store.commit(proposed, expectedRevision: previous.revision)
        if let record = appended.first { sendGolfShot(record, member: round.memberScope) }
        return saved
    }

    private func sendGolfShot(_ record: SoulGolfShotRecord, member: String) {
        let session = WCSession.default
        guard session.activationState == .activated, session.isCompanionAppInstalled,
              let data = try? JSONEncoder().encode(record), data.count < 4_096 else { return }
        let message: [String: Any] = ["type": "soulgolf-watch-shot-v1", "memberScope": member,
                                      "roundId": record.roundId, "data": data]
        // The immutable local sample is retained even when transfer fails. The
        // iPhone can also pull it after reconnection using the round binding.
        session.transferUserInfo(message)
        if session.isReachable { session.sendMessage(message, replyHandler: { _ in }, errorHandler: { _ in }) }
    }

    private func showManualGolfHole(_ hole: Int) {
        guard let base = manualGolfSourceCard, let round = manualGolfRound,
              round.holes.indices.contains(hole - 1) else { return }
        let row = round.holes[hole - 1]
        let local = manualGolfScores[hole].flatMap { $0.editedAt >= (row.editedAt ?? 0) ? $0 : nil }
        manualGolfCard = SoulGolfManualWatchCard(base: base, row: row, score: local,
                                                courseFactsCurrent: base.displayExpiresAt > Date())
    }

    func selectManualGolfHole(_ hole: Int) {
        showManualGolfHole(hole)
    }

    func saveManualGolfScore(_ score: SoulGolfHoleScore, hole: Int, token: String) throws -> Bool {
        guard let round = manualGolfRound, let card = manualGolfCard, card.hole == hole,
              card.token == token,
              let strokes = score.strokes else { throw SoulGolfHoleScore.GolfScoreFailure.invalid }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let priorTime = max(manualGolfScores[hole]?.editedAt ?? 0, round.holes[hole - 1].editedAt ?? 0)
        let edit = SoulGolfManualWatchScore(hole: hole, strokes: strokes, putts: score.putts ?? 0,
                                           penalties: score.penalties, editedAt: max(now, priorTime + 1))
        guard edit.isValid(holeCount: card.count, now: now) else { throw SoulGolfHoleScore.GolfScoreFailure.invalid }
        var stored = try readManualGolfScores(member: round.memberScope)
        var scorecard = stored[round.id] ?? SoulGolfManualWatchScorecard(roundId: round.id, holeCount: card.count, scores: [])
        scorecard.scores.removeAll { $0.hole == hole }
        scorecard.scores.append(edit)
        guard scorecard.isValid(now: now) else { throw SoulGolfHoleScore.GolfScoreFailure.invalid }
        stored[round.id] = scorecard
        let (vault, id) = try manualGolfScoreVault(member: round.memberScope)
        try vault.put(JSONEncoder().encode(stored), id: id)
        manualGolfScores[hole] = edit
        let scored = Set(round.holes.compactMap { $0.strokes == nil ? nil : $0.hole }).union(manualGolfScores.keys)
        let next = SoulGolfManualWatchScorecard.nextUnscored(after: hole, count: card.count, scored: scored)
        showManualGolfHole(next ?? hole)
        return next == nil
    }

    @discardableResult
    private func installManualGolfCard(_ input: [String: Any]) -> Bool {
        let now = Date()
        retiredManualGolfTokens = retiredManualGolfTokens.filter { $0.value > now }
        guard let card = SoulGolfManualWatchCard(input), retiredManualGolfTokens[card.token] == nil,
              manualGolfSourceCard.map({ card.canReplace($0) }) ?? true else { return false }
        let previous = manualGolfSourceCard
        let nextRound = SoulGolfManualWatchRound(input, count: card.count)
        let sameRound = nextRound?.id == manualGolfRound?.id && nextRound?.memberScope == manualGolfRound?.memberScope
        if !sameRound {
            manualAerialPreload?.cancel()
            manualAerialURLs = []
            SoulGolfWatchAerials.shared.clear()
            manualGolfScores = [:]
            if let nextRound,
               let stored = try? readManualGolfScores(member: nextRound.memberScope),
               let saved = stored[nextRound.id],
               saved.isValid(now: Int64(now.timeIntervalSince1970 * 1000)) {
                manualGolfScores = Dictionary(uniqueKeysWithValues: saved.scores.map { ($0.hole, $0) })
            }
        }
        manualGolfSourceCard = card
        manualGolfRound = nextRound
        if let nextRound {
            let pending = nextRound.holes.contains { (manualGolfScores[$0.hole]?.editedAt ?? 0) > ($0.editedAt ?? 0) }
            let selected = sameRound && (previous?.hole == card.hole || pending) ? manualGolfCard?.hole ?? card.hole : card.hole
            showManualGolfHole(selected)
            prepareManualGolfAerials(nextRound, startingAt: selected)
        } else {
            manualGolfCard = card
        }
        manualGolfExpiry?.cancel()
        let token = card.token
        let expiresAt = card.expiresAt
        let displayExpiresAt = card.displayExpiresAt
        manualGolfExpiry = Task { @MainActor [weak self] in
            do { try await Task.sleep(for:.seconds(max(0,displayExpiresAt.timeIntervalSinceNow))) } catch { return }
            if self?.manualGolfSourceCard?.token == token, self?.manualGolfSourceCard?.expiresAt == expiresAt {
                self?.expireManualGolfCourseFacts(token: token)
            }
        }
        return true
    }

    private func expireManualGolfCourseFacts(token: String) {
        guard let round = manualGolfRound, let base = manualGolfSourceCard,
              let hole = manualGolfCard?.hole else {
            clearManualGolfCard(token: token)
            return
        }
        let facts = round.scoreOnly
        manualAerialPreload?.cancel()
        manualAerialURLs = []
        SoulGolfWatchAerials.shared.clear()
        manualGolfRound = facts
        manualGolfSourceCard = SoulGolfManualWatchCard(base: base, row: facts.holes[hole - 1],
                                                      score: nil, courseFactsCurrent: false)
        showManualGolfHole(hole)
    }

    private func prepareManualGolfAerials(_ round: SoulGolfManualWatchRound, startingAt hole: Int) {
        let ordered = Array(round.holes.dropFirst(hole - 1)) + Array(round.holes.prefix(hole - 1))
        let maps = ordered.compactMap { row in row.holeImage.flatMap { SoulGolfWatchHoleImage.read($0, forHole: row.hole) } }
        let urls = Set(maps.compactMap { $0.photo?.url })
        guard urls != manualAerialURLs else { return }
        manualAerialURLs = urls
        manualAerialPreload?.cancel()
        manualAerialPreload = Task {
            for map in maps {
                guard !Task.isCancelled else { return }
                if let url = map.photo?.url {
                    _ = await SoulGolfWatchAerials.shared.load(url, whileCurrent: map.isCurrent, retry: false)
                }
            }
        }
    }

    private func clearManualGolfCard(token: String) {
        guard UUID(uuidString: token) != nil else { return }
        let now = Date()
        retiredManualGolfTokens = retiredManualGolfTokens.filter { $0.value > now }
        retiredManualGolfTokens[token] = now.addingTimeInterval(30)
        guard manualGolfSourceCard?.token == token else { return }
        manualGolfExpiry?.cancel()
        manualGolfSourceCard = nil
        manualAerialPreload?.cancel()
        manualAerialURLs = []
        SoulGolfWatchAerials.shared.clear()
        manualGolfRound = nil
        manualGolfScores = [:]
        manualGolfCard = nil
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler: @escaping ([String : Any]) -> Void) {
        if message["type"] as? String == "soulgolf-manual-card-v1" {
            guard session === WCSession.default, session.activationState == .activated,
                  session.isCompanionAppInstalled else { replyHandler(["accepted": false]); return }
            Task { @MainActor in
                let accepted = self.installManualGolfCard(message)
                replyHandler(["accepted": accepted, "roundReady": accepted && self.manualGolfOfflineReady])
            }
            return
        }
        if message["type"] as? String == "soulgolf-watch-shots-v1" {
            guard session === WCSession.default, session.activationState == .activated,
                  session.isCompanionAppInstalled,
                  let member = message["memberScope"] as? String, UUID(uuidString: member) != nil,
                  let id = message["requestId"] as? String, UUID(uuidString: id) != nil,
                  let roundId = message["roundId"] as? String, SoulGolfManualWatchScorecard.validRoundId(roundId),
                  let offset = message["offset"] as? Int, (0...SoulGolfShotLog.perRoundCapacity).contains(offset)
            else { replyHandler(["accepted": false]); return }
            Task { @MainActor in
                guard let log = try? self.golfShotStore(member: member).read() else { replyHandler(["accepted": false]); return }
                let rows = log.records.filter { $0.roundId == roundId }
                guard offset <= rows.count,
                      let data = try? JSONEncoder().encode(Array(rows.dropFirst(offset).prefix(40))), data.count <= 48_000
                else { replyHandler(["accepted": false]); return }
                replyHandler(["requestId": id, "total": rows.count, "data": data])
            }
            return
        }
        if message["type"] as? String == "soulgolf-manual-scorecards-v1" {
            guard session === WCSession.default, session.activationState == .activated, session.isCompanionAppInstalled,
                  let member = message["memberScope"] as? String, UUID(uuidString: member) != nil,
                  let id = message["requestId"] as? String, UUID(uuidString: id) != nil,
                  let ids = message["roundIds"] as? [String], (1...12).contains(ids.count),
                  Set(ids).count == ids.count, ids.allSatisfy(SoulGolfManualWatchScorecard.validRoundId) else {
                replyHandler(["accepted": false]); return
            }
            Task { @MainActor in
                guard let scores = try? self.readManualGolfScores(member: member),
                      let data = try? JSONEncoder().encode(ids.compactMap { scores[$0] }), data.count <= 36_000 else {
                    replyHandler(["accepted": false]); return
                }
                replyHandler(["requestId": id, "data": data])
            }
            return
        }
        if message["type"] as? String == "soulgolf.member-course-watch-v2-challenge" {
            guard session === WCSession.default,session.activationState == .activated,session.isCompanionAppInstalled,
                  Set(message.keys)==Set(["type","schemaVersion"]),message["schemaVersion"] as? Int==1 else {
                replyHandler(["accepted":false,"reason":"watch-challenge-invalid"]);return
            }
            Task { @MainActor in replyHandler(["accepted":true,"challenge":self.memberCourseV2Challenge]) }
            return
        }
        if message["type"] as? String == "soulgolf-derived-watch-course-clear-v1" {
            guard session === WCSession.default, session.activationState == .activated,
                  session.isCompanionAppInstalled,
                  Set(message.keys) == Set(["type", "schemaVersion", "reason"]),
                  message["schemaVersion"] as? Int == 1,
                  message["reason"] as? String == "account-logout" else {
                replyHandler(["accepted":false,"reason":"clear-command-invalid"]);return
            }
            Task { @MainActor in
                self.derivedGolf.clearLicensedCourseFacts(reason:.logout)
                self.clearMemberCourseV2("Signed out; temporary course details cleared.")
                if let token = self.manualGolfCard?.token { self.clearManualGolfCard(token: token) }
                replyHandler(["accepted":true])
            }
            return
        }
        if message["type"] as? String == "soulgolf.watchconnectivity.ping.v1" {
            lastPingReceivedAt = Int64(Date().timeIntervalSince1970 * 1000)
            let reply = receiveConnectivityPing(message, session: session)
            lastPingReplySentAt = Int64(Date().timeIntervalSince1970 * 1000)
            lastPingReplyOutcome = (reply["nonce"] as? String) == (message["nonce"] as? String) ? "pong" : "rejected"
            replyHandler(reply)
            return
        }
        if message["type"] as? String == "soulgolf.scorecard-watch.v2" {
            Task { @MainActor in replyHandler(self.receiveLicensedScorecardV2(message, session: session)) }; return
        }
        if message["type"] as? String == "soulgolf.watch.scorecard.v2" {
            Task { @MainActor in replyHandler(self.receiveScorecardV2(message, session: session)) }; return
        }
        if message["type"] as? String == "soulgolf.watch.scorecard.v3" {
            Task { @MainActor in replyHandler(self.receiveDirectCacheWatchV3(message,session:session)) }; return
        }
        if message["type"] as? String == "soulgolf.member-course-watch.v2" {
            Task { @MainActor in replyHandler(self.receiveMemberCourseWatchV2(message,session:session)) }; return
        }
        if message["type"] as? String == "soulgolf-derived-watch-prepare-v1" {
            guard let answer=derivedGolf.prepare(message:message,session:session) else { replyHandler(["accepted":false,"reason":"watch-not-ready"]); return }
            replyHandler(answer);return
        }
        if ["golf-demo-v1", "golf-osm-preview-v1", "golf-round-v1", "golf-permitted-round-v1"].contains(message["type"] as? String ?? "") {
            Task { @MainActor in replyHandler(["accepted": self.receiveGolf(message)]) }; return
        }
        guard message["type"] as? String == "command" else { replyHandler(["accepted": false]); return }
        syncLogger.info("rx command action=\(message["action"] as? String ?? "unknown", privacy: .public) sequence=\(message["sequence"] as? Int ?? 0)")
        Task { @MainActor in self.command(message, reply: replyHandler) }
    }
    func session(_ session: WCSession, didReceive file: WCSessionFile) {
        Task { @MainActor in
            let request=SoulGolfWatchInstallation.pendingRequest()
            let accepted=self.derivedGolf.receive(file:file,session:session)
            if let request,session.isReachable {
                let receipt:[String:Any] = ["type":"soulgolf-derived-watch-ack-v1","accepted":accepted,"roundId":request.roundId,"publicId":request.publicId,"holeNumber":request.hole,"reason":accepted ? "verified-and-persisted" : self.derivedGolf.status]
                session.sendMessage(receipt,replyHandler:{_ in},errorHandler:{_ in})
            }
        }
    }
    func session(_ session: WCSession, didReceiveMessageData messageData: Data, replyHandler: @escaping (Data) -> Void) {
        Task { @MainActor in
            let result=self.acceptDerivedChunk(messageData,session:session)
            replyHandler((try? JSONSerialization.data(withJSONObject:result,options:[.sortedKeys])) ?? Data())
        }
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String : Any] = [:]) {
        if userInfo["type"] as? String == "soulgolf-manual-clear-v1",
           session === WCSession.default, session.activationState == .activated, session.isCompanionAppInstalled,
           let token = userInfo["token"] as? String {
            Task { @MainActor in self.clearManualGolfCard(token: token) }
            return
        }
        if userInfo["type"] as? String == "golf-round-v1", userInfo["action"] as? String == "end" { _ = receiveGolf(userInfo); return }

        guard userInfo["type"] as? String == "command" else { return }
        syncLogger.info("rx queued command action=\(userInfo["action"] as? String ?? "unknown", privacy: .public) sequence=\(userInfo["sequence"] as? Int ?? 0)")
        self.command(userInfo) { _ in }
    }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String : Any]) {
        if let s = applicationContext["snapshot"] as? [String: Any] { revision = max(revision, s["revision"] as? Int ?? 0) }
    }
    func sessionReachabilityDidChange(_ session: WCSession) {
        lastReachabilityCallbackAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastReachabilityCallbackValue = session.isReachable
        refreshConnectivityDiagnostics(session)
        let priorPairing = scorecardV2?.pairingBindingSHA256
        let priorLicensedPairing = licensedScorecardV2?.pairingBindingSHA256
        let priorLicensedScoreIdentityPairing = licensedScoreOnlyIdentity?.pairingBindingSHA256
        let currentPairingBinding = SoulGolfWatchInstallation.pairingBindingSHA256()
        SoulGolfWatchInstallation.announce(session)
        Task { @MainActor in self.golfReachable = session.isReachable; if !session.isReachable { self.golfHole = nil; self.golfDistance = nil; self.golfUpdatedAt = nil; self.golfExpiresAt = nil }; if !session.isCompanionAppInstalled || (priorPairing != nil && GolfScorecardV2PairingBinding.changed(stored: priorPairing, current: currentPairingBinding)) { self.clearScorecardV2("Watch pairing changed; course details were cleared.") }; if !session.isCompanionAppInstalled || GolfScorecardV2PairingBinding.changed(stored: priorLicensedPairing, current: currentPairingBinding) || GolfScorecardV2PairingBinding.changed(stored: priorLicensedScoreIdentityPairing, current: currentPairingBinding) { self.clearLicensedScorecardV2("Watch pairing changed; licensed course details cleared."); self.clearLicensedScoreOnlyIdentity() } }
        syncLogger.info("reachability changed state=\(self.activationName(session.activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        Task { @MainActor in
            if !session.isCompanionAppInstalled { clearPublicHoleMap() }
            if appForegroundState == "active" && session.isReachable {
                requestManualGolfCard()
                requestMemberCourseRefreshIfNeeded(session)
            }
            publishSnapshot()
        }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        lastActivationCallbackAt = Int64(Date().timeIntervalSince1970 * 1000)
        lastActivationCallbackState = activationName(activationState)
        lastActivationCallbackErrorCode = (error as NSError?)?.code
        if let error { recordNativeError(error, context: "WCSession activation callback") }
        refreshConnectivityDiagnostics(session)
        let priorPairing = scorecardV2?.pairingBindingSHA256
        let priorLicensedPairing = licensedScorecardV2?.pairingBindingSHA256
        let priorLicensedScoreIdentityPairing = licensedScoreOnlyIdentity?.pairingBindingSHA256
        let currentPairingBinding = SoulGolfWatchInstallation.pairingBindingSHA256()
        if activationState == .activated { SoulGolfWatchInstallation.announce(session) }
        if let error {
            let value = error as NSError
            syncLogger.error("activation failed state=\(self.activationName(activationState), privacy: .public) domain=\(value.domain, privacy: .public) code=\(value.code)")
        } else {
            syncLogger.info("activation complete state=\(self.activationName(activationState), privacy: .public) companionInstalled=\(session.isCompanionAppInstalled) reachable=\(session.isReachable)")
        }
        Task { @MainActor in
            if let priorPairing, GolfScorecardV2PairingBinding.changed(stored: priorPairing, current: currentPairingBinding) { clearScorecardV2("Watch pairing changed; course details were cleared.") }
            if GolfScorecardV2PairingBinding.changed(stored: priorLicensedPairing, current: currentPairingBinding) || GolfScorecardV2PairingBinding.changed(stored: priorLicensedScoreIdentityPairing, current: currentPairingBinding) { clearLicensedScorecardV2("Watch pairing changed; licensed course details cleared."); clearLicensedScoreOnlyIdentity() }
            if activationState == .activated && self.appForegroundState == "active" && session.isReachable {
                self.requestManualGolfCard()
                self.requestMemberCourseRefreshIfNeeded(session)
            }
            publishSnapshot()
        }
    }
    func session(_ session: WCSession, didReceiveMessage message: [String : Any]) {
        guard session === WCSession.default, session.activationState == .activated, session.isCompanionAppInstalled else { return }
        if message["type"] as? String=="soulgolf-manual-card-v1" {
            Task { @MainActor in self.installManualGolfCard(message) }
        } else if message["type"] as? String=="soulgolf-manual-clear-v1",let token=message["token"] as? String {
            Task { @MainActor in self.clearManualGolfCard(token: token) }
        }
    }
}
