import SwiftUI
import WatchConnectivity
import CryptoKit
import CoreLocation
import Combine

/// Decoded V2 provider-authorized hole. This value exists only in Watch RAM.
struct SoulGolfMemberCourseWatchHole: Codable {
    let schemaVersion, publicId, roundId, sourceNormalizedSHA256, courseName: String
    let courseId, teeId: String
    let teeName: String?
    let holeNumber, holeId: Int
    let sequence, originalFetchedAt, cacheExpiresAt: Int64
    let par, handicap: Int?
    let publishedDistance: Double?
    let publishedUnit: String
    let references: [String: SoulGolfDerivedHoleView.Point]
    let chains: [SoulGolfDerivedHoleView.Chain]
    let fairwayMapperThumbnail: SoulGolfFairwayMapperThumbnail?
}

/// Public, attributed ODbL geometry from the same FairwayMapper response used
/// for the course-list card. This remains a separate layer from licensed facts.
struct SoulGolfFairwayMapperThumbnail: Codable, Equatable {
    struct Point: Codable, Equatable { let latitude: Double; let longitude: Double }
    struct Shape: Codable, Equatable { let kind: String; let closed: Bool; let points: [Point] }
    let courseId, sourceSHA256, sourceURL, attribution, scope: String
    let fetchedAt, expiresAt: Int64
    let shapes: [Shape]
}

/// Ephemeral preview of the currently selected Golfbert hole.
struct SoulGolfRiverbendWatchPreview: Decodable, Sendable {
    struct Point: Decodable, Sendable {
        let latitude, longitude: Double
        var valid: Bool {
            latitude.isFinite && longitude.isFinite &&
            (-85...85).contains(latitude) && (-180...180).contains(longitude)
        }
    }
    struct Shape: Decodable, Sendable {
        let sand: Bool
        let points: [Point]
    }
    let courseName: String?
    let teeName: String?
    let approximate: Bool?
    let yards: Int
    let par: Int?
    let front, reference, back, bunker: Int?
    let tee, green: Point
    let shapes: [Shape]

    init?(_ json: String) {
        guard json.utf8.count <= 32_768,
              let preview = try? JSONDecoder().decode(Self.self, from: Data(json.utf8)),
              (50...800).contains(preview.yards), preview.par.map({ (3...6).contains($0) }) ?? true,
              preview.courseName.map({ !$0.isEmpty && $0.count <= 60 }) ?? true,
              preview.teeName.map({ !$0.isEmpty && $0.count <= 24 }) ?? true,
              preview.tee.valid, preview.green.valid, preview.isNearTee(preview.green),
              preview.shapes.count <= 16,
              [preview.front, preview.reference, preview.back, preview.bunker].compactMap({ $0 }).allSatisfy({ (0...800).contains($0) }),
              preview.shapes.allSatisfy({ (3...24).contains($0.points.count) && $0.points.allSatisfy(preview.isNearTee) })
        else { return nil }
        self = preview
    }

    private func isNearTee(_ point: Point) -> Bool {
        point.valid && abs(point.latitude - tee.latitude) < 0.03 &&
        abs(point.longitude - tee.longitude) < 0.03
    }
}

private struct SoulGolfRiverbendWatchMap: View {
    let preview: SoulGolfRiverbendWatchPreview
    var body: some View {
        Canvas { context, size in
            let cosLat = cos(preview.tee.latitude * .pi / 180)
            let east = (preview.green.longitude - preview.tee.longitude) * cosLat
            let north = preview.green.latitude - preview.tee.latitude
            let heading = atan2(east, north)
            func rotate(_ point: SoulGolfRiverbendWatchPreview.Point) -> CGPoint {
                let x = (point.longitude - preview.tee.longitude) * cosLat
                let y = point.latitude - preview.tee.latitude
                return CGPoint(x: x * cos(heading) - y * sin(heading), y: -x * sin(heading) - y * cos(heading))
            }
            let points = ([preview.tee, preview.green] + preview.shapes.flatMap(\.points)).map(rotate)
            guard let left = points.map(\.x).min(), let right = points.map(\.x).max(),
                  let top = points.map(\.y).min(), let bottom = points.map(\.y).max() else { return }
            let scale = min((size.width - 12) / max(right - left, 0.000001),
                            (size.height - 12) / max(bottom - top, 0.000001))
            guard scale > 0 else { return }
            // A schematic can exaggerate the lateral detail without changing its measured yardages.
            let across = min(scale * 2.8, (size.width - 12) / max(right - left, 0.000001))
            func plot(_ point: SoulGolfRiverbendWatchPreview.Point) -> CGPoint {
                let p = rotate(point)
                return CGPoint(x: size.width / 2 + (p.x - (left + right) / 2) * across,
                               y: size.height / 2 + (p.y - (top + bottom) / 2) * scale)
            }
            for shape in preview.shapes {
                let polygon = Path { path in
                    path.addLines(shape.points.map(plot))
                    path.closeSubpath()
                }
                let color = shape.sand ? SoulGolfWatchPalette.gold : SoulGolfWatchPalette.sage
                context.fill(polygon, with: .color(color.opacity(shape.sand ? 0.88 : 0.52)))
                context.stroke(polygon, with: .color(color), lineWidth: 1)
            }
            let tee = plot(preview.tee), green = plot(preview.green)
            let guide = Path { path in
                path.move(to: tee)
                path.addLine(to: green)
            }
            context.stroke(guide, with: .color(SoulGolfWatchPalette.ivory.opacity(0.68)),
                           style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
            for (point, color) in [(tee, SoulGolfWatchPalette.ivory), (green, SoulGolfWatchPalette.gold)] {
                context.fill(Path(ellipseIn: CGRect(x: point.x - 3, y: point.y - 3, width: 6, height: 6)),
                             with: .color(color))
            }
        }
        .frame(height: 122)
        .background(SoulGolfWatchPalette.green, in: RoundedRectangle(cornerRadius: 12))
        .accessibilityLabel(preview.approximate == true ? "Golfbert hole reference outline" : "Golfbert outline from tee to green")
    }
}

/// Ephemeral phone-owned manual card.
struct SoulGolfManualWatchCard: Sendable {
    struct DisplayYardage: Sendable {
        let green: Int
        let from: String
        let target: Int?

        init?(_ input: [String: Any]) {
            guard let green = input["greenYards"] as? Int, (0...2200).contains(green),
                  let from = input["greenFrom"] as? String, ["gps", "ball", "map"].contains(from) else { return nil }
            self.green = green
            self.from = from
            target = (input["targetYards"] as? Int).flatMap { (0...2200).contains($0) ? $0 : nil }
        }

        var label: String {
            switch from {
            case "gps": return "GPS to green"
            case "ball": return "Ball to green"
            default: return "Green ref."
            }
        }
    }

