import Foundation
import Security
import CryptoKit

struct SoulWalkMileTracker {
    struct Cue: Equatable {
        let number: Int
        let seconds: Int?
    }

    private var previous: (miles: Double, seconds: Double)?
    private var lastBoundarySeconds: Double?
    private var completed = 0

    init(recovering: Bool = false) {
        previous = recovering ? nil : (0, 0)
        lastBoundarySeconds = recovering ? nil : 0
    }

    mutating func record(miles: Double, seconds: Int) -> [Cue] {
        guard miles.isFinite, miles >= 0, miles <= 1000, seconds >= 0 else { return [] }
        let sample = (miles: miles, seconds: Double(seconds))
        guard let prior = previous else {
            completed = Int(miles)
            previous = sample
            return []
        }
        guard miles >= prior.miles, sample.seconds >= prior.seconds else { return [] }
        previous = sample
        guard miles > prior.miles else { return [] }
        var cues: [Cue] = []
        while Double(completed + 1) <= miles {
            completed += 1
            let fraction = (Double(completed) - prior.miles) / (miles - prior.miles)
            let crossedAt = prior.seconds + fraction * (sample.seconds - prior.seconds)
            let split = lastBoundarySeconds.map { Int((crossedAt - $0).rounded()) }
            cues.append(Cue(number: completed, seconds: split))
            lastBoundarySeconds = crossedAt
        }
        return cues
    }
}
/// Recover active spans from HealthKit events; pause time never becomes steps.
struct WorkoutTimeline {
    enum Kind { case pause, resume }
    struct Event { let date: Date; let kind: Kind }
    static func intervals(start: Date, end: Date, events: [Event]) -> [DateInterval] {
        guard end > start else { return [] }
        var active: Date? = start
        var result: [DateInterval] = []
        for event in events.sorted(by: { $0.date < $1.date }) where event.date >= start && event.date <= end {
            switch event.kind {
            case .pause:
                if let from = active, event.date > from { result.append(DateInterval(start: from, end: event.date)) }
                active = nil
            case .resume:
                if active == nil { active = event.date }
            }
        }
        if let from = active, end > from { result.append(DateInterval(start: from, end: end)) }
        return result
    }
}

/// Guards the real builder finalization path against repeated stop callbacks.
struct WorkoutFinishGate {
    private(set) var started = false
    mutating func begin() -> Bool {
        guard !started else { return false }
        started = true
        return true
    }
}

/// Golf never pre-empts an active, paused, recovering or cleanup walking session.
struct GolfWatchLanding {
    static func showGolf(restored: Bool, requested: Bool, walkingState: String, cleaningUp: Bool) -> Bool {
        restored && requested && !cleaningUp && ["Ready", "Completed"].contains(walkingState)
    }
}

/// A received scorecard binds to the stable paired-Watch identity, not the
/// short-lived nonce hash used by the enrollment challenge. Comparing those
/// values directly would clear a valid scorecard on the next WCSession callback.
enum GolfScorecardV2PairingBinding {
    static func changed(stored: String?, current: String?) -> Bool {
        guard let stored else { return false }
        return current != stored
    }
}

/// Ephemeral read-only Golf payloads. Only fixture data or OSM virtual-start estimates.
struct GolfWatchPayload {
    let revision: Int
    let clear: Bool
    let source: String
    let hole: Int?
    let distance: Double?
    let observedAt: Date?
    let expiresAt: Date?

    static func decode(_ message: [String: Any], now: Date, after revision: Int) -> GolfWatchPayload? {
        guard message["schema"] as? Int == 1, let next = message["revision"] as? Int, next > revision,
              let type = message["type"] as? String, ["golf-demo-v1", "golf-osm-preview-v1"].contains(type) else { return nil }
        if message["clear"] as? Bool == true {
            return GolfWatchPayload(revision: next, clear: true, source: "", hole: nil, distance: nil, observedAt: nil, expiresAt: nil)
        }
        let synthetic = type == "golf-demo-v1" && message["simulated"] as? Bool == true
        let osm = type == "golf-osm-preview-v1" && message["sourceClass"] as? String == "OSM_PREVIEW" && message["measurementOrigin"] as? String == "VIRTUAL_START" && message["simulated"] as? Bool == false
        guard synthetic || osm, let hole = message["hole"] as? Int, (1...18).contains(hole),
              let timestamp = message["sentAt"] as? Double, timestamp.isFinite,
              let expires = message["expiresAt"] as? Double, expires.isFinite else { return nil }
        let distance = message["distanceYards"] as? Double
        guard message["distanceYards"] is NSNull || distance.map({ $0.isFinite && (0...2500).contains($0) }) == true else { return nil }
        let observed = Date(timeIntervalSince1970: timestamp / 1000)
        let deadline = Date(timeIntervalSince1970: min(expires, timestamp + 30000) / 1000)
        guard deadline > now, (0...30).contains(now.timeIntervalSince(observed)) else { return nil }
        return GolfWatchPayload(revision: next, clear: false, source: osm ? "OSM_PREVIEW" : "SYNTHETIC", hole: hole, distance: distance, observedAt: observed, expiresAt: deadline)
    }
}

/// Separate public fictional round selection. RAM-only; never licensed STRACKA records.
struct GolfRoundMetadata: Codable {
    let roundID: String
    let courseName: String
    let hole: Int
    let par: Int?
    let referenceYardage: Double?
    var sourceClass: String? = nil
    var retainUntil: Date? = nil
    var attribution: String? = nil
    var referenceUnit: String? = nil
    static func restored(_ data: Data) -> GolfRoundMetadata? {
        guard data.count <= 1024, let r = try? JSONDecoder().decode(Self.self, from: data),
              (r.sourceClass == nil || r.sourceClass == "SYNTHETIC"), r.roundID.hasPrefix("DEMO-round-"), r.roundID.count <= 100,
              r.courseName.hasPrefix("DEMO"), r.courseName.count <= 80, (1...18).contains(r.hole),
              r.par == nil || (3...6).contains(r.par!),
              r.referenceYardage == nil || r.referenceYardage!.isFinite && (0...1000).contains(r.referenceYardage!) else { return nil }
        return r
    }
}
struct GolfRoundMessage {
    let revision: Int
    let ended: Bool
    let round: GolfRoundMetadata?
    static func decode(_ message: [String: Any], now: Date, after revision: Int) -> GolfRoundMessage? {
        if message["type"] as? String == "golf-permitted-round-v1" {
            guard message["schema"] as? Int == 1, let next = message["revision"] as? Int, next > revision,
                  message["action"] as? String == "upsert", let source = message["sourceClass"] as? String, ["SCHEMA_FIXTURE","STRACKA_INTERNAL"].contains(source),
                  let id = message["roundId"] as? String, id.hasPrefix("DEV-round-"), id.count <= 100,
                  let name = message["courseName"] as? String, !name.isEmpty, name.count <= 80,
                  let hole = message["hole"] as? Int, (1...18).contains(hole), let sent = message["sentAt"] as? Double, sent.isFinite,
                  (0...30).contains(now.timeIntervalSince1970 - sent / 1000),
                  let until = message["retainUntil"] as? Double, until.isFinite, until > now.timeIntervalSince1970 * 1000, until <= sent + 600000,
                  let unit = message["referenceUnit"] as? String, ["source","yd"].contains(unit),
                  let attribution = message["attribution"] as? String, !attribution.isEmpty, attribution.count <= 500 else { return nil }
            let par = message["par"] as? Int, yardage = message["referenceYardage"] as? Double
            guard message["par"] is NSNull || par.map({ (3...6).contains($0) }) == true,
                  message["referenceYardage"] is NSNull || yardage.map({ $0.isFinite && (0...2000).contains($0) }) == true else { return nil }
            return GolfRoundMessage(revision: next, ended: false, round: GolfRoundMetadata(roundID:id,courseName:name,hole:hole,par:par,referenceYardage:yardage,sourceClass:source,retainUntil:Date(timeIntervalSince1970:until/1000),attribution:attribution,referenceUnit:unit))
        }
        guard message["type"] as? String == "golf-round-v1", message["schema"] as? Int == 1,
              message["simulated"] as? Bool == true, let next = message["revision"] as? Int, next > revision else { return nil }
        if message["action"] as? String == "end" { return GolfRoundMessage(revision: next, ended: true, round: nil) }
        guard message["action"] as? String == "upsert", let id = message["roundId"] as? String,
              id.hasPrefix("DEMO-round-"), id.count <= 100,
              let name = message["courseName"] as? String, name.hasPrefix("DEMO"), name.count <= 80,
              let hole = message["hole"] as? Int, (1...18).contains(hole),
              let sent = message["sentAt"] as? Double, sent.isFinite,
              (0...30).contains(now.timeIntervalSince1970 - sent / 1000) else { return nil }
        let par = message["par"] as? Int, yardage = message["referenceYardage"] as? Double
        guard message["par"] is NSNull || par.map({ (3...6).contains($0) }) == true,
              message["referenceYardage"] is NSNull || yardage.map({ $0.isFinite && (0...1000).contains($0) }) == true else { return nil }
        return GolfRoundMessage(revision: next, ended: false, round: GolfRoundMetadata(roundID: id, courseName: name, hole: hole, par: par, referenceYardage: yardage))
    }
}

