import SwiftUI
import ImageIO
import CoreLocation

struct SoulGolfWatchGreenTargets: Decodable, Sendable {
    struct Point: Decodable, Sendable {
        let latitude, longitude: Double
        var valid: Bool {
            latitude.isFinite && longitude.isFinite &&
            (-85...85).contains(latitude) && (-180...180).contains(longitude)
        }
        var location: CLLocation { CLLocation(latitude: latitude, longitude: longitude) }
    }

    struct Distances {
        let back, center, front: Int?
        var centerIsReference = false
    }

    let reference: Point
    var front, center, back, tee: Point?

    var valid: Bool {
        reference.valid && [front, center, back].compactMap { $0 }.allSatisfy {
            $0.valid && $0.location.distance(from: reference.location) <= 150
        } && (tee.map { $0.valid && $0.location.distance(from: reference.location) <= 2_000 } ?? true)
    }

    func distances(from position: CLLocation) -> Distances {
        func yards(_ point: Point?) -> Int? {
            guard let point, point.valid else { return nil }
            let meters = position.distance(from: point.location)
            return meters.isFinite && (0...2_150).contains(meters) ? Int((meters / 0.9144).rounded()) : nil
        }
        return Distances(back: yards(back), center: yards(center ?? reference), front: yards(front),
                         centerIsReference: center == nil)
    }
}

/// This payload describes public imagery and a numbered public route. It carries no licensed course pixels.
struct SoulGolfWatchHoleImage: Decodable, Sendable {
    enum Source: String, Decodable, Sendable {
        case reviewed, fairwaymapper, opengolf, golfbert
    }

    struct Photo: Decodable, Sendable {
        let extent: [Double]
        let pixelSize: [Int]
        let frame: [Double]
        let rotation: Double

        var url: URL? {
            guard extent.count == 4, extent.allSatisfy({ $0.isFinite && abs($0) <= 21_000_000 }),
                  (0...3200).contains(extent[2] - extent[0]), extent[2] > extent[0],
                  (0...3200).contains(extent[3] - extent[1]), extent[3] > extent[1],
                  pixelSize.count == 2, pixelSize.allSatisfy({ (1...1280).contains($0) }),
                  frame.count == 2, frame.allSatisfy({ $0.isFinite && (1...300).contains($0) }),
                  rotation.isFinite, (-360...360).contains(rotation) else { return nil }
            var components = URLComponents()
            components.scheme = "https"
            components.host = "imagery.nationalmap.gov"
            components.path = "/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage"
            components.queryItems = [
                .init(name: "bbox", value: extent.map { String($0) }.joined(separator: ",")),
                .init(name: "size", value: pixelSize.map { String($0) }.joined(separator: ",")),
                .init(name: "bboxSR", value: "3857"), .init(name: "imageSR", value: "3857"),
                .init(name: "format", value: "jpg"), .init(name: "interpolation", value: "RSP_BilinearInterpolation"),
                .init(name: "f", value: "image"),
            ]
            return components.url
        }
    }

    let source: Source
    let hole: Int
    let track: [[Double]]?
    let target: [Double]?
    let asset: String?
    let expiresAt: Int64?
    let photo: Photo?
    let greenTargets: SoulGolfWatchGreenTargets?
    let viewport: [Double]?
    var drawingSize: CGSize {
        if let viewport, viewport.count == 2, viewport.allSatisfy({ $0.isFinite && (65...220).contains($0) }) {
            return CGSize(width: viewport[0], height: viewport[1])
        }
        return CGSize(width: 132, height: 155)
    }
    var aspectRatio: CGFloat { source == .reviewed ? 768.0 / 1000.0 : drawingSize.width / drawingSize.height }
    func currentTargets(at date: Date) -> SoulGolfWatchGreenTargets? {
        guard isCurrent(at: date), let greenTargets, greenTargets.valid else { return nil }
        return greenTargets
    }

    static func read(_ text: String, forHole hole: Int) -> Self? {
        guard (1...18).contains(hole), text.utf8.count <= 8_192,
              let value = try? JSONDecoder().decode(Self.self, from: Data(text.utf8)),
              value.hole == hole, value.isCurrent(at: Date()) else { return nil }
        switch value.source {
        case .reviewed:
            guard value.asset == "forest-course" else { return nil }
        case .fairwaymapper, .opengolf, .golfbert:
            guard let track = value.track, (2...48).contains(track.count), track.first != track.last,
                  track.allSatisfy({ point in
                      point.count == 2 && point.allSatisfy { $0.isFinite && (0...1).contains($0) }
                  }) else { return nil }
        }
        if let target = value.target, target.count != 2 || !target.allSatisfy({ $0.isFinite && (0...1).contains($0) }) {
            return nil
        }
        return value
    }

    func isCurrent(at date: Date) -> Bool {
        expiresAt.map { $0 > Int64(date.timeIntervalSince1970 * 1000) } ?? true
    }