    let token: String
    let hole, count, strokes, putts, penalties: Int
    let expiresAt: Date
    let displayExpiresAt: Date
    let courseName, teeName: String?
    let golfCoreSourceURL: URL?
    let yards, par: Int?
    let riverbend: SoulGolfRiverbendWatchPreview?
    let holeImage: SoulGolfWatchHoleImage?
    let displayYardage: DisplayYardage?
    let handicap: Int?
    let shotClubs: [SoulGolfShotClub]

    init(base: Self, row: SoulGolfManualWatchRound.Hole, score: SoulGolfManualWatchScore?, courseFactsCurrent: Bool = true) {
        token = base.token
        hole = row.hole
        count = base.count
        strokes = score?.strokes ?? row.strokes ?? 0
        putts = score?.putts ?? row.putts ?? 0
        penalties = score?.penalties ?? row.penalties
        expiresAt = base.expiresAt
        displayExpiresAt = base.displayExpiresAt
        courseName = courseFactsCurrent ? base.courseName : nil
        teeName = courseFactsCurrent ? base.teeName : nil
        golfCoreSourceURL = courseFactsCurrent ? base.golfCoreSourceURL : nil
        yards = courseFactsCurrent ? row.yards : nil
        par = courseFactsCurrent ? row.par : nil
        handicap = courseFactsCurrent ? row.handicap : nil
        riverbend = courseFactsCurrent && row.hole == base.hole ? base.riverbend : nil
        holeImage = courseFactsCurrent ? (
            row.holeImage.flatMap { SoulGolfWatchHoleImage.read($0, forHole: row.hole) }
                ?? (row.hole == base.hole ? base.holeImage : nil)
        ) : nil
        displayYardage = courseFactsCurrent && row.hole == base.hole ? base.displayYardage : nil
        shotClubs = base.shotClubs
    }

    init?(_ input:[String:Any]) {
        guard input["type"] as? String=="soulgolf-manual-card-v1",
              let token=input["token"] as? String, UUID(uuidString:token) != nil,
              let count=input["count"] as? Int,[9,18].contains(count),
              let hole=input["hole"] as? Int,(1...count).contains(hole),
              let strokes=input["strokes"] as? Int,(0...30).contains(strokes),
              let putts=input["putts"] as? Int,(0...10).contains(putts),
              let penalties=input["penalties"] as? Int,(0...10).contains(penalties),
              let time=input["expiresAt"] as? Int64 else { return nil }
        let expiry=Date(timeIntervalSince1970:Double(time)/1000)
        let now = Date()
        guard (0...30).contains(expiry.timeIntervalSince(now)) else { return nil }
        let displayExpiry = (input["displayExpiresAt"] as? Int64).map {
            Date(timeIntervalSince1970: Double($0) / 1000)
        } ?? expiry
        guard displayExpiry >= expiry, displayExpiry.timeIntervalSince(now) <= 6 * 60 * 60 + 5 else { return nil }
        displayExpiresAt = min(displayExpiry, now.addingTimeInterval(6 * 60 * 60))
        courseName = (input["courseName"] as? String).flatMap { !$0.isEmpty && $0.utf8.count <= 640 ? $0 : nil }
        teeName = (input["teeName"] as? String).flatMap { !$0.isEmpty && $0.utf8.count <= 320 ? $0 : nil }
        golfCoreSourceURL = (input["golfCoreSourceURL"] as? String).flatMap { value in
            guard value.utf8.count <= 500, let url = URLComponents(string: value),
                  url.scheme == "https", url.host == "www.golfcore.org", url.port == nil,
                  url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
                  url.path.hasPrefix("/courses/"), url.path.count > "/courses/".count else { return nil }
            return url.url
        }
        yards = (input["yards"] as? Int).flatMap { (1...1500).contains($0) ? $0 : nil }
        par = (input["par"] as? Int).flatMap { (3...6).contains($0) ? $0 : nil }
        handicap = (input["handicap"] as? Int).flatMap { (1...18).contains($0) ? $0 : nil }
        riverbend = (input["riverbend"] as? String).flatMap(SoulGolfRiverbendWatchPreview.init)
        holeImage = (input["holeImage"] as? String).flatMap { SoulGolfWatchHoleImage.read($0, forHole: hole) }
        displayYardage = (input["displayYardage"] as? [String: Any]).flatMap(DisplayYardage.init)
        if let clubs = input["shotClubs"] as? [[String: String]], (1...18).contains(clubs.count),
           let data = try? JSONSerialization.data(withJSONObject: clubs),
           let validated = try? JSONDecoder().decode([SoulGolfShotClub].self, from: data),
           validated.allSatisfy(\.isValid), Set(validated.map(\.id)).count == validated.count {
            shotClubs = validated
        } else { shotClubs = [] }
        self.token=token;self.hole=hole;self.count=count;self.strokes=strokes;self.putts=putts;self.penalties=penalties;self.expiresAt=expiry
    }

    func hasSameDelivery(as other: Self) -> Bool {
        token == other.token && expiresAt == other.expiresAt
    }

    func canReplace(_ other: Self) -> Bool {
        expiresAt > other.expiresAt || hasSameDelivery(as: other)
    }
}

struct SoulGolfManualWatchRound: Sendable {
    struct Hole: Decodable, Sendable {
        let hole: Int
        let strokes, putts, yards, par, handicap: Int?
        let penalties: Int
        let editedAt: Int64?
        let holeImage: String?

        var scoreOnly: Hole {
            Hole(hole: hole, strokes: strokes, putts: putts, yards: nil, par: nil,
                 handicap: nil, penalties: penalties, editedAt: editedAt, holeImage: nil)
        }
    }

    let id: String
    let memberScope: String
    let holes: [Hole]
    let mapsPreparing: Bool

    var scoreOnly: SoulGolfManualWatchRound {
        SoulGolfManualWatchRound(id: id, memberScope: memberScope, holes: holes.map(\.scoreOnly))
    }

    private init(id: String, memberScope: String, holes: [Hole]) {
        self.id = id
        self.memberScope = memberScope
        self.holes = holes
        mapsPreparing = false
    }

    init?(_ message: [String: Any], count: Int) {
        guard let id = message["roundId"] as? String, SoulGolfManualWatchScorecard.validRoundId(id),
              let member = message["memberScope"] as? String, UUID(uuidString: member) != nil,
              let raw = message["scorecard"] as? String, raw.utf8.count <= 42_000,
              let holes = try? JSONDecoder().decode([Hole].self, from: Data(raw.utf8)), holes.count == count,
              holes.enumerated().allSatisfy({ index, row in
                  row.hole == index + 1 &&
                  (row.strokes.map { (1...30).contains($0) } ?? true) &&
                  (row.putts.map { (0...10).contains($0) } ?? true) &&
                  (row.yards.map { (1...1500).contains($0) } ?? true) &&
                  (row.par.map { (3...6).contains($0) } ?? true) &&
                  (row.handicap.map { (1...18).contains($0) } ?? true) &&
                  (0...10).contains(row.penalties)
              }) else { return nil }
        self.id = id
        memberScope = member
        self.holes = holes
        mapsPreparing = message["mapsPreparing"] as? Bool == true
    }
}

private struct SoulGolfWatchDistancePanel<Map: View>: View {
    let readings: SoulGolfWatchGreenTargets.Distances
    let source: String
    @ViewBuilder let map: Map

