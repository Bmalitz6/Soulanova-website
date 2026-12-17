import CoreLocation
import Foundation

@main struct GolfWatchGreenYardagesTests {
    static func main() throws {
        let now = Date()
        let expiry = now.addingTimeInterval(60)
        let payload = """
        {"source":"golfbert","hole":3,"track":[[0.45,0.92],[0.54,0.10]],"viewport":[112,172],
         "expiresAt":\(Int64(expiry.timeIntervalSince1970 * 1000)),"greenTargets":{
          "reference":{"latitude":33.738,"longitude":-78.87},
          "front":{"latitude":33.73785,"longitude":-78.87},
          "center":{"latitude":33.738,"longitude":-78.87},
          "back":{"latitude":33.73815,"longitude":-78.87},
          "tee":{"latitude":33.735,"longitude":-78.87}}}
        """
        guard let image = SoulGolfWatchHoleImage.read(payload, forHole: 3),
              let targets = image.currentTargets(at: now), let tee = targets.tee,
              let center = targets.center else { fatalError("The delivered hole must preserve all green points") }
        precondition(SoulGolfWatchHoleImage.read(payload, forHole: 2) == nil)
        precondition(image.currentTargets(at: expiry.addingTimeInterval(1)) == nil)
        precondition(abs(image.aspectRatio - 112.0 / 172.0) < 0.0001)

        let fromTee = targets.distances(from: tee.location)
        let approach = targets.distances(from: CLLocation(latitude: 33.737, longitude: -78.87))
        guard let back = approach.back, let middle = approach.center, let front = approach.front,
              let teeBack = fromTee.back, let teeCenter = fromTee.center, let teeFront = fromTee.front else {
            fatalError("A mapped green must return all three yardages at each location")
        }
        precondition(teeBack > teeCenter && teeCenter > teeFront)
        precondition(back > middle && middle > front)
        precondition(back < teeBack && middle < teeCenter && front < teeFront)
        precondition(targets.distances(from: center.location).center == 0)

        let referenceOnly = SoulGolfWatchGreenTargets(reference: targets.reference)
        let partial = referenceOnly.distances(from: tee.location)
        precondition(partial.center == teeCenter && partial.centerIsReference)
        precondition(partial.back == nil && partial.front == nil)
        let invalid = SoulGolfWatchGreenTargets(reference: targets.reference,
            front: .init(latitude: 33.65, longitude: -78.87))
        precondition(!invalid.valid)

        let legacy = """
        {"source":"fairwaymapper","hole":3,"track":[[0.45,0.92],[0.54,0.10]]}
        """
        precondition(SoulGolfWatchHoleImage.read(legacy, forHole: 3)?.drawingSize.width == 132)
        print("Watch green yardages verified: \(teeBack)/\(teeCenter)/\(teeFront) yd at the tee, \(back)/\(middle)/\(front) yd on approach; partial, expired, wrong-hole and older payloads checked")
    }
}
