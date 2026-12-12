import Foundation

/// Exact owner-reviewed interpretation for the already cached Stony Ford
/// snapshot. It is intentionally not a general provider-unit inference rule.
enum SoulGolfStonyYardReview {
    struct Hole {
        let number: Int64
        let id: String
        let par: Int64
        let parProvider: String
        let distance: Double
        let distanceProvider: String
        let distanceUnit: String
    }

    // This is the existing owner-approved presentation review recorded in the
    // canonical handoff. It is intentionally bound to one cached source
    // snapshot; it does not edit the signed record, its normalized hash, or
    // authorize other courses or later fetches.
    static let originalFetchedAt: Int64 = 1_795_130_336_364
    static let evidenceRef = "OWNER-STONY-TEE-YARDS-20261119-2028"

    static func reviewedUnit(publicId: String, fetchedAt: Int64, storedUnit: String, teeColor: String?,
                             teeDistance: Double?, teeDistanceProvider: String?, teeDistanceUnit: String?,
                             holes: [Hole]) -> String? {
        let approvedTotals: [String: Double] = ["Blue": 6548, "White": 6148, "Red": 5504]
        guard publicId == "2XS4FGGP", fetchedAt == originalFetchedAt, storedUnit == "provider-unconfirmed",
              let teeColor, let expected = approvedTotals[teeColor], teeDistance == expected,
              teeDistanceProvider == "STRACKA", teeDistanceUnit == "provider-unconfirmed", holes.count == 18 else { return nil }
        var ids = Set<String>(), distanceTotal = 0.0, parTotal: Int64 = 0
        for (index, hole) in holes.enumerated() {
            guard hole.number == Int64(index + 1), !hole.id.isEmpty,
                  hole.id.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
                  ids.insert(hole.id).inserted, (3...6).contains(hole.par), hole.parProvider == "STRACKA",
                  hole.distance.isFinite, hole.distance > 0, hole.distance <= 1_000,
                  ["STRACKA", "STRACKA_GI"].contains(hole.distanceProvider),
                  hole.distanceUnit == "provider-unconfirmed" else { return nil }
            distanceTotal += hole.distance
            parTotal += hole.par
        }
        guard distanceTotal == expected, parTotal == 73 else { return nil }
        return "yards"
    }
}