    var body: some View {
        VStack(spacing: 3) {
            HStack(alignment: .top, spacing: 6) {
                VStack(alignment: .leading, spacing: 4) {
                    metric("Back", readings.back)
                    metric(readings.centerIsReference ? "Green ref." : "Center", readings.center, highlighted: true)
                    metric("Front", readings.front)
                }
                .frame(minWidth: 57, idealWidth: 66, maxWidth: 72)
                .accessibilityIdentifier("soulgolf-watch-green-yardages")
                map.frame(maxWidth: .infinity)
            }
            .padding(5)
            .background(SoulGolfWatchPalette.green.opacity(0.32), in: RoundedRectangle(cornerRadius: 12))
            Text(source).font(.system(size: 9, weight: .medium)).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    private func metric(_ label: String, _ yards: Int?, highlighted: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label).font(.system(size: 9, weight: .semibold))
                .foregroundStyle(highlighted ? SoulGolfWatchPalette.gold : .secondary)
            Text(yards.map(String.init) ?? "—")
                .font(.system(size: highlighted ? 30 : 23, weight: highlighted ? .bold : .semibold, design: .rounded))
                .monospacedDigit().minimumScaleFactor(0.65).lineLimit(1)
                .foregroundStyle(highlighted ? SoulGolfWatchPalette.sage : SoulGolfWatchPalette.ivory)
        }
        .padding(.leading, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(yards.map { "\(label), \($0) yards" } ?? "\(label) unavailable")
    }
}

struct SoulGolfManualWatchScreen: View {
    let card:SoulGolfManualWatchCard
    let onSoulWalk:()->Void
    let onRoundSaved:()->Void
    let onRefresh:()->Void
    var saveOnWatch: ((SoulGolfHoleScore) throws -> Bool)? = nil
    var selectHole: ((Int) -> Void)? = nil
    var offlineRoundId: String? = nil
    var mapsPreparing = false
    var readShotLog: (() throws -> SoulGolfShotLog)? = nil
    var saveShotLog: ((SoulGolfShotLog) throws -> SoulGolfShotLog)? = nil
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var location = SoulGolfWatchLocation()
    @ObservedObject private var walking = SoulWalkWorkout.shared
    @State private var gpsPaused = false
    @State private var showingShotPage = false
    @State private var shotGPSRequested = false

    private var canMeasure: Bool {
        card.holeImage?.currentTargets(at: Date()) != nil && !walking.cleaningUp &&
        (walking.state == .ready || walking.state == .completed)
    }

    private var canTrackShots: Bool {
        offlineRoundId != nil && readShotLog != nil && saveShotLog != nil && !card.shotClubs.isEmpty
    }
    private var golfSensorsAvailable: Bool {
        !walking.cleaningUp && (walking.state == .ready || walking.state == .completed)
    }
    private var shotPage: AnyView? {
        guard let roundId = offlineRoundId, let readShotLog, let saveShotLog, !card.shotClubs.isEmpty else { return nil }
        return AnyView(SoulGolfWatchShotPage(roundId: roundId, hole: card.hole, clubs: card.shotClubs,
            readLog: readShotLog, saveLog: saveShotLog, readFix: {
                golfSensorsAvailable ? location.currentShotFix(at: Date()) : nil
            }, requestGPS: {
                guard golfSensorsAvailable else { return }
                shotGPSRequested = true; gpsPaused = false; location.start()
            }, releaseGPS: {
                shotGPSRequested = false
                if !canMeasure || gpsPaused { location.stop() }
            }, canCaptureMotion: { golfSensorsAvailable }))
    }

    var body: some View {
        GeometryReader { bounds in
            let mapHeight = max(76, bounds.size.height - 58)
            SoulGolfRoundPages(gps:holePage(mapHeight:mapHeight),roundId:offlineRoundId ?? card.token,
               roundAvailable:saveOnWatch != nil || card.expiresAt > Date(),hole:card.hole,
               par:card.riverbend?.par ?? card.par,relativeScore:nil,clubs:[],
               initial:SoulGolfHoleScore(strokes:card.strokes==0 ? nil:card.strokes,putts:card.putts,penalties:card.penalties),
               manual:true,manualLastHole:saveOnWatch == nil && card.hole == card.count,
               saveOnScorePage:saveOnWatch != nil,golfCoreSourceURL:card.golfCoreSourceURL,saveAndNext:save)
        }
        .sheet(isPresented: $showingShotPage) {
            if let shotPage {
                VStack(spacing: 2) {
                    Button("Done") { showingShotPage = false }.font(.caption2).buttonStyle(.plain)
                    shotPage
                }
            }
        }
        .onChange(of: scenePhase == .active && (canMeasure || shotGPSRequested && golfSensorsAvailable) && !gpsPaused, initial: true) { _, active in
            if active { location.startIfAuthorized() } else { location.stop() }
        }
        .onDisappear { location.stop() }
        .task(id: scenePhase == .active ? card.expiresAt : nil) {
            guard scenePhase == .active, saveOnWatch == nil else { return }
            do {
                try await Task.sleep(for: .seconds(max(0, card.expiresAt.timeIntervalSinceNow)))
                // While the iPhone is delivering current cards this task restarts
                // before it sends a request. Retry only a stale visible hole.
                while !Task.isCancelled && Date() < card.displayExpiresAt {
                    onRefresh()
                    try await Task.sleep(for: .seconds(12))
                }
            } catch { /* The screen left the foreground or received a newer card. */ }
        }
    }

    private func yardage(at date: Date) -> (values: SoulGolfWatchGreenTargets.Distances, source: String) {
        if let targets = card.holeImage?.currentTargets(at: date) {
            if let fix = location.currentFix(near: targets.reference.location, at: date) {
                return (targets.distances(from: fix), "Watch GPS · yards")
            }
            if let tee = targets.tee {
                return (targets.distances(from: tee.location), "From tee · estimated yards")
            }
        }
        if let reading = card.displayYardage, reading.from != "gps" || card.expiresAt > date {
            let source = reading.from == "gps" ? "iPhone GPS · yards" : reading.from == "ball" ? "From ball · estimated yards" : "Estimated yards"
            return (.init(back: nil, center: reading.green, front: nil, centerIsReference: true), source)
        }
        return (.init(back: nil, center: nil, front: nil), location.enabled ? location.notice : "Green yardages unavailable")
    }