/// Separate licensed scorecard-only signed V2 verifier. This never persists data and
/// does not reuse the synthetic or derived-geometry decoders.
enum GolfLicensedScorecardV2 {
    struct Snapshot: Equatable {
        let digest, memberScope, phoneInstallationScope, watchInstallationScope, pairingBindingSHA256, roundId: String
        let pairGeneration, pairRevision, roundRevision, sequence: Int64
        let courseId, courseName, teeId, teeName, holeId, distanceUnit: String
        let holeNumber, par: Int
        let scorecardDistance: Double
        let sourceFetchedAt, sourceExpiresAt, accessValidUntil, pairValidUntil, roundValidUntil, entitlementAccessUntil, issuedAt, expiresAt: Int64
        let holes: [RoundHole]
        let providerName, disclosure: String
    }
    struct Context {
        let now, afterSequence, pairGeneration, pairRevision, roundRevision, afterPairRevision, afterRoundRevision: Int64
        let memberScope, phoneInstallationScope, watchInstallationScope, pairingBindingSHA256, roundId: String
        let courseId, teeId, holeId: String
        let seenDigests: Set<String>
    }
    private static let fields = ["course.id", "course.name", "tee.id", "tee.name", "hole.id", "hole.number", "hole.par", "hole.scorecardDistance", "hole.distanceUnit"]
    static let round18Fields = ["course.id", "course.name", "tee.id", "tee.name", "holes[].id", "holes[].number", "holes[].par", "holes[].scorecardDistance", "holes[].distanceUnit", "attribution.providerName", "attribution.disclosure", "assetReferences"]
    private static func exact(_ object: [String: Any], _ keys: [String]) -> Bool { Set(object.keys) == Set(keys) }
    private static func bounded(_ value: Any?, max: Int) -> String? {
        guard let s = value as? String, !s.isEmpty, s.utf8.count <= max,
              s.rangeOfCharacter(from: .controlCharacters) == nil else { return nil }
        return s
    }
    private static func integer(_ value: Any?) -> Int64? {
        guard let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
              n.doubleValue.isFinite, n.doubleValue.rounded(.towardZero) == n.doubleValue,
              n.doubleValue >= 0, n.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return n.int64Value
    }
    private static func sha(_ value: Any?) -> Bool { (value as? String)?.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }
    private static func digest(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }

    struct RoundHole: Equatable {
        let id: String
        let number, par: Int
        let scorecardDistance: Double
        let distanceUnit: String
    }
    struct RoundContext {
        let now, afterSequence, pairGeneration, pairRevision, roundRevision, afterPairRevision, afterRoundRevision: Int64
        let entitlementRevision, providerUpdateRevision: Int64
        let sourceExpiresAt, accessValidUntil, pairValidUntil, roundValidUntil, entitlementAccessUntil, expiresAt: Int64
        let memberScope, phoneInstallationScope, watchInstallationScope, pairingBindingSHA256, roundId: String
        let courseId, teeId, holesSnapshotSHA256, sourcePermissionSHA256, sourceAcquisitionSHA256, sourceNormalizedSHA256: String
        let attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: String
        let seenDigests: Set<String>
    }
    private static func canonicalID(_ raw: Any?) -> String? {
        if let value = raw as? String, bounded(value, max: 150) != nil,
           value.range(of: "^[A-Za-z0-9_:-]{1,150}$", options: .regularExpression) != nil {
            return "S\(value.utf8.count):\(value)"
        }
        guard let value = raw as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
              value.doubleValue.isFinite, value.doubleValue.rounded(.towardZero) == value.doubleValue,
              value.doubleValue >= 0, value.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return "N\(value.stringValue)"
    }
    private static func identifierText(_ raw: Any?) -> String? {
        if let value = raw as? String { return bounded(value, max: 150) }
        guard let value = raw as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
              value.doubleValue.isFinite, value.doubleValue.rounded(.towardZero) == value.doubleValue,
              value.doubleValue >= 0, value.doubleValue <= 9_007_199_254_740_991 else { return nil }
        return value.stringValue
    }
    static func round18SnapshotSHA256(_ holes: [[String: Any]]) -> String? {
        guard holes.count == 18 else { return nil }
        var seen = Set<String>(), rows = ""
        for (index, hole) in holes.enumerated() {
            guard exact(hole, ["id", "number", "par", "scorecardDistance", "distanceUnit"]),
                  let id = canonicalID(hole["id"]), seen.insert(id).inserted,
                  let number = integer(hole["number"]), number == index + 1,
                  let par = integer(hole["par"]), (3...6).contains(par),
                  let distance = hole["scorecardDistance"] as? Double, distance.isFinite, distance > 0, distance <= 1_000,
                  let milli = integer(NSNumber(value: distance * 1_000)), milli > 0,
                  Double(milli) / 1_000 == distance,
                  let unit = bounded(hole["distanceUnit"], max: 2), ["yd", "m"].contains(unit) else { return nil }
            rows += "\(number)\t\(id)\t\(par)\t\(milli)\t\(unit)\n"
        }
        return digest(Data("soulgolf.scorecard-watch.v2.round18.snapshot.v1\n\(rows)".utf8))
    }

