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

print("PASS read-only round storage")