    private func holePage(mapHeight: CGFloat) -> some View {
        ScrollView {
            VStack(spacing: 7) {
                HStack(spacing: 5) {
                    Text("Hole \(card.hole)").font(.headline).monospacedDigit()
                    if let par = card.par { Text("Par \(par)").font(.caption2).foregroundStyle(.secondary) }
                    if let handicap = card.handicap { Text("Hcp \(handicap)").font(.caption2).foregroundStyle(.secondary) }
                    Spacer(minLength: 0)
                    if canMeasure {
                        Button {
                            if location.enabled { gpsPaused = true; location.stop() }
                            else { gpsPaused = false; location.start() }
                        } label: {
                            Image(systemName: location.enabled ? "location.fill" : "location")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(SoulGolfWatchPalette.sage)
                                .frame(width: 34, height: 32)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(location.enabled ? "Stop Watch GPS" : "Enable Watch GPS")
                    }
                }
                TimelineView(.periodic(from: .now, by: 5)) { _ in
                    let now = Date()
                    let reading = yardage(at: now)
                    SoulGolfWatchDistancePanel(readings: reading.values, source: reading.source) {
                        if let image = card.holeImage, image.isCurrent(at: now) {
                            SoulGolfWatchHoleImageView(model: image)
                                .frame(maxWidth: mapHeight * image.aspectRatio)
                                .accessibilityIdentifier("soulgolf-full-width-aerial")
                        } else if let preview = card.riverbend {
                            SoulGolfRiverbendWatchMap(preview: preview)
                        } else {
                            VStack(spacing: 4) {
                                Image(systemName: "flag").font(.title3)
                                Text("Map unavailable").font(.caption2).multilineTextAlignment(.center)
                            }.foregroundStyle(.secondary).frame(maxWidth: .infinity, minHeight: 105)
                        }
                    }
                    if saveOnWatch != nil || card.expiresAt > now {
                        Text("Swipe for scoring.").font(.caption2).multilineTextAlignment(.center)
                        if canTrackShots {
                            Button { showingShotPage = true } label: {
                                Label("Track shot", systemImage: "scope").font(.caption2)
                            }.buttonStyle(.bordered)
                        }
                    } else {
                        Button("Refresh from iPhone", action: onRefresh).font(.caption2)
                    }
                }
                if let yards = card.yards {
                    Text("\(yards) yd from tee").font(.caption2).foregroundStyle(.secondary).monospacedDigit()
                }
                if let source = card.golfCoreSourceURL {
                    Link("Scorecard by GolfCore", destination: source).font(.caption2)
                }
                if let courseName = card.courseName {
                    Text(courseName).font(.caption2).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.center)
                }
                if mapsPreparing {
                    Text("Preparing hole maps…").font(.caption2).foregroundStyle(.secondary)
                }
                if let selectHole {
                    HStack {
                        Button { selectHole(card.hole == 1 ? card.count : card.hole - 1) } label: {
                            Image(systemName: "chevron.left").frame(maxWidth: .infinity, minHeight: 34)
                        }.accessibilityLabel("Previous hole")
                        Button { selectHole(card.hole == card.count ? 1 : card.hole + 1) } label: {
                            Image(systemName: "chevron.right").frame(maxWidth: .infinity, minHeight: 34)
                        }.accessibilityLabel("Next hole")
                    }.buttonStyle(.bordered)
                }
                Button("SoulWalk",action:onSoulWalk).font(.caption2).buttonStyle(.plain)
            }
            .padding(.horizontal, card.holeImage == nil ? 7 : 3)
            .padding(.bottom, 18)
        }.id(card.token)
    }