    /// Verifies a signed all-holes permission. Assets are rejected until separately
    /// authorized; no image bytes or references are accepted by this scorecard path.
    static func decodeRound18(_ envelope: [String: Any], transportContext: [String: Any], certificateDER: Data, pinnedCertificateSHA256: String, context c: RoundContext) -> Snapshot? {
        let keys = ["schemaVersion", "deliveryMode", "challengeId", "challengePayloadSHA256", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "sequence", "course", "tee", "holes", "holesSnapshotSHA256", "attribution", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256", "assetReferences", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "sourceFetchedAt", "sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "challengeExpiresAt", "entitlementRevision", "providerUpdateRevision", "issuedAt", "expiresAt", "allowedFields", "watchPersistence", "serverPersistence", "providerRequests", "paidRequestsAuthorized"]
        let contextKeys = ["memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "courseId", "teeId", "sequence", "holesSnapshotSHA256", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "attributionEnvelopeSHA256", "attributionSourceEvidenceSHA256", "entitlementRevision", "providerUpdateRevision", "sourceExpiresAt", "accessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil", "expiresAt"]
        guard exact(envelope, ["algorithm", "payloadBase64", "signatureBase64"]),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let encoded = envelope["payloadBase64"] as? String, encoded.utf8.count <= 65_536,
              let payload = Data(base64Encoded: encoded), !payload.isEmpty, payload.count <= 32_768, payload.base64EncodedString() == encoded,
              let signatureText = envelope["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), signature.base64EncodedString() == signatureText,
              !certificateDER.isEmpty, certificateDER.count <= 16_384, digest(certificateDER) == pinnedCertificateSHA256,
              let certificate = SecCertificateCreateWithData(nil, certificateDER as CFData),
              let key = SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let p = try? JSONSerialization.jsonObject(with: payload) as? [String: Any], exact(p, keys),
              exact(transportContext, contextKeys),
              p["schemaVersion"] as? String == "soulgolf.scorecard-watch.v2", p["deliveryMode"] as? String == "round18-scorecard",
              let challengeId = bounded(p["challengeId"], max: 120), challengeId.range(of: "^[A-Za-z0-9_-]{16,120}$", options: .regularExpression) != nil,
              let challengeHash = p["challengePayloadSHA256"] as? String, sha(challengeHash),
              let member = bounded(p["memberScope"], max: 150), member == c.memberScope,
              let phone = bounded(p["phoneInstallationScope"], max: 150), phone == c.phoneInstallationScope,
              let certificateHash = p["phoneCertificateSHA256"] as? String, sha(certificateHash),
              let watch = bounded(p["watchInstallationScope"], max: 150), watch == c.watchInstallationScope,
              let pairing = bounded(p["pairingBindingSHA256"], max: 64), pairing == c.pairingBindingSHA256,
              let round = bounded(p["roundId"], max: 150), round == c.roundId,
              let generation = integer(p["pairGeneration"]), generation > 0, generation == c.pairGeneration,
              let pairRevision = integer(p["pairRevision"]), pairRevision > 0, pairRevision == c.pairRevision, pairRevision >= c.afterPairRevision,
              let roundRevision = integer(p["roundRevision"]), roundRevision == c.roundRevision, roundRevision >= c.afterRoundRevision,
              let sequence = integer(p["sequence"]), sequence > c.afterSequence,
              let course = p["course"] as? [String: Any], exact(course, ["id", "name"]),
              let courseId = identifierText(course["id"]), courseId == c.courseId,
              let courseName = bounded(course["name"], max: 150),
              let tee = p["tee"] as? [String: Any], exact(tee, ["id", "name"]),
              let teeId = identifierText(tee["id"]), teeId == c.teeId,
              let teeName = bounded(tee["name"], max: 150),
              let rawHoles = p["holes"] as? [[String: Any]],
              let actualDigest = round18SnapshotSHA256(rawHoles),
              let expectedDigest = p["holesSnapshotSHA256"] as? String, sha(expectedDigest), expectedDigest == actualDigest,
              let expectedAttribution = p["attribution"] as? [String: Any], exact(expectedAttribution, ["providerName", "disclosure"]),
              let provider = bounded(expectedAttribution["providerName"], max: 120),
              let disclosure = bounded(expectedAttribution["disclosure"], max: 500),
              let attributionEnvelopeHash = p["attributionEnvelopeSHA256"] as? String, sha(attributionEnvelopeHash), attributionEnvelopeHash == p["sourcePermissionSHA256"] as? String,
              let attributionEvidenceHash = p["attributionSourceEvidenceSHA256"] as? String, sha(attributionEvidenceHash),
              let assets = p["assetReferences"] as? [Any], assets.isEmpty,
              p["allowedFields"] as? [String] == round18Fields,
              p["watchPersistence"] as? Bool == false, p["serverPersistence"] as? Bool == false,
              integer(p["providerRequests"]) == 0, integer(p["paidRequestsAuthorized"]) == 0,
              ["sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256"].allSatisfy({ sha(p[$0] as? String ?? "") }),
              let fetched = integer(p["sourceFetchedAt"]), let issued = integer(p["issuedAt"]),
              let sourceExpiry = integer(p["sourceExpiresAt"]),
              let accessExpiry = integer(p["accessValidUntil"]), let pairExpiry = integer(p["pairValidUntil"]),
              let roundExpiry = integer(p["roundValidUntil"]), let entitlementExpiry = integer(p["entitlementAccessUntil"]),
              let challengeExpiry = integer(p["challengeExpiresAt"]), challengeExpiry > issued,
              let entitlementRevision = integer(p["entitlementRevision"]), entitlementRevision > 0, entitlementRevision == c.entitlementRevision,
              let providerRevision = integer(p["providerUpdateRevision"]), providerRevision >= 0,
              issued <= c.now + 5_000,
              let expiry = integer(p["expiresAt"]), fetched <= issued, sourceExpiry == c.sourceExpiresAt, accessExpiry == c.accessValidUntil,
              pairExpiry == c.pairValidUntil, roundExpiry == c.roundValidUntil, entitlementExpiry == c.entitlementAccessUntil,
              expiry == c.expiresAt, expiry == min(sourceExpiry, accessExpiry, pairExpiry, roundExpiry, entitlementExpiry),
              sourceExpiry > c.now, accessExpiry > c.now, pairExpiry > c.now, roundExpiry > c.now, entitlementExpiry > c.now, expiry > c.now,
              providerRevision == c.providerUpdateRevision,
              p["memberScope"] as? String == transportContext["memberScope"] as? String,
              p["phoneInstallationScope"] as? String == transportContext["phoneInstallationScope"] as? String,
              p["watchInstallationScope"] as? String == transportContext["watchInstallationScope"] as? String,
              p["pairingBindingSHA256"] as? String == transportContext["pairingBindingSHA256"] as? String,
              integer(p["pairGeneration"]) == integer(transportContext["pairGeneration"]),
              integer(p["pairRevision"]) == integer(transportContext["pairRevision"]),
              p["roundId"] as? String == transportContext["roundId"] as? String,
              integer(p["roundRevision"]) == integer(transportContext["roundRevision"]),
              integer(p["sequence"]) == integer(transportContext["sequence"]),
              p["attributionEnvelopeSHA256"] as? String == transportContext["attributionEnvelopeSHA256"] as? String,
              p["attributionSourceEvidenceSHA256"] as? String == transportContext["attributionSourceEvidenceSHA256"] as? String,
              (course["id"] as? String ?? "\((course["id"] as? NSNumber)?.stringValue ?? "")") == (transportContext["courseId"] as? String),
              (tee["id"] as? String ?? "\((tee["id"] as? NSNumber)?.stringValue ?? "")") == (transportContext["teeId"] as? String),
              expectedDigest == (transportContext["holesSnapshotSHA256"] as? String),
              ["sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256"].allSatisfy({ p[$0] as? String == transportContext[$0] as? String }),
              integer(p["entitlementRevision"]) == integer(transportContext["entitlementRevision"]),
              integer(p["providerUpdateRevision"]) == integer(transportContext["providerUpdateRevision"]),
              integer(p["sourceExpiresAt"]) == integer(transportContext["sourceExpiresAt"]),
              integer(p["accessValidUntil"]) == integer(transportContext["accessValidUntil"]),
              integer(p["pairValidUntil"]) == integer(transportContext["pairValidUntil"]),
              integer(p["roundValidUntil"]) == integer(transportContext["roundValidUntil"]),
              integer(p["entitlementAccessUntil"]) == integer(transportContext["entitlementAccessUntil"]),
              integer(p["expiresAt"]) == integer(transportContext["expiresAt"]),
              !c.seenDigests.contains(digest(payload)) else { return nil }
        let holes = rawHoles.compactMap { row -> RoundHole? in
            guard let id = canonicalID(row["id"]), let number = integer(row["number"]),
                  let par = integer(row["par"]), let distance = row["scorecardDistance"] as? Double,
                  let unit = row["distanceUnit"] as? String else { return nil }
            // Use canonical ID text in the Watch view model so numeric/string source IDs remain distinct.
            return RoundHole(id: id, number: Int(number), par: Int(par), scorecardDistance: distance, distanceUnit: unit)
        }
        guard holes.count == 18 else { return nil }
        guard let first = holes.first else { return nil }
        return Snapshot(digest: digest(payload), memberScope: member, phoneInstallationScope: phone,
            watchInstallationScope: watch, pairingBindingSHA256: pairing, roundId: round, pairGeneration: generation,
            pairRevision: pairRevision, roundRevision: roundRevision, sequence: sequence, courseId: courseId,
            courseName: courseName, teeId: teeId, teeName: teeName, holeId: first.id,
            distanceUnit: first.distanceUnit, holeNumber: 1, par: first.par, scorecardDistance: first.scorecardDistance,
            sourceFetchedAt: fetched, sourceExpiresAt: sourceExpiry, accessValidUntil: accessExpiry,
            pairValidUntil: pairExpiry, roundValidUntil: roundExpiry, entitlementAccessUntil: entitlementExpiry,
            issuedAt: issued, expiresAt: expiry, holes: holes, providerName: provider, disclosure: disclosure)
    }

    static func decode(_ envelope: [String: Any], certificateDER: Data, pinnedCertificateSHA256: String, context c: Context) -> Snapshot? {
        guard exact(envelope, ["algorithm", "payloadBase64", "signatureBase64"]),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let encoded = envelope["payloadBase64"] as? String, encoded.utf8.count <= 32_768,
              let payload = Data(base64Encoded: encoded), payload.count > 0, payload.count <= 16_384, payload.base64EncodedString() == encoded,
              let signatureText = envelope["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), signature.base64EncodedString() == signatureText,
              !certificateDER.isEmpty, certificateDER.count <= 16_384, digest(certificateDER) == pinnedCertificateSHA256,
              let certificate = SecCertificateCreateWithData(nil, certificateDER as CFData),
              let key = SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil),
              let p = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
              exact(p, ["schemaVersion", "memberScope", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "sequence", "course", "tee", "hole", "sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "sourceFetchedAt", "sourceExpiresAt", "accessValidUntil", "entitlementRevision", "providerUpdateRevision", "issuedAt", "expiresAt", "allowedFields", "watchPersistence", "serverPersistence", "providerRequests", "paidRequestsAuthorized"]),
              p["schemaVersion"] as? String == "soulgolf.scorecard-watch.v2",
              let member = bounded(p["memberScope"], max: 150), member == c.memberScope,
              let phone = bounded(p["phoneInstallationScope"], max: 150), phone == c.phoneInstallationScope,
              let watch = bounded(p["watchInstallationScope"], max: 150), watch == c.watchInstallationScope,
              let pairing = bounded(p["pairingBindingSHA256"], max: 64), pairing == c.pairingBindingSHA256,
              let round = bounded(p["roundId"], max: 150), round == c.roundId,
              let pairGeneration = integer(p["pairGeneration"]), pairGeneration > 0, pairGeneration == c.pairGeneration,
              let pairRevision = integer(p["pairRevision"]), pairRevision > 0, pairRevision == c.pairRevision, pairRevision >= c.afterPairRevision,
              let roundRevision = integer(p["roundRevision"]), roundRevision > 0, roundRevision == c.roundRevision, roundRevision >= c.afterRoundRevision,
              let seq = integer(p["sequence"]), seq > c.afterSequence,
              let course = p["course"] as? [String: Any], exact(course, ["id", "name"]),
              let courseId = bounded(course["id"], max: 150), courseId == c.courseId,
              let courseName = bounded(course["name"], max: 150),
              let tee = p["tee"] as? [String: Any], exact(tee, ["id", "name"]),
              let teeId = bounded(tee["id"], max: 150), teeId == c.teeId,
              let teeName = bounded(tee["name"], max: 150),
              let hole = p["hole"] as? [String: Any], exact(hole, ["id", "number", "par", "scorecardDistance", "distanceUnit"]),
              let holeId = bounded(hole["id"], max: 150), holeId == c.holeId,
              let numberRaw = integer(hole["number"]), (1...18).contains(numberRaw),
              let parRaw = integer(hole["par"]), (3...6).contains(parRaw),
              let distance = hole["scorecardDistance"] as? Double, distance.isFinite, distance > 0, distance <= 1_000,
              let unit = bounded(hole["distanceUnit"], max: 2), ["yd", "m"].contains(unit),
              ["sourcePermissionSHA256", "sourceAcquisitionSHA256", "sourceNormalizedSHA256"].allSatisfy({ sha(p[$0]) }),
              let fetched = integer(p["sourceFetchedAt"]), let sourceExpiry = integer(p["sourceExpiresAt"]),
              let accessExpiry = integer(p["accessValidUntil"]), let entitlementRevision = integer(p["entitlementRevision"]),
              let providerRevision = integer(p["providerUpdateRevision"]), let issued = integer(p["issuedAt"]), let expiry = integer(p["expiresAt"]),
              fetched <= issued, issued <= c.now + 5_000, sourceExpiry > c.now, accessExpiry > c.now,
              expiry > c.now, expiry <= sourceExpiry, expiry <= accessExpiry,
              entitlementRevision >= 0, providerRevision >= 0,
              p["allowedFields"] as? [String] == fields,
              p["watchPersistence"] as? Bool == false, p["serverPersistence"] as? Bool == false,
              integer(p["providerRequests"]) == 0, integer(p["paidRequestsAuthorized"]) == 0,
              integer(p["sequence"]) != nil else { return nil }
        let packetDigest = digest(payload)
        guard !c.seenDigests.contains(packetDigest) else { return nil }
        let decodedHole = RoundHole(id: holeId, number: Int(numberRaw), par: Int(parRaw), scorecardDistance: distance, distanceUnit: unit)
        return Snapshot(digest: packetDigest, memberScope: member, phoneInstallationScope: phone,
            watchInstallationScope: watch, pairingBindingSHA256: pairing, roundId: round,
            pairGeneration: pairGeneration, pairRevision: pairRevision, roundRevision: roundRevision, sequence: seq,
            courseId: courseId, courseName: courseName, teeId: teeId, teeName: teeName, holeId: holeId,
            distanceUnit: unit, holeNumber: Int(numberRaw), par: Int(parRaw), scorecardDistance: distance,
            sourceFetchedAt: fetched, sourceExpiresAt: sourceExpiry, accessValidUntil: accessExpiry,
            pairValidUntil: expiry, roundValidUntil: expiry, entitlementAccessUntil: expiry,
            issuedAt: issued, expiresAt: expiry, holes: [decodedHole], providerName: "", disclosure: "")
    }
}

/// V3 direct-cache packet verification. Unlike the obsolete backend round-row
/// relay, this accepts the phone's already-authorized 18 facts only over the
/// live paired WCSession and returns a volatile view model. No licensed course
/// facts are written to Watch storage.
enum GolfDirectCacheWatchV3 {
    private static let authKeys = Set("schemaVersion memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holeCount holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil providerId sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt dataTransferMode watchPersistence serverCourseDataPersistence providerRequests paidRequestsAuthorized".split(separator:" ").map(String.init))
    private static let proofKeys = Set("schemaVersion canonicalization purpose challengeId challengeNonceSHA256 challengePayloadSHA256 memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holeCount holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId providerId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt watchPersistence serverCourseDataPersistence providerRequests paidRequestsAuthorized".split(separator:" ").map(String.init))
    private static func exact(_ value:[String:Any],_ keys:Set<String>)->Bool { Set(value.keys)==keys }
    private static func sha(_ data:Data)->String { SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined() }
    private static func integer(_ raw:Any?)->Int64? {
        guard let n=raw as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),n.doubleValue.isFinite,
              n.doubleValue.rounded(.towardZero)==n.doubleValue,n.doubleValue>=0,n.doubleValue<=9_007_199_254_740_991 else{return nil}
        return n.int64Value
    }
    private static func signaturePayload(_ envelope:[String:Any],certificate:SecCertificate,maximum:Int)throws->(Data,[String:Any]) {
        guard exact(envelope,Set(["algorithm","payloadBase64","signatureBase64"])),envelope["algorithm"] as? String=="ECDSA-SHA256",
              let text=envelope["payloadBase64"] as? String,text.utf8.count<=maximum*2,let bytes=Data(base64Encoded:text),!bytes.isEmpty,bytes.count<=maximum,bytes.base64EncodedString()==text,
              let sigText=envelope["signatureBase64"] as? String,sigText.utf8.count<=512,let signature=Data(base64Encoded:sigText),!signature.isEmpty,signature.base64EncodedString()==sigText,
              let key=SecCertificateCopyKey(certificate),SecKeyVerifySignature(key,.ecdsaSignatureMessageX962SHA256,bytes as CFData,signature as CFData,nil),
              let payload=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any] else { throw NSError(domain:"SoulGolfDirectV3",code:1) }
        return(bytes,payload)
    }
    private static func sameJSON(_ a:Any?,_ b:Any?)->Bool {
        guard let a,let b,let aa=try? JSONSerialization.data(withJSONObject:[a],options:[.sortedKeys,.withoutEscapingSlashes]),
              let bb=try? JSONSerialization.data(withJSONObject:[b],options:[.sortedKeys,.withoutEscapingSlashes]) else{return false}
        return aa==bb
    }
    private static func canonicalJSON(_ value:Any)throws->Data {
        if let object=value as? [String:Any] {
            let keys=object.keys.sorted{Array($0.utf8).lexicographicallyPrecedes(Array($1.utf8))};var output=Data([0x7b])
            for (index,key) in keys.enumerated(){if index>0{output.append(0x2c)};output.append(try canonicalJSON(key));output.append(0x3a);guard let child=object[key] else{throw NSError(domain:"SoulGolfDirectV3",code:10)};output.append(try canonicalJSON(child))}
            output.append(0x7d);return output
        }
        if let array=value as? [Any]{var output=Data([0x5b]);for(index,child) in array.enumerated(){if index>0{output.append(0x2c)};output.append(try canonicalJSON(child))};output.append(0x5d);return output}
        guard JSONSerialization.isValidJSONObject(value)==false,
              let data=try? JSONSerialization.data(withJSONObject:value,options:[.fragmentsAllowed,.withoutEscapingSlashes]) else{throw NSError(domain:"SoulGolfDirectV3",code:11)}
        return data
    }
    private static func identifier(_ raw:Any?)->String? {
        if let s=raw as? String,!s.isEmpty,s.utf8.count<=150,s.rangeOfCharacter(from:.controlCharacters)==nil{return s}
        if let n=raw as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),n.doubleValue.isFinite,n.doubleValue.rounded(.towardZero)==n.doubleValue,n.doubleValue>=0,n.doubleValue<=9_007_199_254_740_991{return n.stringValue}
        return nil
    }
    private static func canonicalID(_ raw:Any)->String? {
        if let s=raw as? String,identifier(s) != nil{return "S\(s.utf8.count):\(s)"}
        guard let n=raw as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),n.doubleValue.isFinite,n.doubleValue.rounded(.towardZero)==n.doubleValue,n.doubleValue>=0,n.doubleValue<=9_007_199_254_740_991 else{return nil}
        return "N\(n.stringValue)"
    }
    private static func round18Digest(_ holes:[[String:Any]])->String? {
        guard holes.count==18 else{return nil};var seen=Set<String>(),rows=""
        for (i,hole) in holes.enumerated() {
            guard exact(hole,Set(["id","number","par","scorecardDistance","distanceUnit"])),let id=canonicalID(hole["id"] as Any),seen.insert(id).inserted,
                  integer(hole["number"])==Int64(i+1),let par=integer(hole["par"]),(3...6).contains(par),
                  let distance=hole["scorecardDistance"] as? NSNumber,CFGetTypeID(distance) != CFBooleanGetTypeID(),distance.doubleValue.isFinite,distance.doubleValue>0,distance.doubleValue<=1000,
                  let milli=integer(NSNumber(value:distance.doubleValue*1000)),milli>0,Double(milli)/1000==distance.doubleValue,
                  let unit=hole["distanceUnit"] as? String,["yd","m"].contains(unit) else{return nil}
            rows += "\(i+1)\t\(id)\t\(par)\t\(milli)\t\(unit)\n"
        }
        return sha(Data("soulgolf.scorecard-watch.v2.round18.snapshot.v1\n\(rows)".utf8))
    }
    private struct DERValue { let tag:UInt8;let content:Range<Int>;let end:Int }
    private static func derValue(_ data:Data,_ offset:inout Int)->DERValue? {
        guard offset+2<=data.count else{return nil};let tag=data[offset];offset+=1
        let first=data[offset];offset+=1;var length=0
        if first&0x80==0{length=Int(first)}else{
            let count=Int(first&0x7f);guard count>0,count<=4,offset+count<=data.count else{return nil}
            for _ in 0..<count{length=(length<<8)|Int(data[offset]);offset+=1}
        }
        guard length>=0,offset+length<=data.count else{return nil}
        let range=offset..<(offset+length);offset+=length
        return DERValue(tag:tag,content:range,end:offset)
    }
    private static func directChildren(_ data:Data,_ range:Range<Int>)->[DERValue]? {
        var result=[DERValue](),offset=range.lowerBound
        while offset<range.upperBound{guard let value=derValue(data,&offset),value.end<=range.upperBound else{return nil};result.append(value)}
        return offset==range.upperBound ? result:nil
    }
    private static func hasClientAuthEKU(_ der:Data)->Bool {
        var rootOffset=0;guard let root=derValue(der,&rootOffset),root.tag==0x30,rootOffset==der.count,
              let certificate=directChildren(der,root.content),let tbs=certificate.first(where:{$0.tag==0x30}),
              let fields=directChildren(der,tbs.content),let wrapper=fields.first(where:{$0.tag==0xa3}),
              let wrapped=directChildren(der,wrapper.content),let extensions=wrapped.first(where:{$0.tag==0x30}),
              let entries=directChildren(der,extensions.content) else{return false}
        let ekuOID=[UInt8](arrayLiteral:0x55,0x1d,0x25),clientOID=[UInt8](arrayLiteral:0x2b,0x06,0x01,0x05,0x05,0x07,0x03,0x02)
        for entry in entries where entry.tag==0x30 {
            guard let values=directChildren(der,entry.content),let oid=values.first(where:{$0.tag==0x06}),
                  Array(der[oid.content])==ekuOID,let octets=values.first(where:{$0.tag==0x04}),
                  let usages=directChildren(der,octets.content),let sequence=usages.first(where:{$0.tag==0x30}),
                  let purposes=directChildren(der,sequence.content) else{continue}
            return purposes.contains(where:{$0.tag==0x06 && Array(der[$0.content])==clientOID})
        }
        return false
    }
    private static func trustedPhoneCertificate(_ der:Data,ca:SecCertificate,expectedSHA:String,now:Date)throws->SecCertificate {
        guard !der.isEmpty,der.count<=16_384,sha(der)==expectedSHA,let leaf=SecCertificateCreateWithData(nil,der as CFData),
              let key=SecCertificateCopyKey(leaf),let attrs=SecKeyCopyAttributes(key) as? [String:Any],
              attrs[kSecAttrKeyType as String] as? String==kSecAttrKeyTypeECSECPrimeRandom as String,
              (attrs[kSecAttrKeySizeInBits as String] as? NSNumber)?.intValue==256,hasClientAuthEKU(der) else{throw NSError(domain:"SoulGolfDirectV3",code:2)}
        var trust:SecTrust?
        guard SecTrustCreateWithCertificates(leaf,SecPolicyCreateBasicX509(),&trust)==errSecSuccess,let trust else{throw NSError(domain:"SoulGolfDirectV3",code:3)}
        SecTrustSetAnchorCertificates(trust,[ca] as CFArray);SecTrustSetAnchorCertificatesOnly(trust,true);SecTrustSetNetworkFetchAllowed(trust,false)
        SecTrustSetVerifyDate(trust,now as CFDate)
        guard SecTrustEvaluateWithError(trust,nil),let chain=SecTrustCopyCertificateChain(trust) as? [SecCertificate],chain.first.map({sha(SecCertificateCopyData($0) as Data)==expectedSHA})==true else{throw NSError(domain:"SoulGolfDirectV3",code:4)}
        return leaf
    }
    static func decode(_ message:[String:Any],caDER:Data,caSHA256:String,ownerMember:String,watchScope:String,pairingBinding:String,
                       now:Int64,afterSequence:Int64,afterPairRevision:Int64,afterRoundRevision:Int64,seen:Set<String>,allowIdenticalRetry:Bool = false) -> GolfLicensedScorecardV2.Snapshot? {
        guard message["type"] as? String=="soulgolf.watch.scorecard.v3",message["action"] as? String=="upsertAuthorizedRound18",
              Set(message.keys)==Set(["type","action","signedAuthorization","phoneProof","phoneCertificateDERBase64","courseData"]),
              let ca=SecCertificateCreateWithData(nil,caDER as CFData),sha(caDER)==caSHA256,
              let envelope=message["signedAuthorization"] as? [String:Any],let proofEnvelope=message["phoneProof"] as? [String:Any],
              let certText=message["phoneCertificateDERBase64"] as? String,certText.utf8.count<=24_000,let certDER=Data(base64Encoded:certText),certDER.base64EncodedString()==certText,
              let course=message["courseData"] as? [String:Any],exact(course,Set(["courseId","teeId","holes","holesSnapshotSHA256"])),
              let courseId=identifier(course["courseId"]),let teeId=identifier(course["teeId"]),let holes=course["holes"] as? [[String:Any]],
              let digest=course["holesSnapshotSHA256"] as? String,digest.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,round18Digest(holes)==digest,
              let packet=try? JSONSerialization.data(withJSONObject:message,options:[.sortedKeys,.withoutEscapingSlashes]),packet.count<=65_536 else{return nil}
        do {
            let (authBytes,auth)=try signaturePayload(envelope,certificate:ca,maximum:32_768)
            let authorizationID=sha(authBytes)
            let authSequence=integer(auth["sequence"])
            let identicalRetry=allowIdenticalRetry && seen.contains(authorizationID) && authSequence==afterSequence
            guard exact(auth,authKeys),auth["schemaVersion"] as? String=="soulgolf.scorecard-watch.authorization.v3",
                  auth["memberScope"] as? String==ownerMember,auth["watchInstallationScope"] as? String==watchScope,
                  auth["pairingBindingSHA256"] as? String==pairingBinding,auth["courseId"] as? String==courseId,auth["teeId"] as? String==teeId,
                  auth["holesSnapshotSHA256"] as? String==digest,integer(auth["holeCount"])==18,
                  auth["providerId"] as? String=="STRACKA_GI",auth["sourceAccessSchemaVersion"] as? String=="soulgolf.course-cache-access.v2",
                  auth["dataTransferMode"] as? String=="paired-phone-direct-volatile",
                  auth["watchPersistence"] as? Bool==false,auth["serverCourseDataPersistence"] as? Bool==false,
                  integer(auth["providerRequests"])==0,integer(auth["paidRequestsAuthorized"])==0,
                  let sequence=integer(auth["sequence"]),(sequence>afterSequence || identicalRetry),let generation=integer(auth["pairGeneration"]),generation>0,
                  let pairRevision=integer(auth["pairRevision"]),pairRevision>=afterPairRevision,
                  let round=auth["roundId"] as? String,!round.isEmpty,let roundRevision=integer(auth["roundRevision"]),roundRevision>=afterRoundRevision,
                  let phone=auth["phoneInstallationScope"] as? String,!phone.isEmpty,let certHash=auth["phoneCertificateSHA256"] as? String,
                  certHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
                  let sourceExpiry=integer(auth["sourceExpiresAt"]),let accessExpiry=integer(auth["sourceAccessValidUntil"]),
                  let pairExpiry=integer(auth["pairValidUntil"]),let roundExpiry=integer(auth["roundValidUntil"]),let entitlementExpiry=integer(auth["entitlementAccessUntil"]),
                  let issued=integer(auth["issuedAt"]),issued<=now+5_000,let expiry=integer(auth["expiresAt"]),
                  expiry==min(sourceExpiry,accessExpiry,pairExpiry,roundExpiry,entitlementExpiry),expiry>now,
                  integer(auth["sourceFetchedAt"]).map({$0<=issued})==true,sourceExpiry>now,accessExpiry>now,pairExpiry>now,roundExpiry>now,entitlementExpiry>now,
                  integer(auth["entitlementRevision"]).map({$0>0})==true,integer(auth["providerUpdateRevision"]) != nil,
                  (auth["roundId"] as? String)?.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
                  (auth["phoneInstallationScope"] as? String)?.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
                  let accessSHA=auth["sourceAccessSHA256"] as? String,accessSHA.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
                  let signer=auth["sourceAccessSignerKeyId"] as? String,signer.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
                  ["sourcePermissionSHA256","sourceAcquisitionSHA256","sourceNormalizedSHA256"].allSatisfy({(auth[$0] as? String)?.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil}),
                  (!seen.contains(authorizationID) || identicalRetry) else{return nil}
            let leaf=try trustedPhoneCertificate(certDER,ca:ca,expectedSHA:certHash,now:Date(timeIntervalSince1970:Double(now)/1000))
            let (_,proof)=try signaturePayload(proofEnvelope,certificate:leaf,maximum:8_192)
            guard exact(proof,proofKeys),proof["schemaVersion"] as? String=="soulgolf.scorecard-watch.cache-proof.v3",
                  proof["canonicalization"] as? String=="sorted-keys-utf8-v1",proof["purpose"] as? String=="soulgolf.scorecard-watch.authorization.v3",
                  (proof["challengeId"] as? String)?.range(of:"^[A-Za-z0-9_-]{24}$",options:.regularExpression) != nil,
                  (proof["challengeNonceSHA256"] as? String)?.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
                  (proof["challengePayloadSHA256"] as? String)?.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
                  let proofBytes=Data(base64Encoded:proofEnvelope["payloadBase64"] as? String ?? ""),
                  let canonical=try? canonicalJSON(proof),canonical==proofBytes,
                  proof["memberScope"] as? String==ownerMember,proof["phoneInstallationScope"] as? String==phone,
                  proof["phoneCertificateSHA256"] as? String==certHash,proof["watchInstallationScope"] as? String==watchScope,
                  proof["pairingBindingSHA256"] as? String==pairingBinding,proof["roundId"] as? String==round,
                  proof["courseId"] as? String==courseId,proof["teeId"] as? String==teeId,integer(proof["roundRevision"])==roundRevision,
                  integer(proof["sequence"])==sequence,integer(proof["holeCount"])==18,proof["holesSnapshotSHA256"] as? String==digest,
                  proof["watchPersistence"] as? Bool==false,proof["serverCourseDataPersistence"] as? Bool==false,
                  integer(proof["providerRequests"])==0,integer(proof["paidRequestsAuthorized"])==0,
                  integer(proof["expiresAt"])==expiry,integer(proof["issuedAt"]).map({$0<=now && $0<=(integer(auth["issuedAt"]) ?? -1)})==true else{return nil}
            let pairedFacts=["pairGeneration","pairRevision","sourcePermissionSHA256","sourceAcquisitionSHA256","sourceNormalizedSHA256","sourceFetchedAt","sourceExpiresAt","sourceAccessValidUntil","sourceAccessSchemaVersion","sourceAccessSHA256","sourceAccessSignerKeyId","providerId","entitlementRevision","providerUpdateRevision","pairValidUntil","roundValidUntil","entitlementAccessUntil"]
            guard pairedFacts.allSatisfy({sameJSON(proof[$0],auth[$0])}) else{return nil}
            let modelHoles=holes.compactMap{h->GolfLicensedScorecardV2.RoundHole? in
                guard let id=canonicalID(h["id"] as Any),let n=integer(h["number"]),let par=integer(h["par"]),
                      let distance=h["scorecardDistance"] as? NSNumber,let unit=h["distanceUnit"] as? String else{return nil}
                return .init(id:id,number:Int(n),par:Int(par),scorecardDistance:distance.doubleValue,distanceUnit:unit)
            }
            guard modelHoles.count==18,let first=modelHoles.first,let issuedNumber=integer(auth["issuedAt"]),let seq=integer(auth["sequence"]),
                  let pairUntil=integer(auth["pairValidUntil"]),let roundUntil=integer(auth["roundValidUntil"]),let entitlementUntil=integer(auth["entitlementAccessUntil"]),
                  let fetched=integer(auth["sourceFetchedAt"]),let sourceExp=integer(auth["sourceExpiresAt"]),let accessExp=integer(auth["sourceAccessValidUntil"]) else{return nil}
            return GolfLicensedScorecardV2.Snapshot(digest:sha(authBytes),memberScope:ownerMember,phoneInstallationScope:phone,
                watchInstallationScope:watchScope,pairingBindingSHA256:pairingBinding,roundId:round,pairGeneration:generation,pairRevision:pairRevision,
                roundRevision:roundRevision,sequence:seq,courseId:courseId,courseName:"Course \(courseId)",teeId:teeId,teeName:"Tee \(teeId)",
                holeId:first.id,distanceUnit:first.distanceUnit,holeNumber:1,par:first.par,scorecardDistance:first.scorecardDistance,
                sourceFetchedAt:fetched,sourceExpiresAt:sourceExp,accessValidUntil:accessExp,pairValidUntil:pairUntil,
                roundValidUntil:roundUntil,entitlementAccessUntil:entitlementUntil,issuedAt:issuedNumber,expiresAt:expiry,holes:modelHoles,
                providerName:"Golf Intelligence Data",disclosure:"Authorized cached scorecard · not live GPS")
        } catch { return nil }
    }
}

