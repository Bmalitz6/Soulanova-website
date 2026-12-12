import Foundation
// Prepared decoder only. No WCSession routing, no GPS/workout engine and no persistent storage.
// Host must provide separately approved current scope; current production bridge does not call it.
struct VerifiedGolfGeometry {
    struct Feature { let kind: String; let rings: [[[Double]]] }
    let hole: Int
    let par: Int?
    let attribution: String
    let features: [Feature]
    let observedAt: Date
    let expiresAt: Date
    static func decode(_ input: [String: Any], approvedScope: String?, courseId: String?, teeId: String?, reachable: Bool, activeWalk: Bool, now: Date) -> VerifiedGolfGeometry? {
        guard let scope = approvedScope, scope.hasPrefix("DEV-"), !activeWalk, reachable,
              input["schema"] as? Int == 2, input["type"] as? String == "golf-verified-geometry-v2", input["sourceClass"] as? String == "STRACKA_INTERNAL",
              input["scopeId"] as? String == scope, let course = courseId, !course.isEmpty, input["courseId"] as? String == course,
              let tee = teeId, !tee.isEmpty, input["teeId"] as? String == tee,
              let hole = input["hole"] as? Int, (1...18).contains(hole), input["distanceYards"] is NSNull,
              let attribution = input["attribution"] as? String, !attribution.isEmpty, attribution.utf8.count <= 500,
              let observed = input["observedAt"] as? Double, observed.isFinite, let expires = input["expiresAt"] as? Double, expires.isFinite,
              observed <= now.timeIntervalSince1970 * 1000, now.timeIntervalSince1970 * 1000 - observed < 30000, expires > now.timeIntervalSince1970 * 1000, expires <= observed + 30000,
              let raw = input["geometry"] as? [[String: Any]], raw.count <= 16 else { return nil }
        let par = input["par"] as? Int
        guard input["par"] is NSNull || par.map({ (3...6).contains($0) }) == true else { return nil }
        var count = 0, features: [Feature] = []
        for item in raw {
            guard let kind = item["kind"] as? String, ["tee","green","fairway","bunker","water","hole"].contains(kind), let rings = item["rings"] as? [[[Double]]], !rings.isEmpty, rings.count <= 8 else { return nil }
            for ring in rings {
                count += ring.count
                guard (4...128).contains(ring.count), count <= 256, ring.first == ring.last, ring.allSatisfy({ $0.count == 2 && $0[0].isFinite && $0[1].isFinite && abs($0[0]) <= 180 && abs($0[1]) <= 85 }) else { return nil }
            }
            features.append(Feature(kind:kind,rings:rings))
        }
        return VerifiedGolfGeometry(hole:hole,par:par,attribution:attribution,features:features,observedAt:Date(timeIntervalSince1970:observed/1000),expiresAt:Date(timeIntervalSince1970:expires/1000))
    }
}