    private func save(_ score:SoulGolfHoleScore) async throws {
        if let saveOnWatch {
            if try saveOnWatch(score) { onRoundSaved() }
            return
        }
        let session=WCSession.default
        guard card.expiresAt>Date(),session.activationState == .activated,session.isReachable,session.isCompanionAppInstalled,
              let strokes=score.strokes, (0...min(10,strokes)).contains(score.putts ?? 0),
              (0...min(10,strokes)).contains(score.penalties) else { throw SoulGolfHoleScore.GolfScoreFailure.invalid }
        let payload:[String:Any]=["type":"soulgolf-manual-score-v1","requestId":UUID().uuidString,
            "token":card.token,"hole":card.hole,"strokes":strokes,"putts":score.putts ?? 0,"penalties":score.penalties]
        let result: (accepted: Bool, completed: Bool) = await withCheckedContinuation { continuation in
            session.sendMessage(payload, replyHandler: { reply in
                continuation.resume(returning: (reply["accepted"] as? Bool == true, reply["roundComplete"] as? Bool == true))
            }, errorHandler: { _ in continuation.resume(returning: (false, false)) })
        }
        guard result.accepted else { throw SoulGolfHoleScore.GolfScoreFailure.invalid }
        if result.completed { onRoundSaved() }
    }
}

private enum SoulGolfWatchPalette {
    static let green=Color(red:18/255,green:61/255,blue:50/255)
    static let gold=Color(red:197/255,green:165/255,blue:104/255)
    static let ivory=Color(red:248/255,green:245/255,blue:237/255)
    static let sage=Color(red:231/255,green:237/255,blue:223/255)
}

/// Geometry-only thumbnail. This draws verified source outlines, never map tiles,
/// aerial pixels or filled shapes whose source did not permit filling.
struct SoulGolfVerifiedMiniHole: View {
    let hole: SoulGolfMemberCourseWatchHole
    init(hole: SoulGolfDerivedHoleView.View) {
        self.hole = SoulGolfMemberCourseWatchHole(schemaVersion:hole.schemaVersion,publicId:hole.publicId,roundId:hole.roundId,
            sourceNormalizedSHA256:hole.sourceNormalizedSHA256,courseName:hole.courseName,courseId:"",teeId:"",teeName:nil,holeNumber:hole.holeNumber,holeId:hole.holeId,
            sequence:hole.sequence,originalFetchedAt:hole.originalFetchedAt,cacheExpiresAt:hole.cacheExpiresAt,par:hole.par,handicap:hole.handicap,
            publishedDistance:hole.publishedDistance,publishedUnit:hole.publishedUnit,references:hole.references,chains:hole.chains,fairwayMapperThumbnail:nil)
    }
    init(hole: SoulGolfMemberCourseWatchHole) { self.hole=hole }
    var body: some View {
        GeometryReader { box in
            let project=projection(in:box.size)
            ZStack {
                RoundedRectangle(cornerRadius:10).fill(Color(red:0.08,green:0.20,blue:0.16))
                ForEach(Array(hole.chains.enumerated()),id:\.offset) { _,chain in
                    Path { path in
                        guard let first=chain.points.first else{return}
                        let start:CGPoint=project(first);path.move(to:start)
                        for point in chain.points.dropFirst(){let next:CGPoint=project(point);path.addLine(to:next)}
                        if chain.points.count>2,chain.points.first?.latitude==chain.points.last?.latitude,chain.points.first?.longitude==chain.points.last?.longitude{path.closeSubpath()}
                    }.stroke(color(chain.kind),style:StrokeStyle(lineWidth:chain.kind=="GreenTrace" ? 2.2:1.4,lineCap:.round,lineJoin:.round))
                }
                if let tee=hole.references["tee-reference"] { Circle().fill(SoulGolfWatchPalette.ivory).frame(width:5,height:5).position(project(tee)) }
                if let green=hole.references["green-reference"] { Circle().fill(SoulGolfWatchPalette.gold).frame(width:6,height:6).position(project(green)) }
            }
            .overlay(RoundedRectangle(cornerRadius:10).stroke(SoulGolfWatchPalette.gold.opacity(0.7),lineWidth:0.7))
        }
        .accessibilityLabel("Verified outline for hole \(hole.holeNumber). No aerial imagery.")
    }
    private func color(_ kind:String)->Color {
        switch kind { case "GreenTrace":return Color(red:0.68,green:0.82,blue:0.58);case "BunkerTrace":return SoulGolfWatchPalette.gold;case "WaterTrace","WaterPath":return Color(red:0.40,green:0.68,blue:0.78);case "TeeboxTrace":return SoulGolfWatchPalette.ivory;case "FairwayTrace":return Color(red:0.40,green:0.69,blue:0.48);default:return SoulGolfWatchPalette.ivory.opacity(0.62) }
    }
    private func projection(in size:CGSize)->(SoulGolfDerivedHoleView.Point)->CGPoint{
        let points=hole.chains.flatMap(\.points)+Array(hole.references.values)
        guard !points.isEmpty else{return{(_:SoulGolfDerivedHoleView.Point) in CGPoint(x:size.width/2,y:size.height/2)}}
        let lat0=points.map(\.latitude).reduce(0,+)/Double(points.count),cosine=max(0.01,cos(lat0 * .pi / 180))
        func raw(_ p:SoulGolfDerivedHoleView.Point)->CGPoint{CGPoint(x:p.longitude*cosine,y:p.latitude)}
        let tee=hole.references["tee-reference"].map(raw),green=hole.references["green-reference"].map(raw)
        var angle=0.0
        if let tee,let green { let dx=green.x-tee.x,dy=green.y-tee.y;if hypot(dx,dy)>0.000001{angle = -.pi/2-atan2(dy,dx)} }
        let c=cos(angle),s=sin(angle)
        func rotated(_ p:SoulGolfDerivedHoleView.Point)->CGPoint{let v=raw(p);return CGPoint(x:v.x*c-v.y*s,y:v.x*s+v.y*c)}
        let transformed=points.map(rotated),minX=transformed.map(\.x).min() ?? 0,maxX=transformed.map(\.x).max() ?? 0,minY=transformed.map(\.y).min() ?? 0,maxY=transformed.map(\.y).max() ?? 0
        let dx=max(0.000001,maxX-minX),dy=max(0.000001,maxY-minY),scale=min((size.width-12)/dx,(size.height-14)/dy),offsetX=(size.width-dx*scale)/2,offsetY=(size.height-dy*scale)/2
        return { p in let v=rotated(p);return CGPoint(x:offsetX+(v.x-minX)*scale,y:size.height-offsetY-(v.y-minY)*scale) }
    }
}

@MainActor
private final class SoulGolfWatchLocation: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var fix: CLLocation?
    @Published private(set) var enabled = false
    @Published private(set) var notice = "Live GPS off"
    private let manager = CLLocationManager()
    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = kCLDistanceFilterNone
    }
    func start() {
        enabled = true
        notice = "Waiting for a good GPS fix…"
        updateAuthorization()
    }
    func startIfAuthorized() {
        if !enabled && [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus) {
            start()
        }
    }
    func currentFix(near reference: CLLocation, at now: Date) -> CLLocation? {
        guard enabled, let fix, CLLocationCoordinate2DIsValid(fix.coordinate),
              (0...15).contains(now.timeIntervalSince(fix.timestamp)),
              (0...25).contains(fix.horizontalAccuracy),
              (0...2_000).contains(fix.distance(from: reference)) else { return nil }
        return fix
    }
    func currentShotFix(at now: Date) -> CLLocation? {
        guard enabled, let fix, CLLocationCoordinate2DIsValid(fix.coordinate),
              (0...15).contains(now.timeIntervalSince(fix.timestamp)),
              (0...20).contains(fix.horizontalAccuracy),
              fix.sourceInformation?.isSimulatedBySoftware != true else { return nil }
        return fix
    }
    func stop() {
        manager.stopUpdatingLocation()
        enabled = false
        fix = nil
        notice = "Live GPS off"
    }
    private func updateAuthorization() {
        guard enabled else { return }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.startUpdatingLocation()
        default: fix = nil; notice = "Location access unavailable"
        }
    }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor [weak self] in self?.updateAuthorization() }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor [weak self] in
            guard let self, self.enabled else { return }
            self.fix = locations.last
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            guard let self, self.enabled else { return }
            self.fix = nil
            self.notice = "Waiting for a good GPS fix…"
        }
    }
}

struct SoulGolfVerifiedRoundScreen: View {
    private let publicThumbnail: SoulGolfFairwayMapperThumbnail?
    private var displayThumbnail: SoulGolfFairwayMapperThumbnail? {
        if let thumbnail = hole.fairwayMapperThumbnail,
           thumbnail.expiresAt > Int64(Date().timeIntervalSince1970 * 1000) { return thumbnail }
        return publicThumbnail
    }