/// Separate volatile V2 scorecard snapshot. It accepts synthetic data only until
/// Session 5 supplies and activates the signed, recipient-bound provider grant.
struct GolfScorecardV2Snapshot: Equatable, Codable {
    let messageId: String
    let sequence: Int
    let memberId: String
    let phoneInstallationScope: String
    let watchInstallationScope: String
    let pairingBindingSHA256: String
    let courseId: String
    let courseName: String
    let teeId: String
    let teeName: String
    let holeId: String
    let holeNumber: Int
    let par: Int
    let scorecardDistance: Double
    let distanceUnit: String
    let observedAt: Int64
    let sourceExpiresAt: Int64
    let permissionExpiresAt: Int64

    /// Recomputes the stable paired-Watch identity binding used by iPhone.
    /// The short-lived pairing challenge hash is deliberately not interchangeable
    /// with this binding: challenge freshness and recipient identity are separate checks.
    static func pairingBindingSHA256(watchInstallationScope: String, receiverNativeIntegrationCommit: String, publicKeyX963: Data) -> String? {
        guard watchInstallationScope.range(of: "^watch-[a-f0-9-]{36}$", options: .regularExpression) != nil,
              receiverNativeIntegrationCommit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
              publicKeyX963.count == 65, publicKeyX963.first == 0x04 else { return nil }
        let pointHash = SHA256.hash(data: publicKeyX963).map { String(format: "%02x", $0) }.joined()
        let material = Data("soulgolf.watch-pair-binding.v1\n\(watchInstallationScope)\n\(receiverNativeIntegrationCommit)\n\(pointHash)".utf8)
        return SHA256.hash(data: material).map { String(format: "%02x", $0) }.joined()
    }

