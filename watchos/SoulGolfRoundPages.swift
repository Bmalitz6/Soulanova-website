import SwiftUI

/// User-owned input only. Provider geometry, yardages and par are never persisted in this draft.
struct SoulGolfHoleScore: Codable, Equatable {
    var strokes: Int? = nil
    var putts: Int? = nil
    var puttFeet: [Double] = []
    var teeClubId = ""
    var fairway: String? = nil
    var bunkerShots = 0
    var penalties = 0
    func validated() throws -> Self {
        guard let strokes, (1...30).contains(strokes), putts.map({ (0...strokes).contains($0) }) ?? true,
              puttFeet.count <= 10, puttFeet.allSatisfy({ $0.isFinite && (0...300).contains($0) }),
              (0...strokes).contains(bunkerShots), (0...strokes).contains(penalties), teeClubId.utf8.count <= 100,
              fairway.map({ ["hit","left","right","na"].contains($0) }) ?? true else { throw GolfScoreFailure.invalid }
        return self
    }
    enum GolfScoreFailure: Error { case invalid }
}

/// Mounted by the verified native round controller; unavailable transport cannot silently save a score.
struct SoulGolfRoundPages<GPS: View>: View {
    let gps: GPS
    let roundId: String?
    let roundAvailable: Bool
    let hole: Int
    let par: Int?
    let relativeScore: Int?
    let clubs: [(id: String, name: String)]
    let initial: SoulGolfHoleScore
    let saveAndNext: (SoulGolfHoleScore) async throws -> Void
    @State private var page = 0
    @State private var draft = SoulGolfHoleScore()
    @State private var saving = false
    @State private var notice = ""
    var body: some View {
        TabView(selection: $page) {
            gps.tag(0)
            sheet("Score", symbol: "pencil") {
                counter("Total strokes", value: Binding(get: { draft.strokes ?? 0 }, set: { draft.strokes = $0 }))
                counter("Putts", value: Binding(get: { draft.putts ?? 0 }, set: { draft.putts = $0 }))
                if let relativeScore { Text(relativeScore > 0 ? "+\(relativeScore)" : "\(relativeScore)").font(.title2).monospacedDigit(); Text("Relative to par").font(.caption2) }
                save
            }.tag(1)
            sheet("Putting", symbol: "flag.fill") {
                Text("Optional putt distances · feet").font(.caption2).foregroundStyle(.secondary)
                ForEach(draft.puttFeet.indices, id: \.self) { i in
                    Stepper(value: Binding(get: { draft.puttFeet[i] }, set: { draft.puttFeet[i] = $0 }), in: 0...300, step: 1) { Text("Putt \(i + 1): \(Int(draft.puttFeet[i])) ft").font(.caption) }
                }
                if draft.puttFeet.count < 10 { Button { draft.puttFeet.append(0) } label: { Label("Add distance", systemImage: "plus") }.buttonStyle(.bordered) }
                save
            }.tag(2)
            sheet("Tee & Fairway", symbol: "figure.golf") {
                if clubs.isEmpty { TextField("Club used", text: $draft.teeClubId).font(.caption) }
                else { Picker("Tee club", selection: $draft.teeClubId) { Text("Choose club").tag(""); ForEach(clubs, id: \.id) { club in Text(club.name).tag(club.id) } } }
                if par == 3 { Text("Fairway: not applicable · par 3").font(.caption) }
                else { Picker("Fairway", selection: Binding(get: { draft.fairway ?? "" }, set: { draft.fairway = $0.isEmpty ? nil : $0 })) { Text("Not recorded").tag(""); Text("Hit").tag("hit"); Text("Missed left").tag("left"); Text("Missed right").tag("right"); Text("Not applicable").tag("na") } }
                save
            }.tag(3)
            sheet("Sand & Penalties", symbol: "exclamationmark.circle") {
                counter("Bunker shots", value: $draft.bunkerShots)
                counter("Penalty strokes", value: $draft.penalties)
                Text("Included in total strokes.").font(.caption2).foregroundStyle(.secondary)
                save
            }.tag(4)
        }.tabViewStyle(.page(indexDisplayMode: .always)).background(Color.black).foregroundStyle(Color(red: 248/255, green: 245/255, blue: 237/255))
            .task(id: "\(roundId ?? "none"):\(hole)") { draft = initial; notice = "" }
    }
    private func sheet<Content: View>(_ title: String, symbol: String, @ViewBuilder content: () -> Content) -> some View {
        ScrollView { VStack(spacing: 9) { Label(title, systemImage: symbol).font(.headline).foregroundStyle(Color(red: 197/255, green: 165/255, blue: 104/255)); Text("Hole \(hole)").font(.caption); if roundAvailable { content() } else { Text("Choose a round on your iPhone.").font(.callout) }; if !notice.isEmpty { Text(notice).font(.caption2) } }.padding(.horizontal, 8).padding(.bottom, 20) }
    }
    private func counter(_ title: String, value: Binding<Int>) -> some View {
        VStack(spacing: 3) { Text(title).font(.caption); HStack { Button { value.wrappedValue = max(0, value.wrappedValue - 1) } label: { Image(systemName: "minus").frame(width: 44, height: 44) }; Text("\(value.wrappedValue)").font(.system(size: 32, weight: .semibold, design: .serif)).monospacedDigit().frame(maxWidth: .infinity); Button { value.wrappedValue = min(30, value.wrappedValue + 1) } label: { Image(systemName: "plus").frame(width: 44, height: 44) } }.buttonStyle(.plain) }
    }
    private var save: some View {
        Button { guard !saving else { return }; saving = true; Task { do { let score = try draft.validated(); notice = ""; try await saveAndNext(score); saving = false; page = 0 } catch { saving = false; notice = "Not saved. Check score and connection." } } } label: { Label(saving ? "Saving…" : "Save Score", systemImage: "checkmark.circle.fill").font(.caption).frame(minHeight: 44) }.buttonStyle(.borderedProminent).tint(Color(red: 0.12, green: 0.39, blue: 0.29)).disabled(!roundAvailable || saving)
    }
}
