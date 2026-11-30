import Foundation

func check(_ value: Bool, _ name: String) throws {
    guard value else { throw NSError(domain: "NativeV3SnapshotGateTest", code: 1, userInfo: [NSLocalizedDescriptionKey: name]) }
}

let now: Int64 = 1_795_918_000_000
let watchScope = "watch-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
let binding = String(repeating: "a", count: 64)
let ready = { (reachable: Bool, proofAt: Int64?, scope: String?, pairBinding: String?, at: Int64) in
    SoulGolfV3PairingReadiness.failure(sessionSupported: true, activated: true, paired: true, appInstalled: true,
        reachable: reachable, verifiedAt: proofAt, watchScope: scope, pairingBinding: pairBinding, now: at)
}
try check(ready(true, now - 1_000, watchScope, binding, now) == nil, "valid current pair accepted")
try check(ready(false, now - 1_000, watchScope, binding, now) == .watchUnreachable, "unreachable is distinct and fail closed")
try check(ready(true, nil, watchScope, binding, now) == .proofNotReceived, "missing proof is distinct and fail closed")
try check(ready(true, now - 120_001, watchScope, binding, now) == .proofStale, "stale proof is distinct and fail closed")
try check(ready(true, now - 1_000, watchScope, "bad", now) == .invalidPairingBinding, "malformed binding remains rejected")
try check(SoulGolfV3PairingReadiness.failure(sessionSupported: true, activated: true, paired: false, appInstalled: true,
    reachable: true, verifiedAt: now - 1_000, watchScope: watchScope, pairingBinding: binding, now: now) == .watchNotPaired,
    "unpaired delivery target remains rejected")
try check(SoulGolfV3PairingReadiness.failure(sessionSupported: true, activated: true, paired: true, appInstalled: false,
    reachable: true, verifiedAt: now - 1_000, watchScope: watchScope, pairingBinding: binding, now: now) == .watchAppNotInstalled,
    "missing Watch receiver remains rejected")
try check(SoulGolfV3PairingReadiness.failure(sessionSupported: false, activated: true, paired: true, appInstalled: true,
    reachable: true, verifiedAt: now - 1_000, watchScope: watchScope, pairingBinding: binding, now: now) == .sessionUnsupported,
    "unsupported WatchConnectivity remains rejected")

let pars = [5,4,3,4,4,4,3,5,4,4,5,3,4,4,4,3,5,5]
let rows: [[String: Any]] = pars.enumerated().map { index, par in
    let distance = index == 0 ? 368.0 : 340.0
    return ["canonicalHoleNumber": index + 1, "holeId": 900 + index,
        "facts": ["par": ["providedBy": "STRACKA", "value": par],
                  "publishedDistance": ["providedBy": "STRACKA", "value": distance, "unit": "provider-unconfirmed"]]]
}
let card: [String: Any] = ["teeColorType": "White", "publishedDistance": ["providedBy": "STRACKA", "value": 6148, "unit": "provider-unconfirmed"]]
let reviewHoles = pars.enumerated().map { index, par in SoulGolfStonyYardReview.Hole(number: Int64(index + 1), id: "hole-\(index+1)",
    par: Int64(par), parProvider: "STRACKA", distance: index == 0 ? 368 : 340, distanceProvider: "STRACKA", distanceUnit: "provider-unconfirmed") }
func reviewed(_ fetched: Int64 = SoulGolfStonyYardReview.originalFetchedAt, color: String = "White", total: Double = 6148,
              holes: [SoulGolfStonyYardReview.Hole] = reviewHoles) -> String? {
    SoulGolfStonyYardReview.reviewedUnit(publicId: "2XS4FGGP", fetchedAt: fetched, storedUnit: "provider-unconfirmed",
        teeColor: color, teeDistance: total, teeDistanceProvider: "STRACKA", teeDistanceUnit: "provider-unconfirmed", holes: holes)
}
try check(reviewed() == "yards", "exact reviewed Stony snapshot resolves to yards")
try check(reviewed(SoulGolfStonyYardReview.originalFetchedAt + 1) == nil, "different cache snapshot cannot inherit unit review")
try check(reviewed(total: 6147) == nil, "mismatched tee total rejected")
try check(reviewed(holes: Array(reviewHoles.dropLast())) == nil, "incomplete holes rejected")
try check(reviewed(color: "Unknown") == nil, "unknown tee cannot inherit unit review")
print("PASS: 13 native pairing and source-unit snapshot gate cases")