    static func appending(_ value: GolfScorecardV2Snapshot, to current: [GolfScorecardV2Snapshot]) -> [GolfScorecardV2Snapshot] {
        guard let previous = current.last, current.count < 18,
              previous.memberId == value.memberId, previous.phoneInstallationScope == value.phoneInstallationScope,
              previous.watchInstallationScope == value.watchInstallationScope,
              previous.pairingBindingSHA256 == value.pairingBindingSHA256,
              previous.courseId == value.courseId, previous.teeId == value.teeId,
              value.holeNumber == previous.holeNumber + 1 else { return [value] }
        return current + [value]
    }

    static let allowedFields = ["course.name", "tee.name", "hole.number", "hole.par", "hole.scorecardDistance"]
    private static let fixturePars = [4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4]
    private static let fixtureYards = [325,340,155,430,360,335,145,455,350,345,440,160,365,330,375,150,465,355]
    private static func exact(_ value: [String: Any], _ keys: [String]) -> Bool { Set(value.keys) == Set(keys) }
    private static func text(_ value: Any?, max: Int, prefix: String? = nil) -> String? {
        guard let value = value as? String, !value.isEmpty, value.utf8.count <= max,
              value.rangeOfCharacter(from: .controlCharacters) == nil,
              prefix == nil || value.hasPrefix(prefix!) else { return nil }
        return value
    }