    private let hole: SoulGolfMemberCourseWatchHole
    let memberScope: String
    let status: String
    private let isMemberCourse: Bool
    let onSoulWalk: () -> Void
    init(hole: SoulGolfDerivedHoleView.View, memberScope: String, status: String, onSoulWalk: @escaping () -> Void) {
        self.hole = SoulGolfMemberCourseWatchHole(schemaVersion:hole.schemaVersion,publicId:hole.publicId,roundId:hole.roundId,sourceNormalizedSHA256:hole.sourceNormalizedSHA256,courseName:hole.courseName,courseId:"",teeId:"",teeName:nil,holeNumber:hole.holeNumber,holeId:hole.holeId,sequence:hole.sequence,originalFetchedAt:hole.originalFetchedAt,cacheExpiresAt:hole.cacheExpiresAt,par:hole.par,handicap:hole.handicap,publishedDistance:hole.publishedDistance,publishedUnit:hole.publishedUnit,references:hole.references,chains:hole.chains,fairwayMapperThumbnail:nil)
        self.publicThumbnail=nil;self.memberScope=memberScope;self.status=status;self.isMemberCourse=false;self.onSoulWalk=onSoulWalk
    }
    init(memberHole: SoulGolfMemberCourseWatchHole, memberScope: String, status: String, publicThumbnail: SoulGolfFairwayMapperThumbnail? = nil, onSoulWalk: @escaping () -> Void) {
        self.hole = memberHole
        self.publicThumbnail = publicThumbnail
        self.memberScope=memberScope;self.status=status;self.isMemberCourse=true;self.onSoulWalk=onSoulWalk
    }
    @StateObject private var location = SoulGolfWatchLocation()
    @ObservedObject private var walking = SoulWalkWorkout.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var gpsPaused = false
    @State private var scoreNotice=""
    @State private var scoreEvents:[SoulGolfRoundEvent]=[]
    @State private var queuedScoreIDs=Set<String>()
    private var latest: SoulGolfRoundEvent? { scoreEvents.filter{$0.kind == .score&&$0.hole==hole.holeNumber}.max{$0.sequence<$1.sequence} }
    private var initial: SoulGolfHoleScore {
        guard let item=latest else{return SoulGolfHoleScore()}
        return SoulGolfHoleScore(strokes:item.strokes,putts:item.putts,puttFeet:item.puttFeet,teeClubId:item.teeClubId,fairway:item.fairway,bunkerShots:item.bunkerShots,penalties:item.penalties)
    }
    private var greenTargets: SoulGolfWatchGreenTargets? {
        guard let green = hole.references["green-reference"] else { return nil }
        let reference = SoulGolfWatchGreenTargets.Point(latitude: green.latitude, longitude: green.longitude)
        let tee = hole.references["tee-reference"].map {
            SoulGolfWatchGreenTargets.Point(latitude: $0.latitude, longitude: $0.longitude)
        }
        let fallback = SoulGolfWatchGreenTargets(reference: reference, tee: tee)
        guard fallback.valid else { return nil }
        guard let tee else { return fallback }
        let rings = hole.chains.filter { $0.kind == "GreenTrace" && $0.points.count >= 4 && $0.points.first == $0.points.last }
        guard rings.count == 1, let ring = rings.first else { return fallback }
        let latitude0 = tee.latitude * .pi / 180
        let points = ring.points.dropLast().map { point -> (Double, Double) in
            let north = (point.latitude - tee.latitude) * 111_320
            let east = (point.longitude - tee.longitude) * 111_320 * cos(latitude0)
            return (east, north)
        }
        guard points.count >= 3 else { return fallback }
        let areaTwice = points.indices.reduce(0.0) { total, index in
            let a = points[index], b = points[(index + 1) % points.count]
            return total + a.0 * b.1 - b.0 * a.1
        }
        guard areaTwice.isFinite, abs(areaTwice) > 0.01 else { return fallback }
        var centroidX = 0.0, centroidY = 0.0
        for index in points.indices {
            let a = points[index], b = points[(index + 1) % points.count], cross = a.0 * b.1 - b.0 * a.1
            centroidX += (a.0 + b.0) * cross
            centroidY += (a.1 + b.1) * cross
        }
        centroidX /= 3 * areaTwice
        centroidY /= 3 * areaTwice
        let length = hypot(centroidX, centroidY)
        guard length.isFinite, length > 1 else { return fallback }
        let direction = (centroidX / length, centroidY / length)
        var intersections: [Double] = []
        for index in points.indices {
            let a = points[index], b = points[(index + 1) % points.count]
            let edge = (b.0 - a.0, b.1 - a.1)
            let denominator = direction.0 * edge.1 - direction.1 * edge.0
            guard abs(denominator) > 0.000_001 else { continue }
            let t = (a.0 * edge.1 - a.1 * edge.0) / denominator
            let u = (a.0 * direction.1 - a.1 * direction.0) / denominator
            if t >= 0, (0...1).contains(u), t.isFinite { intersections.append(t) }
        }
        guard let near = intersections.min(), let far = intersections.max(), far - near >= 1 else { return fallback }
        func point(at distance: Double) -> SoulGolfWatchGreenTargets.Point {
            .init(latitude: tee.latitude + direction.1 * distance / 111_320,
                  longitude: tee.longitude + direction.0 * distance / (111_320 * cos(latitude0)))
        }
        let targets = SoulGolfWatchGreenTargets(reference: reference, front: point(at: near),
            center: point(at: (near + far) / 2), back: point(at: far), tee: tee)
        return targets.valid ? targets : fallback
    }
    var body: some View {
        let relativeScore = latest.flatMap { score -> Int? in guard let strokes = score.strokes, let par = hole.par else { return nil }; return strokes - par }
        return SoulGolfRoundPages(gps:gps,roundId:hole.roundId,roundAvailable:true,hole:hole.holeNumber,par:hole.par,relativeScore:relativeScore,clubs:[],initial:initial,saveAndNext:save)
            .task(id:"\(memberScope):\(hole.roundId):\(hole.holeNumber)"){
                SoulGolfDerivedWatchReceiver.shared.refreshExpiry();load(queueSync:true)
                while !Task.isCancelled {
                    do { try await Task.sleep(nanoseconds:15_000_000_000) } catch { return }
                    SoulGolfDerivedWatchReceiver.shared.refreshExpiry();load()
                }
            }
            .onChange(of:hole.sequence){_,_ in load(queueSync:true)}
            .onChange(of: scenePhase == .active && canMeasure && !gpsPaused, initial: true) { _, active in
                if active { location.startIfAuthorized() } else { location.stop() }
            }
            .onDisappear { location.stop() }
    }
    private var canMeasure: Bool {
        isMemberCourse && hole.references["green-reference"] != nil &&
        !walking.cleaningUp && (walking.state == .ready || walking.state == .completed)
    }
    private var gps:some View {
        TimelineView(.periodic(from: .now, by: 5)) { _ in
        let now = Date()
        let nowMilliseconds = Int64(now.timeIntervalSince1970 * 1000)
        let fresh = nowMilliseconds < hole.cacheExpiresAt
        let thumbnail = displayThumbnail.flatMap { $0.expiresAt > nowMilliseconds ? $0 : nil }
        let targets = fresh ? greenTargets : nil
        let fix = targets.flatMap { canMeasure ? location.currentFix(near: $0.reference.location, at: now) : nil }
        let origin = fix ?? targets?.tee?.location
        let values = targets.flatMap { points in origin.map { points.distances(from: $0) } }
            ?? .init(back: nil, center: nil, front: nil)
        let source = fix != nil ? "Watch GPS · yards" : origin != nil ? "From tee · estimated yards" : "Green yardages unavailable"
        let position = fix.map { SoulGolfFairwayMapperThumbnail.Point(latitude: $0.coordinate.latitude, longitude: $0.coordinate.longitude) }
        ScrollView { VStack(spacing:7) {
            HStack { Text("SOULGOLF").font(.system(size:11,weight:.bold)).tracking(1.3);Spacer();Text(isMemberCourse ? "COURSE" : "PREVIEW").font(.system(size:8,weight:.semibold)).foregroundStyle(SoulGolfWatchPalette.gold);Button(action:onSoulWalk){Label("Walk",systemImage:"figure.walk").font(.system(size:8,weight:.semibold))}.buttonStyle(.bordered).tint(SoulGolfWatchPalette.gold).accessibilityLabel("Return to SoulWalk") }
            Text(hole.courseName).font(.system(size:11,weight:.medium)).lineLimit(2).multilineTextAlignment(.center)
            if let tee=hole.teeName{Text(tee).font(.system(size:9,weight:.semibold)).foregroundStyle(SoulGolfWatchPalette.gold)}
            HStack(alignment:.firstTextBaseline,spacing:8) {
                Text("Hole \(hole.holeNumber)").font(.headline).monospacedDigit()
                if let par=hole.par { Text("Par \(par)").font(.caption2) }
                if let hcp=hole.handicap { Text("HCP \(hcp)").font(.caption2).foregroundStyle(.secondary) }
            }
            if isMemberCourse {
                Button {
                    if location.enabled { gpsPaused = true; location.stop() }
                    else if canMeasure { gpsPaused = false; location.start() }
                } label: {
                    Text(location.enabled ? "Stop Live GPS" : "Live GPS")
                        .font(.caption2.weight(.semibold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 4)
                        .background(.quaternary, in: Capsule())
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(!canMeasure)
                .opacity(canMeasure ? 1 : 0.5)
            }
            SoulGolfWatchDistancePanel(readings: values, source: source) {
                if let thumbnail {
                    SoulGolfFairwayMapperThumbnailView(thumbnail: thumbnail, tee: hole.references["tee-reference"],
                        green: hole.references["green-reference"], position: position)
                        .aspectRatio(0.68, contentMode: .fit).frame(maxHeight: 144)
                } else {
                    SoulGolfVerifiedMiniHole(hole: hole).frame(width: 72, height: 108)
                }
            }
            if thumbnail != nil {
                Text("FairwayMapper · OpenStreetMap · ODbL 1.0").font(.system(size: 7)).foregroundStyle(.secondary)
            }
            if location.enabled && fix == nil && origin == nil {
                Text(location.notice).font(.caption2).foregroundStyle(.secondary)
            }
            if hole.publishedUnit == "yards-owner-reviewed", let distance = hole.publishedDistance {
                Text("Tee card · \(distance, specifier: "%.0f") yd").font(.caption2).foregroundStyle(.secondary)
            } else if let distance = hole.publishedDistance {
                Text("STRACKA distance \(distance, specifier: "%.0f") · unit unconfirmed").font(.caption2)
            }
            Text(status).font(.system(size:8)).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Text("Verified source outlines · no aerial imagery").font(.system(size:7)).foregroundStyle(.secondary)
            if !scoreNotice.isEmpty{Text(scoreNotice).font(.system(size:8)).foregroundStyle(SoulGolfWatchPalette.gold)}
        }.padding(.horizontal,7).padding(.bottom,4)}.background(Color.black).foregroundStyle(SoulGolfWatchPalette.ivory)
        }
    }
    private func load(queueSync:Bool=false){guard let journal=try? journal(),let events=try? journal.read(roundId:hole.roundId) else{scoreEvents=[];return};scoreEvents=events;if queueSync { for event in events where event.kind == .score { sendToPhone(event) } }}
    private func journal()throws->SoulGolfRoundJournal {
        let root=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("SoulGolfRoundEvents",isDirectory:true)
        let member=SoulGolfWatchVault.subject([memberScope])
        return try SoulGolfRoundJournal(directory:root,keychainService:"com.soulanova.golf.round.\(member.prefix(32))")
    }
    private func save(_ score:SoulGolfHoleScore) async throws {
        let validated=try score.validated();let store=try journal(),existing=try store.read(roundId:hole.roundId),sequence=((existing.filter{$0.sequence % 2 == 1}.map(\.sequence).max() ?? -1)+2)
        let event=SoulGolfRoundEvent(schemaVersion:1,id:UUID().uuidString,roundId:hole.roundId,publicId:hole.publicId,sequence:sequence,kind:.score,hole:hole.holeNumber,strokes:validated.strokes,putts:validated.putts,puttFeet:validated.puttFeet,teeClubId:validated.teeClubId,fairway:validated.fairway,bunkerShots:validated.bunkerShots,penalties:validated.penalties,occurredAt:Int64(Date().timeIntervalSince1970*1000))
        let events=try store.append(event);scoreEvents=events
        let phoneSaved = await withCheckedContinuation { continuation in
            sendToPhone(event, completion: { continuation.resume(returning: $0) })
        }
        if hole.holeNumber < 18 {
            if phoneSaved {
                let advanced = await requestNextHole()
                scoreNotice = advanced ? "Score saved · Hole \(hole.holeNumber+1) opened on iPhone" : "Score saved on iPhone · next hole could not open."
            } else {
                scoreNotice = "Score saved on Watch · waiting for iPhone sync."
            }
        } else { scoreNotice=phoneSaved ? "Hole 18 score saved on iPhone" : "Hole 18 score saved securely on Watch · iPhone sync queued" }
    }
    private func requestNextHole() async -> Bool {
        let session=WCSession.default
        guard !hole.courseId.isEmpty,!hole.teeId.isEmpty,session.activationState == .activated,session.isReachable else{return false}
        let request:[String:Any]=["type":"soulgolf-round-next-hole-v1","requestId":UUID().uuidString.lowercased(),
            "memberId":memberScope,"roundId":hole.roundId,"publicId":hole.publicId,"courseId":hole.courseId,"teeId":hole.teeId,
            "currentHole":hole.holeNumber,"nextHole":hole.holeNumber+1,"occurredAt":Int64(Date().timeIntervalSince1970*1000)]
        return await withCheckedContinuation { continuation in
            session.sendMessage(request,replyHandler:{reply in continuation.resume(returning:reply["accepted"] as? Bool == true)},errorHandler:{_ in continuation.resume(returning:false)})
        }
    }
    private func sendToPhone(_ event:SoulGolfRoundEvent, completion: (@Sendable (Bool) -> Void)? = nil){
        let session=WCSession.default
        guard session.activationState == .activated,queuedScoreIDs.insert(event.id).inserted,
              let data=try? JSONEncoder().encode(event),let value=try? JSONSerialization.jsonObject(with:data) else{completion?(false);return}
        let payload:[String:Any] = ["type":"soulgolf-round-event-v1","event":value]
        if session.isReachable {
            session.sendMessage(payload, replyHandler: { reply in
                let saved = reply["accepted"] as? Bool == true
                if !saved { session.transferUserInfo(payload) }
                completion?(saved)
            }, errorHandler: { error in
                Task { @MainActor in
                    SoulWalkWatchConnectivity.shared.recordNativeError(error, context: "Golf round event sendMessage")
                }
                session.transferUserInfo(payload)
                completion?(false)
            })
        }
        else { session.transferUserInfo(payload); completion?(false) }
    }
}

struct SoulGolfPublicHoleMapScreen: View {
    let thumbnail: SoulGolfFairwayMapperThumbnail
    let holeNumber: Int
    let onSoulWalk: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                Text("Hole \(holeNumber)").font(.headline)
                SoulGolfWatchDistancePanel(readings: .init(back: nil, center: nil, front: nil),
                                           source: "Waiting for iPhone course details") {
                    SoulGolfFairwayMapperThumbnailView(thumbnail: thumbnail, tee: nil, green: nil, position: nil)
                        .frame(height: 112)
                }
                Text("OpenStreetMap contributors · ODbL").font(.caption2)
                Button("SoulWalk", action: onSoulWalk).font(.caption2).buttonStyle(.plain)
            }
            .multilineTextAlignment(.center)
        }
    }
}

