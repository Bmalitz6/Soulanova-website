import Foundation
import Security
import CryptoKit

// Reusable verifier only: no WCSession, storage, networking, key generation or app activation.
// Context must come from protected native state, never from the incoming permission/view JSON.
enum SoulGolfDerivedWatchPermission {
    enum Failure: Error { case encoding, pin, certificate, signature, schema, time, context }
    static let year: Int64 = 31_536_000_000
    private static let safeInteger: Int64 = 9_007_199_254_740_991
    struct Signed: Decodable {
        let algorithm, payloadBase64, signatureBase64: String
    }
    enum SourceID: Decodable, Equatable {
        case text(String), number(Int64)
        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if let n = try? c.decode(Int64.self), n >= 0, n <= SoulGolfDerivedWatchPermission.safeInteger { self = .number(n); return }
            if let s = try? c.decode(String.self), !s.isEmpty, s.utf16.count <= 150,
               !s.unicodeScalars.contains(where: { $0.value < 32 }) { self = .text(s); return }
            throw Failure.schema
        }
    }
    struct Selection: Decodable, Equatable {
        let courseId, layoutId: SourceID?
        let holeId, holeNumber, sourceRootHoleIndex: Int64
    }
    struct Limits: Decodable, Equatable {
        let maximumPayloadBytes, maximumChains, maximumPointsPerChain, maximumPoints: Int64
        static let reviewed = Limits(maximumPayloadBytes: 1_048_576, maximumChains: 256, maximumPointsPerChain: 4096, maximumPoints: 16_384)
    }
    struct Permission: Decodable {
        let schemaVersion, purpose, sourceClass, publicId: String
        let memberScope, installationScope, watchInstallationScope, pairingIDSHA256: String
        let transport, roundId: String
        let sequence: Int64
        let selection: Selection
        let issuedAt, validUntil, originalFetchedAt, cacheExpiresAt: Int64
        let sourcePermissionSHA256, acquisitionPolicySHA256, sourceNormalizedSHA256, associationSourceSHA256: String
        let nativeIntegrationCommit, senderNativeIntegrationCommit, receiverNativeIntegrationCommit: String
        let providerUpdateSequence, entitlementSequence: Int64
        let permittedRepresentation: String
        let limits: Limits
        let paidRequestsAuthorized: Int64
        let independentProviderRequests, imageryAllowed, googlePixelsAllowed, serverPersistence, cloudBackupAllowed: Bool
        let noAITransfer, nativeSourceMembershipVerificationRequired, sourceGeometryMutationAllowed, referencesAreNotProviderTargets: Bool
    }
    struct Context {
        let publicId, memberScope, installationScope, watchInstallationScope, pairingIDSHA256, roundId: String
        let sourceNormalizedSHA256, senderNativeIntegrationCommit, receiverNativeIntegrationCommit: String
        let selection: Selection
        let originalFetchedAt, cacheExpiresAt, accessValidUntil, pairAuthorizationUntil: Int64
        let now, lastTrustedTime, minimumSequence, minimumProviderUpdateSequence, minimumEntitlementSequence: Int64
        let pairingActive, revoked, terminated: Bool
    }
    private static let permissionFields = Set("schemaVersion purpose sourceClass publicId memberScope installationScope watchInstallationScope pairingIDSHA256 transport roundId sequence selection issuedAt validUntil originalFetchedAt cacheExpiresAt sourcePermissionSHA256 acquisitionPolicySHA256 sourceNormalizedSHA256 associationSourceSHA256 nativeIntegrationCommit senderNativeIntegrationCommit receiverNativeIntegrationCommit providerUpdateSequence entitlementSequence permittedRepresentation limits paidRequestsAuthorized independentProviderRequests imageryAllowed googlePixelsAllowed serverPersistence cloudBackupAllowed noAITransfer nativeSourceMembershipVerificationRequired sourceGeometryMutationAllowed referencesAreNotProviderTargets".split(separator: " ").map(String.init))
    private static func matches(_ value: String, _ pattern: String) -> Bool { value.range(of: pattern, options: .regularExpression) == value.startIndex..<value.endIndex }
    private static func id(_ value: String) -> Bool { matches(value, "^[-A-Za-z0-9_]{1,150}$") }
    private static func sha(_ value: String) -> Bool { matches(value, "^[a-f0-9]{64}$") }
    private static func commit(_ value: String) -> Bool { matches(value, "^[a-f0-9]{40}$") }
    private static func time(_ value: Int64) -> Bool { value >= 0 && value <= safeInteger }
    static func digest(_ bytes: Data) -> String { SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined() }

    // Keeps envelope size/schema checks available to native loaders without trusting decoded JS.
    static func verify(envelopeData: Data, pinnedCertificateDER: Data, pinnedCertificateSHA256: String, context: Context) throws -> Permission {
        guard envelopeData.count <= 32_768,
              let object = try JSONSerialization.jsonObject(with: envelopeData) as? [String: Any],
              Set(object.keys) == Set(["algorithm", "payloadBase64", "signatureBase64"]) else { throw Failure.encoding }
        let typedEnvelope = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        let signed = try JSONDecoder().decode(Signed.self, from: typedEnvelope)
        return try verify(signed: signed, pinnedCertificateDER: pinnedCertificateDER, pinnedCertificateSHA256: pinnedCertificateSHA256, context: context)
    }
    static func verify(signed: Signed, pinnedCertificateDER: Data, pinnedCertificateSHA256: String, context c: Context) throws -> Permission {
        let validity = try validatePinnedCertificate(pinnedCertificateDER, sha256: pinnedCertificateSHA256, now: c.now)
        let payload = try signedPayload(signed, certificateDER: pinnedCertificateDER)
        guard let obj = try JSONSerialization.jsonObject(with: payload) as? [String: Any], Set(obj.keys) == permissionFields,
              let selection = obj["selection"] as? [String: Any], Set(selection.keys) == Set(["courseId", "layoutId", "holeId", "holeNumber", "sourceRootHoleIndex"]),
              let limits = obj["limits"] as? [String: Any], Set(limits.keys) == Set(["maximumPayloadBytes", "maximumChains", "maximumPointsPerChain", "maximumPoints"]) else { throw Failure.schema }
        let p: Permission
        do { p = try JSONDecoder().decode(Permission.self, from: JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])) } catch { throw Failure.schema }
        guard p.schemaVersion == "soulgolf.derived-watch-permission.v1", p.purpose == "paired-watch-derived-course-view", p.sourceClass == "STRACKA_INTERNAL",
              ["2XS4FGGP", "2FYFPX7Z"].contains(p.publicId), [p.memberScope, p.installationScope, p.watchInstallationScope].allSatisfy(id), matches(p.roundId, "^[-A-Za-z0-9_:]{1,150}$"),
              p.installationScope != p.watchInstallationScope, p.transport == "WatchConnectivity",
              [p.pairingIDSHA256, p.sourcePermissionSHA256, p.acquisitionPolicySHA256, p.sourceNormalizedSHA256, p.associationSourceSHA256].allSatisfy(sha),
              [p.nativeIntegrationCommit, p.senderNativeIntegrationCommit, p.receiverNativeIntegrationCommit].allSatisfy(commit),
              p.selection.holeId > 0, p.selection.holeId <= safeInteger, (1...18).contains(p.selection.holeNumber),
              (0..<50_000).contains(p.selection.sourceRootHoleIndex), p.limits == .reviewed,
              p.permittedRepresentation == "soulgolf.derived-watch-hole-view.v1", p.paidRequestsAuthorized == 0,
              !p.independentProviderRequests, !p.imageryAllowed, !p.googlePixelsAllowed, !p.serverPersistence, !p.cloudBackupAllowed,
              p.noAITransfer, p.nativeSourceMembershipVerificationRequired, !p.sourceGeometryMutationAllowed, p.referencesAreNotProviderTargets else { throw Failure.schema }
        guard [p.issuedAt, p.validUntil, p.originalFetchedAt, p.cacheExpiresAt, p.providerUpdateSequence, p.entitlementSequence, p.sequence].allSatisfy(time),
              p.originalFetchedAt <= safeInteger - year, p.originalFetchedAt <= p.issuedAt, p.cacheExpiresAt == p.originalFetchedAt + year,
              p.validUntil > p.issuedAt, p.validUntil <= p.cacheExpiresAt, p.issuedAt >= validity.notBefore, p.validUntil <= validity.notAfter else { throw Failure.time }
        guard [c.lastTrustedTime, c.minimumSequence, c.minimumProviderUpdateSequence, c.minimumEntitlementSequence, c.originalFetchedAt, c.cacheExpiresAt, c.accessValidUntil, c.pairAuthorizationUntil].allSatisfy(time),
              c.pairingActive, !c.revoked, !c.terminated, c.now >= c.lastTrustedTime, c.now >= p.issuedAt,
              c.now < p.validUntil, c.now < p.cacheExpiresAt, c.now < c.accessValidUntil, c.now < c.pairAuthorizationUntil,
              p.validUntil <= c.accessValidUntil, p.validUntil <= c.pairAuthorizationUntil,
              p.sequence >= c.minimumSequence, p.providerUpdateSequence == c.minimumProviderUpdateSequence, p.entitlementSequence >= c.minimumEntitlementSequence else { throw Failure.context }
        guard p.publicId == c.publicId, p.memberScope == c.memberScope, p.installationScope == c.installationScope,
              p.watchInstallationScope == c.watchInstallationScope, p.pairingIDSHA256 == c.pairingIDSHA256, p.roundId == c.roundId,
              p.sourceNormalizedSHA256 == c.sourceNormalizedSHA256, p.selection == c.selection,
              p.originalFetchedAt == c.originalFetchedAt, p.cacheExpiresAt == c.cacheExpiresAt,
              p.senderNativeIntegrationCommit == c.senderNativeIntegrationCommit, p.receiverNativeIntegrationCommit == c.receiverNativeIntegrationCommit else { throw Failure.context }
        return p
    }

    // Signature-only primitive: caller must independently authenticate certificate and metadata purpose.
    // Shared by the permission and bootstrap verifiers; never authorizes an arbitrary JSON object alone.
    static func signedPayload(_ signed: Signed, certificateDER: Data) throws -> Data {
        guard !certificateDER.isEmpty, certificateDER.count <= 16_384 else { throw Failure.certificate }
        guard signed.algorithm == "ECDSA-SHA256", signed.payloadBase64.utf8.count <= 32_768, signed.signatureBase64.utf8.count <= 512,
              let payload = Data(base64Encoded: signed.payloadBase64), payload.count <= 16_384,
              payload.base64EncodedString() == signed.payloadBase64,
              let signature = Data(base64Encoded: signed.signatureBase64), signature.base64EncodedString() == signed.signatureBase64 else { throw Failure.encoding }
        guard let cert = SecCertificateCreateWithData(nil, certificateDER as CFData), let secKey = SecCertificateCopyKey(cert),
              let external = SecKeyCopyExternalRepresentation(secKey, nil) as Data? else { throw Failure.certificate }
        let publicKey: P256.Signing.PublicKey
        let derSignature: P256.Signing.ECDSASignature
        do { publicKey = try P256.Signing.PublicKey(x963Representation: external); derSignature = try P256.Signing.ECDSASignature(derRepresentation: signature) }
        catch { throw Failure.signature }
        guard publicKey.isValidSignature(derSignature, for: payload) else { throw Failure.signature }
        return payload
    }
    static func validatePinnedCertificate(_ der: Data, sha256 pin: String, now: Int64) throws -> CertificateValidity {
        guard sha(pin), !der.isEmpty, der.count <= 16_384, digest(der) == pin else { throw Failure.pin }
        let validity = try certificateValidity(der)
        guard time(now), now >= validity.notBefore, now < validity.notAfter else { throw Failure.certificate }
        return validity
    }
    static func validateSelection(_ value: Selection) throws {
        guard value.holeId > 0, value.holeId <= safeInteger, (1...18).contains(value.holeNumber),
              (0..<50_000).contains(value.sourceRootHoleIndex) else { throw Failure.schema }
    }

    // Call only with a verified Permission and chain counts computed by the strict native
    // selected-hole decoder. This enforces sizes, not semantic geometry/membership or raster schema.
    static func validatePayloadBounds(_ decodedPayload: Data, chainPointCounts: [Int], permission p: Permission) throws {
        guard p.limits == .reviewed, !p.imageryAllowed, !p.googlePixelsAllowed,
              !decodedPayload.isEmpty, decodedPayload.count <= p.limits.maximumPayloadBytes,
              chainPointCounts.count <= p.limits.maximumChains else { throw Failure.schema }
        var total: Int64 = 0
        for count in chainPointCounts {
            guard count >= 0, count <= p.limits.maximumPointsPerChain else { throw Failure.schema }
            total += Int64(count)
            guard total <= p.limits.maximumPoints else { throw Failure.schema }
        }
    }

    // Minimal bounded DER reader for X.509 validity; Security separately parses the certificate/key.
    // Explicit date checking avoids network/anchor-expiry assumptions in SecTrust evaluation.
    private struct Element { let tag: UInt8; let content: Range<Int> }
    private struct DER {
        let bytes: [UInt8]; let end: Int; var offset: Int
        init(_ bytes: [UInt8], _ range: Range<Int>? = nil) { self.bytes = bytes; offset = range?.lowerBound ?? 0; end = range?.upperBound ?? bytes.count }
        mutating func take(_ expected: UInt8? = nil) throws -> Element {
            guard offset < end else { throw Failure.certificate }
            let tag = bytes[offset]; offset += 1
            guard expected == nil || tag == expected, offset < end else { throw Failure.certificate }
            let first = bytes[offset]; offset += 1
            var length = Int(first)
            if first & 0x80 != 0 {
                let count = Int(first & 0x7f)
                guard count > 0, count <= 3, count <= end - offset, bytes[offset] != 0 else { throw Failure.certificate }
                length = 0
                for _ in 0..<count { length = length * 256 + Int(bytes[offset]); offset += 1 }
                guard length >= 128 else { throw Failure.certificate }
            }
            guard length <= end - offset else { throw Failure.certificate }
            let range = offset..<(offset + length); offset += length
            return Element(tag: tag, content: range)
        }
    }
    struct CertificateValidity { let notBefore, notAfter: Int64 }
    static func certificateValidity(_ der: Data) throws -> CertificateValidity {
        guard !der.isEmpty, der.count <= 16_384 else { throw Failure.certificate }
        let bytes = [UInt8](der); var outer = DER(bytes)
        let root = try outer.take(0x30); guard outer.offset == outer.end else { throw Failure.certificate }
        var cert = DER(bytes, root.content); let tbs = try cert.take(0x30)
        _ = try cert.take(0x30); _ = try cert.take(0x03); guard cert.offset == cert.end else { throw Failure.certificate }
        var body = DER(bytes, tbs.content)
        if body.offset < body.end && bytes[body.offset] == 0xa0 { _ = try body.take(0xa0) }
        _ = try body.take(0x02); _ = try body.take(0x30); _ = try body.take(0x30)
        let v = try body.take(0x30); var validity = DER(bytes, v.content)
        let first = try validity.take(), last = try validity.take(); guard validity.offset == validity.end else { throw Failure.certificate }
        let start = try x509Time(first, bytes), end = try x509Time(last, bytes)
        guard start < end else { throw Failure.certificate }; return CertificateValidity(notBefore: start, notAfter: end)
    }
    private static func x509Time(_ item: Element, _ bytes: [UInt8]) throws -> Int64 {
        let raw = Array(bytes[item.content]), digits = item.tag == 0x17 ? 12 : item.tag == 0x18 ? 14 : 0
        guard digits > 0, raw.count == digits + 1, raw.last == 90, raw.dropLast().allSatisfy({ (48...57).contains($0) }) else { throw Failure.certificate }
        func n(_ from: Int, _ count: Int) -> Int { raw[from..<(from + count)].reduce(0) { $0 * 10 + Int($1 - 48) } }
        let width = item.tag == 0x17 ? 2 : 4, y = n(0, width)
        let year = width == 2 ? (y >= 50 ? 1900 + y : 2000 + y) : y
        let month = n(width, 2), day = n(width + 2, 2), hour = n(width + 4, 2), minute = n(width + 6, 2), second = n(width + 8, 2)
        guard year >= 1, (1...12).contains(month), (1...31).contains(day), (0...23).contains(hour), (0...59).contains(minute), (0...59).contains(second) else { throw Failure.certificate }
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let components = DateComponents(year: year, month: month, day: day, hour: hour, minute: minute, second: second)
        guard let date = calendar.date(from: components) else { throw Failure.certificate }
        let check = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        guard check.year == year, check.month == month, check.day == day, check.hour == hour, check.minute == minute, check.second == second else { throw Failure.certificate }
        return Int64((date.timeIntervalSince1970 * 1000).rounded())
    }
}