    static func decode(_ message: [String: Any], now: Int64, after sequence: Int, seen: Set<String>, expectedWatchScope: String, expectedPairingBindingSHA256: String) -> GolfScorecardV2Snapshot? {
        guard exact(message, ["type", "schemaVersion", "action", "sourceClass", "messageId", "sequence", "issuedAt", "observedAt", "sourceExpiresAt", "recipient", "course", "tee", "hole", "permission"]),
              message["type"] as? String == "soulgolf.watch.scorecard.v2", message["schemaVersion"] as? Int == 2,
              message["action"] as? String == "upsert", message["sourceClass"] as? String == "SYNTHETIC_FIXTURE",
              let id = text(message["messageId"], max: 80, prefix: "fixture-"), !seen.contains(id),
              let seq = message["sequence"] as? Int, seq > sequence,
              let issued = message["issuedAt"] as? Int64, let observed = message["observedAt"] as? Int64,
              let sourceExpiry = message["sourceExpiresAt"] as? Int64,
              issued <= now + 5_000, observed <= now + 5_000, issued < sourceExpiry, observed <= sourceExpiry, sourceExpiry > now,
              let recipient = message["recipient"] as? [String: Any], exact(recipient, ["memberId", "phoneInstallationScope", "watchInstallationScope", "pairingBindingSHA256"]),
              let member = text(recipient["memberId"], max: 36), UUID(uuidString: member) != nil,
              let phone = text(recipient["phoneInstallationScope"], max: 100, prefix: "fixture-phone-"),
              let watch = text(recipient["watchInstallationScope"], max: 100), watch == expectedWatchScope,
              let pairing = text(recipient["pairingBindingSHA256"], max: 64), pairing.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil, pairing == expectedPairingBindingSHA256,
              let course = message["course"] as? [String: Any], exact(course, ["id", "name"]),
              let courseId = text(course["id"], max: 80), courseId == "fixture-course-soulanova-18",
              let courseName = text(course["name"], max: 80), courseName == "Fictional Test Course",
              let tee = message["tee"] as? [String: Any], exact(tee, ["id", "name"]),
              let teeId = text(tee["id"], max: 80), teeId == "fixture-tee-blue",
              let teeName = text(tee["name"], max: 40), teeName == "Blue",
              let hole = message["hole"] as? [String: Any], exact(hole, ["id", "number", "par", "scorecardDistance", "distanceUnit"]),
              let holeId = text(hole["id"], max: 80, prefix: "fixture-"),
              let number = hole["number"] as? Int, (1...18).contains(number), holeId == "fixture-hole-\(number)",
              let par = hole["par"] as? Int, par == fixturePars[number-1],
              let distance = hole["scorecardDistance"] as? Double, distance == Double(fixtureYards[number-1]),
              let unit = text(hole["distanceUnit"], max: 2), ["yd", "m"].contains(unit),
              let permission = message["permission"] as? [String: Any],
              exact(permission, ["mode", "permissionId", "recipientMemberId", "recipientPhoneInstallationScope", "recipientWatchInstallationScope", "recipientPairingBindingSHA256", "courseId", "teeId", "holeId", "allowedFields", "expiresAt"]),
              permission["mode"] as? String == "SYNTHETIC_TEST_ONLY",
              let permissionId = text(permission["permissionId"], max: 100, prefix: "fixture-permission-"),
              permissionId == "fixture-permission-\(id)",
              permission["recipientMemberId"] as? String == member,
              permission["recipientPhoneInstallationScope"] as? String == phone,
              permission["recipientWatchInstallationScope"] as? String == watch,
              permission["recipientPairingBindingSHA256"] as? String == pairing,
              permission["courseId"] as? String == courseId, permission["teeId"] as? String == teeId, permission["holeId"] as? String == holeId,
              permission["allowedFields"] as? [String] == allowedFields,
              let permissionExpiry = permission["expiresAt"] as? Int64, permissionExpiry > now, permissionExpiry <= sourceExpiry else { return nil }
        return GolfScorecardV2Snapshot(messageId: id, sequence: seq, memberId: member, phoneInstallationScope: phone, watchInstallationScope: watch,
            pairingBindingSHA256: pairing, courseId: courseId, courseName: courseName, teeId: teeId, teeName: teeName, holeId: holeId,
            holeNumber: number, par: par, scorecardDistance: distance, distanceUnit: unit, observedAt: observed,
            sourceExpiresAt: sourceExpiry, permissionExpiresAt: permissionExpiry)
    }
}

