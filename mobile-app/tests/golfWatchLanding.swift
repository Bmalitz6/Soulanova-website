import Foundation
@main struct GolfWatchLandingTest {
    static func main() {
        for state in ["Ready", "Completed"] {
            precondition(GolfWatchLanding.showGolf(restored: true, requested: true, walkingState: state, cleaningUp: false))
        }
        for state in ["Starting…", "Recovering…", "Active", "Pausing…", "Paused", "Resuming…", "Finishing…", "Unknown"] {
            precondition(!GolfWatchLanding.showGolf(restored: true, requested: true, walkingState: state, cleaningUp: false))
        }
        precondition(!GolfWatchLanding.showGolf(restored: false, requested: true, walkingState: "Ready", cleaningUp: false))
        precondition(!GolfWatchLanding.showGolf(restored: true, requested: false, walkingState: "Ready", cleaningUp: false))
        precondition(!GolfWatchLanding.showGolf(restored: true, requested: true, walkingState: "Completed", cleaningUp: true))
        let now = Date(timeIntervalSince1970: 100)
        let base: [String: Any] = ["schema": 1, "type": "golf-demo-v1", "revision": 2, "simulated": true, "hole": 18, "distanceYards": 100.0, "sentAt": 99000.0, "expiresAt": 200000.0]
        let good = GolfWatchPayload.decode(base, now: now, after: 1)!
        precondition(good.hole == 18 && good.source == "SYNTHETIC")
        precondition(good.expiresAt == Date(timeIntervalSince1970: 129))
        var osm = base
        osm["type"] = "golf-osm-preview-v1"; osm["sourceClass"] = "OSM_PREVIEW"; osm["measurementOrigin"] = "VIRTUAL_START"; osm["simulated"] = false
        precondition(GolfWatchPayload.decode(osm, now: now, after: 1)?.source == "OSM_PREVIEW")
        for patch: [String: Any] in [["sentAt": 101000.0], ["expiresAt": 99000.0], ["hole": 19], ["distanceYards": Double.nan], ["revision": 1], ["type": "STRACKA"], ["simulated": false]] {
            precondition(GolfWatchPayload.decode(base.merging(patch) { _, new in new }, now: now, after: 1) == nil)
        }
        precondition(GolfWatchPayload.decode(base.merging(["distanceYards": NSNull()]) { _, new in new }, now: now, after: 1)?.distance == nil)
        precondition(GolfWatchPayload.decode(base.merging(["distanceYards": 0.0]) { _, new in new }, now: now, after: 1)?.distance == 0)
        precondition(GolfWatchPayload.decode(base.merging(["clear": true, "sentAt": 0.0]) { _, new in new }, now: now, after: 1)?.clear == true)
        print("Watch landing priority13 + payload validation13 host Swift assertions PASS")
    }
}