private struct SoulGolfFairwayMapperThumbnailView: View {
    let thumbnail: SoulGolfFairwayMapperThumbnail
    let tee: SoulGolfDerivedHoleView.Point?
    let green: SoulGolfDerivedHoleView.Point?
    let position: SoulGolfFairwayMapperThumbnail.Point?
    private let fills:[String:Color]=["fairway":Color(red:0.43,green:0.59,blue:0.34),"green":Color(red:0.71,green:0.78,blue:0.43),"bunker":Color(red:0.78,green:0.69,blue:0.50),"water_hazard":Color(red:0.30,green:0.53,blue:0.61)]
    private func mapPath(_ points: [CGPoint], closed: Bool) -> Path {
        Path { path in
            guard let first = points.first else { return }
            path.move(to: first)
            for point in points.dropFirst() { path.addLine(to: point) }
            if closed { path.closeSubpath() }
        }
    }

    var body: some View {
        GeometryReader { box in
            let rotation=WatchHoleMapProjection(tee:tee,green:green,oriented:thumbnail.scope=="active-hole")
            let selectedPath=thumbnail.shapes.first(where:{$0.kind=="hole" && !$0.closed})?.points ?? []
            let allPoints=thumbnail.shapes.flatMap(\.points)
            let focus=rotation.isOriented && !selectedPath.isEmpty
                ? selectedPath+rotation.anchors : allPoints
            let bounds=WatchHoleMapProjection.bounds(focus.map(rotation.project))
            let scale=min(max(1,box.size.width-22)/max(0.000001,bounds.width),max(1,box.size.height-22)/max(0.000001,bounds.height))
            let point: (SoulGolfFairwayMapperThumbnail.Point) -> CGPoint = { value in
                let projected=rotation.project(value)
                return CGPoint(x:box.size.width/2+(projected.x-bounds.midX)*scale,
                               y:box.size.height/2-(projected.y-bounds.midY)*scale)
            }
            let route = mapPath(selectedPath.map(point), closed: false)
            ZStack {
                RoundedRectangle(cornerRadius:7).fill(Color(red:0.16,green:0.31,blue:0.23))
                ForEach(Array(thumbnail.shapes.enumerated()),id:\.offset) { _,shape in
                    let path = mapPath(shape.points.map(point), closed: shape.closed)
                    // Nearby fairways are context. On the active-hole card, show only
                    // fairway polygons crossed by the mapped route.
                    if shape.kind != "fairway" || thumbnail.scope != "active-hole" ||
                       !route.cgPath.lineIntersection(path.cgPath, using: .evenOdd).isEmpty {
                        let fill = fills[shape.kind] ?? fills["fairway"]!
                        path.fill(shape.closed ? fill : .clear, style: FillStyle(eoFill:true))
                            .overlay {
                                path.stroke((fills[shape.kind] ?? SoulGolfWatchPalette.ivory).opacity(0.9),lineWidth:0.55)
                            }
                    }
                }
                ForEach(Array(rotation.anchors.enumerated()),id:\.offset) { index,anchor in
                    Circle().fill(index==0 ? SoulGolfWatchPalette.gold : SoulGolfWatchPalette.ivory)
                        .frame(width:5,height:5).position(point(anchor))
                }
                if let position, thumbnail.scope=="active-hole" {
                    Circle().fill(.blue).overlay(Circle().stroke(.white,lineWidth:1.5))
                        .frame(width:9,height:9).position(point(position)).accessibilityLabel("Your GPS position")
                }
            }
            .clipShape(RoundedRectangle(cornerRadius:7))
            .overlay(RoundedRectangle(cornerRadius:7).stroke(SoulGolfWatchPalette.gold.opacity(0.7),lineWidth:0.6))
        }
        .accessibilityLabel(thumbnail.scope=="active-hole" ? "FairwayMapper hole map. OpenStreetMap geometry." : "FairwayMapper course preview. OpenStreetMap geometry.")
    }
}