    var bundledImage: URL? {
        guard source == .reviewed, asset == "forest-course" else { return nil }
        return Bundle.main.url(forResource: String(format: "hole_%02d", hole), withExtension: "jpg", subdirectory: "forest-course")
    }

    var routeCredit: String {
        switch source {
        case .reviewed: return "NJ Office of GIS"
        case .fairwaymapper: return "© OpenStreetMap contributors · ODbL · FairwayMapper"
        case .opengolf: return "© OpenStreetMap contributors · ODbL"
        case .golfbert: return "Golfbert"
        }
    }
}

struct SoulGolfWatchHoleImageView: View {
    let model: SoulGolfWatchHoleImage
    @State private var rendered: (url: URL, image: CGImage)?

    private var remoteURL: URL? { model.source == .reviewed ? nil : model.photo?.url }
    private var imageURL: URL? { model.bundledImage ?? remoteURL }
    private var photo: CGImage? {
        guard let url = imageURL, rendered?.url == url else { return nil }
        return rendered?.image
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 5)) { timeline in
            if model.isCurrent(at: timeline.date) {
                VStack(spacing: 3) {
                    GeometryReader { box in
                        let width = box.size.width, height = box.size.height
                        ZStack {
                            Color(red: 0.08, green: 0.24, blue: 0.20)
                            if let photo {
                                if model.source == .reviewed {
                                    Image(decorative: photo, scale: 1).resizable().interpolation(.high).scaledToFit()
                                } else if let frame = model.photo?.frame, let angle = model.photo?.rotation, frame.count == 2 {
                                    Image(decorative: photo, scale: 1).resizable().interpolation(.high)
                                        .frame(width: frame[0] * width / model.drawingSize.width,
                                               height: frame[1] * height / model.drawingSize.height)
                                        .rotationEffect(.degrees(angle))
                                }
                            }
                            if model.track != nil || model.target != nil {
                                Canvas { context, size in
                                    if let track = model.track {
                                        let points = track.map { CGPoint(x: $0[0] * size.width, y: $0[1] * size.height) }
                                        let line = Path { $0.addLines(points) }
                                        context.stroke(line, with: .color(Color(red: 0.08, green: 0.24, blue: 0.20)), lineWidth: 3.5)
                                        context.stroke(line, with: .color(.white.opacity(0.9)), lineWidth: 1.3)
                                        for (point, color) in zip([points.first, points.last], [Color.white, Color.yellow]) {
                                            if let point {
                                                context.fill(Path(ellipseIn: CGRect(x: point.x - 2.5, y: point.y - 2.5, width: 5, height: 5)),
                                                             with: .color(color))
                                            }
                                        }
                                    }
                                    if let target = model.target {
                                        let point = CGPoint(x: target[0] * size.width, y: target[1] * size.height)
                                        let marker = Path(ellipseIn: CGRect(x: point.x - 4, y: point.y - 4, width: 8, height: 8))
                                        context.fill(marker, with: .color(.white))
                                        context.stroke(marker, with: .color(Color(red: 0.08, green: 0.24, blue: 0.20)), lineWidth: 1.5)
                                    }
                                }
                            }
                            if photo == nil && model.source == .reviewed {
                                Image(systemName: "flag")
                            }
                        }
                        .frame(width: width, height: height)
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                    }
                    .aspectRatio(model.aspectRatio, contentMode: .fit)
                    .accessibilityLabel(photo == nil ? "Mapped route, hole \(model.hole)" : "Aerial photo, hole \(model.hole)")
                    Text((model.source != .reviewed && photo != nil ? "USGS / USDA NAIP · " : "") + model.routeCredit)
                        .font(.system(size: 7))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
            }
        }
        .task(id: imageURL) {
            guard let url = imageURL, model.isCurrent(at: Date()), rendered?.url != url else { return }
            if url.isFileURL {
                if let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = thumbnail(source) {
                    rendered = (url, image)
                }
                return
            }
            let configuration = URLSessionConfiguration.ephemeral
            configuration.timeoutIntervalForRequest = 5
            configuration.timeoutIntervalForResource = 7
            let session = URLSession(configuration: configuration)
            defer { session.finishTasksAndInvalidate() }
            for attempt in 0..<2 {
                guard !Task.isCancelled, model.isCurrent(at: Date()) else { return }
                if attempt > 0 {
                    do { try await Task.sleep(for: .seconds(1)) } catch { return }
                }
                if let (data, response) = try? await session.data(from: url), !Task.isCancelled,
                   model.isCurrent(at: Date()), let http = response as? HTTPURLResponse, http.statusCode == 200,
                   http.url?.scheme == "https", http.url?.host == "imagery.nationalmap.gov",
                   http.mimeType == "image/jpeg", (1...1_600_000).contains(data.count),
                   let source = CGImageSourceCreateWithData(data as CFData, nil), let image = thumbnail(source) {
                    rendered = (url, image)
                    return
                }
            }
        }
    }

    private func thumbnail(_ source: CGImageSource) -> CGImage? {
        CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: 768,
        ] as CFDictionary)
    }
}
