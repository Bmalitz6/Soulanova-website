import Foundation

let base = FileManager.default.temporaryDirectory.appendingPathComponent("soulgolf-readonly-\(UUID().uuidString)", isDirectory: true)
try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: base) }

let missing = base.appendingPathComponent("missing-rounds", isDirectory: true)
do {
    _ = try SoulGolfWatchVault(directory: missing, service: "com.soulanova.test.readonly.missing", prepareStorage: false)
    fatalError("Read-only vault unexpectedly accepted a missing directory.")
} catch {
    guard !FileManager.default.fileExists(atPath: missing.path) else { fatalError("Read-only vault created its missing directory.") }
}

let existing = base.appendingPathComponent("existing-rounds", isDirectory: true)
try FileManager.default.createDirectory(at: existing, withIntermediateDirectories: true)
let vault = try SoulGolfWatchVault(directory: existing, service: "com.soulanova.test.readonly.existing", prepareStorage: false)
let key = SoulGolfWatchVault.subject(["test-round"])
guard try vault.get(key) == nil else { fatalError("Missing read-only record should remain absent.") }
let files = try FileManager.default.contentsOfDirectory(atPath: existing.path)
guard files.isEmpty else { fatalError("Read-only lookup created a record or key file.") }

let journalDirectory = base.appendingPathComponent("existing-journal", isDirectory: true)
try FileManager.default.createDirectory(at: journalDirectory, withIntermediateDirectories: true)
let journal = try SoulGolfRoundJournal(directory: journalDirectory, keychainService: "com.soulanova.test.readonly.journal", readOnly: true)
guard try journal.read(roundId: "round-2XS4FGGP-1795550000000-readonly").isEmpty else { fatalError("Read-only journal lookup changed or invented events.") }
guard try FileManager.default.contentsOfDirectory(atPath: journalDirectory.path).isEmpty else { fatalError("Read-only journal lookup wrote a file.") }

let genericCourseEvent = SoulGolfRoundEvent(schemaVersion: 1, id: UUID().uuidString, roundId: "round-provider-course-20261207", publicId: "UNSEEN-PROVIDER-COURSE-42", sequence: 1, kind: .score, hole: 10, strokes: 5, putts: 2, puttFeet: [], teeClubId: "", fairway: nil, bunkerShots: 1, penalties: 1, occurredAt: 1_796_688_000_000)
try genericCourseEvent.validate()
let invalidCourseEvent = SoulGolfRoundEvent(schemaVersion: 1, id: UUID().uuidString, roundId: "round-provider-course-20261207", publicId: "course/invalid", sequence: 2, kind: .score, hole: 11, strokes: 4, putts: 2, puttFeet: [], teeClubId: "", fairway: nil, bunkerShots: 0, penalties: 0, occurredAt: 1_796_688_000_001)
do { try invalidCourseEvent.validate(); fatalError("Malformed provider course identity unexpectedly passed score-event validation.") } catch SoulGolfRoundEvent.Failure.invalid { }

print("PASS read-only round storage and provider-neutral score-event validation")
