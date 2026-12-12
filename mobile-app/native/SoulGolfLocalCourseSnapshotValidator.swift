import Foundation

/// Runtime gate policy for the local cache validator. Local cache inspection is
/// a phone-only operation and must not inherit the Watch delivery or provider
/// acquisition switches. Delivery has its own independent gate.
enum SoulGolfLocalSnapshotGatePolicy {
    static let developmentProject = "rhkaerduobytsmezllpe"
    static let developmentSignerEnvironment = "development-owner-field-test"

    static func permitsOwnerLocalValidation(
        ownerFieldBuild: Bool,
        localValidationEnabled: Bool,
        projectRef: String?,
        signerEnvironment: String?,
        configuredOwner: String?,
        member: String?
    ) -> Bool {
        ownerFieldBuild && localValidationEnabled &&
        projectRef == developmentProject &&
        signerEnvironment == developmentSignerEnvironment &&
        !configuredOwner.isNilOrEmpty && member == configuredOwner
    }

    static func permitsCacheRead(
        ownerFieldBuild: Bool,
        localValidationEnabled: Bool,
        projectRef: String?,
        signerEnvironment: String?,
        configuredOwner: String?,
        member: String?,
        ownerDiagnosticReadOnly: Bool,
        directWatchV3Enabled: Bool,
        profileRenewalEnabled: Bool = false
    ) -> Bool {
        guard ownerFieldBuild,
              projectRef == developmentProject,
              signerEnvironment == developmentSignerEnvironment,
              !configuredOwner.isNilOrEmpty,
              member == configuredOwner else { return false }
        return ownerDiagnosticReadOnly ? localValidationEnabled : (directWatchV3Enabled || profileRenewalEnabled)
    }

    static func permitsWatchDelivery(
        ownerFieldBuild: Bool,
        projectRef: String?,
        signerEnvironment: String?,
        configuredOwner: String?,
        member: String?,
        directWatchV3Enabled: Bool
    ) -> Bool {
        ownerFieldBuild && directWatchV3Enabled &&
        projectRef == developmentProject &&
        signerEnvironment == developmentSignerEnvironment &&
        !configuredOwner.isNilOrEmpty && member == configuredOwner
    }
}

private extension Optional where Wrapped == String {
    var isNilOrEmpty: Bool { self?.isEmpty ?? true }
}

/// Local, phone-only validation of an already encrypted and signed course
/// cache. This type has no device-transport dependency.
///
/// Callers must first obtain `Read` through `restoreCloud`, which verifies the
/// signed source permission, acquisition record, pinned access decision,
/// device/member binding, monotonic cache state, and cache expiry. This layer
/// then verifies the profile binding and runs the same strict V3 course/tee
/// schema builder used by Watch delivery.
enum SoulGolfLocalCourseSnapshotValidator {
    enum Failure: Error { case memberBinding, installationBinding, certificateBinding, accessExpired, cacheUnavailable }

    private static func validate(
        read: SoulGolfDeviceCourseCache.Read,
        memberScope: String,
        installationScope: String,
        phonePublicKeySHA256: String,
        clientCertificateSHA256: String,
        courseId: String,
        teeId: String,
        now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)
    ) throws -> SoulGolfDirectCacheWatchV3.Snapshot {
        guard read.record.memberScope == memberScope else { throw Failure.memberBinding }
        guard read.record.installationScope == installationScope else { throw Failure.installationBinding }
        guard read.record.publicId == "2XS4FGGP",
              let access = read.signedAccessDecision,
              let bytes = Data(base64Encoded: access.payloadBase64),
              let decision = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              decision["devicePublicKeyX963SHA256"] as? String == phonePublicKeySHA256,
              decision["clientCertificateSHA256"] as? String == clientCertificateSHA256
        else { throw Failure.certificateBinding }
        guard read.accessValidUntil > now else { throw Failure.accessExpired }
        return try SoulGolfDirectCacheWatchV3.snapshot(read: read, courseId: courseId, teeId: teeId)
    }

    /// Restores from the native encrypted cache and validates the resulting
    /// actual signed cache record. `restoreCloud` performs all cryptographic
    /// and expiry checks before this method sees the course bytes.
    static func restoreAndValidate(
        cache: SoulGolfDeviceCourseCache,
        pinnedSigners: [SoulGolfDeviceCourseCache.CloudSignerPin],
        memberScope: String,
        installationScope: String,
        phonePublicKeySHA256: String,
        clientCertificateSHA256: String,
        courseId: String,
        teeId: String,
        now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)
    ) throws -> SoulGolfDirectCacheWatchV3.Snapshot {
        guard let read = try cache.restoreCloud(
            publicId: "2XS4FGGP",
            pinnedSigners: pinnedSigners,
            devicePublicKeyX963SHA256: phonePublicKeySHA256,
            clientCertificateSHA256: clientCertificateSHA256
        ) else { throw SoulGolfDeviceCourseCache.Failure.suspended }
        return try validate(read: read, memberScope: memberScope, installationScope: installationScope,
                            phonePublicKeySHA256: phonePublicKeySHA256,
                            clientCertificateSHA256: clientCertificateSHA256,
                            courseId: courseId, teeId: teeId, now: now)
    }

    /// Owner-only structural inspection uses the identical signed/encrypted
    /// restore and device-binding checks as normal validation, but returns the
    /// verified source rows even when a later 18-hole association predicate
    /// fails. `ownerDiagnosticReadOnly` prevents expiry/invalid-selection
    /// cleanup from mutating retained cache records during diagnosis.
    static func restoreReadOnlyForOwnerDiagnostic(
        cache: SoulGolfDeviceCourseCache,
        pinnedSigners: [SoulGolfDeviceCourseCache.CloudSignerPin],
        memberScope: String,
        installationScope: String,
        phonePublicKeySHA256: String,
        clientCertificateSHA256: String,
        now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)
    ) throws -> SoulGolfDeviceCourseCache.Read {
        guard let read = try cache.restoreCloud(
            publicId: "2XS4FGGP",
            pinnedSigners: pinnedSigners,
            devicePublicKeyX963SHA256: phonePublicKeySHA256,
            clientCertificateSHA256: clientCertificateSHA256,
            ownerDiagnosticReadOnly: true
        ) else { throw Failure.cacheUnavailable }
        guard read.record.memberScope == memberScope else { throw Failure.memberBinding }
        guard read.record.installationScope == installationScope else { throw Failure.installationBinding }
        guard read.record.publicId == "2XS4FGGP",
              let access = read.signedAccessDecision,
              let bytes = Data(base64Encoded: access.payloadBase64),
              let decision = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              decision["devicePublicKeyX963SHA256"] as? String == phonePublicKeySHA256,
              decision["clientCertificateSHA256"] as? String == clientCertificateSHA256
        else { throw Failure.certificateBinding }
        guard read.accessValidUntil > now else { throw Failure.accessExpired }
        return read
    }
}