/// Local east/north projection. Only verified reference points determine
/// orientation; a course preview or incomplete reference pair keeps north up.
private struct WatchHoleMapProjection {
    typealias Point = SoulGolfFairwayMapperThumbnail.Point

    let anchors: [Point]
    let isOriented: Bool
    private let origin: Point
    private let longitudeScale: Double
    private let alongEast: Double
    private let alongNorth: Double

    init(tee:SoulGolfDerivedHoleView.Point?,green:SoulGolfDerivedHoleView.Point?,oriented:Bool) {
        origin=Point(latitude:tee?.latitude ?? green?.latitude ?? 0,longitude:tee?.longitude ?? green?.longitude ?? 0)
        longitudeScale=max(0.01,cos(origin.latitude * .pi / 180))
        let east=Self.longitudeOffset(green?.longitude ?? origin.longitude,from:origin.longitude)*longitudeScale
        let north=(green?.latitude ?? origin.latitude)-origin.latitude
        let length=hypot(east,north)
        if oriented,let tee,let green,length>0.000001 {
            isOriented=true
            alongEast=east/length
            alongNorth=north/length
            anchors=[Point(latitude:tee.latitude,longitude:tee.longitude),Point(latitude:green.latitude,longitude:green.longitude)]
        } else {
            isOriented=false
            alongEast=0
            alongNorth=1
            anchors=[]
        }
    }

    func project(_ value:Point)->CGPoint {
        let east=Self.longitudeOffset(value.longitude,from:origin.longitude)*longitudeScale
        let north=value.latitude-origin.latitude
        return CGPoint(x:east*alongNorth-north*alongEast,y:east*alongEast+north*alongNorth)
    }

    static func bounds(_ points:[CGPoint])->CGRect {
        let xs=points.map(\.x),ys=points.map(\.y)
        let minX=xs.min() ?? 0,minY=ys.min() ?? 0
        return CGRect(x:minX,y:minY,width:(xs.max() ?? minX)-minX,height:(ys.max() ?? minY)-minY)
    }

    private static func longitudeOffset(_ longitude:Double,from origin:Double)->Double {
        let offset=longitude-origin
        return offset>180 ? offset-360 : offset < -180 ? offset+360 : offset
    }
}