/// Test-only score state. This model is never used for licensed V3 course facts.
struct GolfSyntheticScorecardProgress: Equatable, Codable {
    var selectedHole: Int
    var strokes: [Int: Int]
    var putts: [Int: Int]
    var penalties: [Int: Int]
    var finished: Bool
    init(selectedHole: Int = 1, strokes: [Int: Int] = [:], putts: [Int: Int] = [:], penalties: [Int: Int] = [:], finished: Bool = false) {
        self.selectedHole=selectedHole;self.strokes=strokes;self.putts=putts;self.penalties=penalties;self.finished=finished
    }
    /// Scorekeeping is member-entered data, independent of a temporary course
    /// permission. This validator intentionally has no course-row or expiry input.
    func isValidScoreOnly() -> Bool {
        guard (1...18).contains(selectedHole),
              [strokes, putts, penalties].allSatisfy({ values in
                  values.allSatisfy { (1...18).contains($0.key) && $0.value >= 0 }
              }),
              strokes.values.allSatisfy({ (1...30).contains($0) }),
              putts.allSatisfy({ (0...10).contains($0.value) && $0.value <= (strokes[$0.key] ?? 30) }),
              penalties.values.allSatisfy({ (0...10).contains($0) }) else { return false }
        return true
    }
    func isValid(for rows: [GolfScorecardV2Snapshot], now: Int64, member: String, watch: String, pairing: String) -> Bool {
        guard !rows.isEmpty, rows.count <= 18, rows.enumerated().allSatisfy({ index,row in
            row.holeNumber == index + 1 && row.memberId == member && row.watchInstallationScope == watch && row.pairingBindingSHA256 == pairing &&
            row.phoneInstallationScope == rows[0].phoneInstallationScope && row.courseId == rows[0].courseId && row.teeId == rows[0].teeId &&
            row.messageId.hasPrefix("fixture-") && row.phoneInstallationScope.hasPrefix("fixture-phone-") &&
            row.courseId == "fixture-course-soulanova-18" && row.courseName == "Fictional Test Course" && row.teeId == "fixture-tee-blue" &&
            row.holeId == "fixture-hole-\(index+1)" && row.permissionExpiresAt > now && row.sourceExpiresAt > now && row.permissionExpiresAt <= row.sourceExpiresAt &&
            row.par == [4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4][index] &&
            row.scorecardDistance == Double([325,340,155,430,360,335,145,455,350,345,440,160,365,330,375,150,465,355][index])
        }), (1...18).contains(selectedHole),
        [strokes,putts,penalties].allSatisfy({ values in values.allSatisfy({ key,value in (1...18).contains(key) && rows.contains(where:{$0.holeNumber==key}) && value >= 0 }) }),
        strokes.values.allSatisfy({ (1...30).contains($0) }), putts.allSatisfy({ (0...10).contains($0.value) && ($0.value <= (strokes[$0.key] ?? 30)) }),
        penalties.values.allSatisfy({ (0...10).contains($0) }) else { return false }
        return true
    }
}

/// Encrypted continuity for member-entered fictional round scores only. It
/// deliberately contains no course name, hole facts, permission, source data,
/// or expiry that could extend the course authorization.
struct GolfSyntheticScoreProgressRecord: Equatable, Codable {
    static func roundID(for messageID: String) -> String? {
        if let range = messageID.range(of: "^fixture-round-([0-9]{10,13})-(?:[1-9]|1[0-8])$", options: .regularExpression) {
            let value = String(messageID[range])
            let holeSuffixLength = value.split(separator: "-").last?.count ?? 0
            return String(value.dropLast(holeSuffixLength + 1))
        }
        if messageID.range(of: "^fixture-[0-9]{10,13}$", options: .regularExpression) != nil { return messageID }
        return nil
    }
    static func isValidRoundID(_ value: String) -> Bool {
        roundID(for: value + "-1") == value || value.range(of: "^fixture-[0-9]{10,13}$", options: .regularExpression) != nil
    }
    let schema: Int
    let roundID: String
    let memberID: String
    let phoneScope: String
    let watchScope: String
    let pairingBinding: String
    var progress: GolfSyntheticScorecardProgress
    var updatedAt: Int64

    func isValid(owner: String, watch: String, pairing: String, now: Int64) -> Bool {
        schema == 1 && Self.isValidRoundID(roundID) && memberID == owner &&
        phoneScope.hasPrefix("fixture-phone-") && phoneScope.utf8.count <= 100 &&
        watchScope == watch && !watchScope.isEmpty && watchScope.utf8.count <= 100 &&
        pairingBinding == pairing && pairing.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil &&
        updatedAt > 0 && updatedAt <= now + 60_000 && progress.isValidScoreOnly()
    }
}

/// Encrypted continuity marker for a golfer-owned V3 round. It contains only
/// member/device/round identity and the selected hole; authorized course facts
/// remain volatile and are never copied into this record.
struct GolfLicensedScoreOnlyIdentity: Equatable, Codable {
    let schema: Int
    let memberScope: String
    let phoneInstallationScope: String
    let watchInstallationScope: String
    let pairingBindingSHA256: String
    let roundId: String
    let pairGeneration: Int64
    var selectedHole: Int
    var updatedAt: Int64

    func isValid(owner: String, watch: String, pairing: String) -> Bool {
        schema == 1 && memberScope == owner && !memberScope.isEmpty && memberScope.utf8.count <= 200 &&
        !phoneInstallationScope.isEmpty && phoneInstallationScope.utf8.count <= 200 &&
        watchInstallationScope == watch && !watchInstallationScope.isEmpty && watchInstallationScope.utf8.count <= 200 &&
        pairingBindingSHA256 == pairing && pairing.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil &&
        !roundId.isEmpty && roundId.utf8.count <= 200 && roundId.rangeOfCharacter(from: .controlCharacters) == nil &&
        pairGeneration > 0 && (1...18).contains(selectedHole) && updatedAt > 0
    }
}

/// Display-only projection; does not refresh timestamps, acquire GPS or change payload contracts.
struct GolfWatchPresentation {
    let hole: Int?
    let distance: Double?
    let round: GolfRoundMetadata?
    let roundActive: Bool
    let source: String
    let reachable: Bool
    let fresh: Bool
    let hasObservation: Bool
    let age: TimeInterval?
    let observedAt: Date?
    let expiresAt: Date?

    init(hole: Int?, distance: Double?, source: String, reachable: Bool, observedAt: Date?, expiresAt: Date?, now: Date, round: GolfRoundMetadata? = nil, roundActive: Bool = false) {
        self.roundActive = roundActive || round != nil
        let round = round.flatMap { r in r.retainUntil.map { now < $0 } == false ? nil : r }
        self.round = round
        self.observedAt = observedAt
        self.expiresAt = expiresAt
        self.reachable = reachable
        self.hasObservation = observedAt != nil
        self.age = observedAt.map { now.timeIntervalSince($0) }
        let validSource = ["OSM_PREVIEW", "SYNTHETIC"].contains(source)
        let current = (round == nil || round?.hole == hole && source == (round?.sourceClass ?? "SYNTHETIC")) && reachable && validSource && self.age.map { (0...30).contains($0) } == true && expiresAt.map { now < $0 } == true && hole.map { (1...18).contains($0) } == true
        self.fresh = current
        self.source = round != nil ? round!.sourceClass ?? "SYNTHETIC" : validSource ? source : ""
        self.hole = current ? hole : round?.hole
        self.distance = current ? distance.flatMap { $0.isFinite && (0...2500).contains($0) ? $0 : nil } : nil
    }
    var sourceLabel: String { source == "OSM_PREVIEW" ? "MAP PREVIEW" : source == "STRACKA_INTERNAL" ? "STRACKA · DEVELOPMENT" : source == "SCHEMA_FIXTURE" ? "SCHEMA TEST · GENERATED" : "SIMULATED" }
    var distanceContext: String { if !fresh, round != nil { return source == "STRACKA_INTERNAL" ? "Published scorecard · not GPS" : "Static test scorecard · not GPS" }; return source == "OSM_PREVIEW" ? "Target · virtual start" : "Simulated target" }
    var statusLabel: String { !reachable ? "iPhone disconnected" : hasObservation && !fresh ? "Refresh on iPhone" : "Connected to iPhone" }
}


/// Local SwiftUI preview data ONLY. No corresponding WatchConnectivity decoder or sender exists.
/// Real-course identity, permissions and transport remain separate gates; runtime passes nil.
struct GolfMiniature {
    struct Point: Equatable { let x: Double; let y: Double }
    struct Feature { let kind: String; let rings: [[Point]] }
    let fixtureID: String
    let hole: Int
    let width: Double
    let height: Double
    let features: [Feature]
    let observedAt: Date
    let expiresAt: Date

    func usable(for display: GolfWatchPresentation) -> Bool {
        guard fixtureID.hasPrefix("DEMO:"), display.fresh, display.reachable,
              display.source == "SYNTHETIC", display.hole == hole, (1...18).contains(hole),
              display.observedAt == observedAt, let parentExpiry = display.expiresAt,
              expiresAt > observedAt, expiresAt <= parentExpiry,
              let age = display.age, (0...30).contains(age), observedAt.addingTimeInterval(age) < expiresAt,
              width.isFinite, height.isFinite, width > 0, height > 0, width <= 1000000, height <= 1000000,
              !features.isEmpty, features.count <= 64 else { return false }
        for feature in features {
            guard ["fairway", "green", "bunker", "water", "tee"].contains(feature.kind), !feature.rings.isEmpty, feature.rings.count <= 16 else { return false }
            for ring in feature.rings {
                guard (4...512).contains(ring.count), ring.first == ring.last,
                      Set(ring.map { "\($0.x),\($0.y)" }).count >= 3,
                      ring.allSatisfy({ $0.x.isFinite && $0.y.isFinite && (0...width).contains($0.x) && (0...height).contains($0.y) }) else { return false }
            }
        }
        return true
    }
}
