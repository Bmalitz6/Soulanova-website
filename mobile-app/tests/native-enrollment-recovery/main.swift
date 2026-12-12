import Foundation

let member = "71b11ff0-98a1-4150-8635-af480f17a307"
let publicKey = String(repeating: "a", count: 64)
let certificate = String(repeating: "b", count: 64)
let enrollment = "DEV-" + String(repeating: "c", count: 64)
let installation = "GPS-" + String(publicKey.prefix(32))

precondition(SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(
    status: 410, code: "DEVICE_ENROLLMENT_REVOKED", project: "rhkaerduobytsmezllpe", member: member))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(
    status: 410, code: "PROFILE_SIGNATURE_VERIFICATION_FAILED", project: "rhkaerduobytsmezllpe", member: member))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(
    status: 503, code: "DEVICE_ENROLLMENT_REVOKED", project: "rhkaerduobytsmezllpe", member: member))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(
    status: 410, code: "DEVICE_ENROLLMENT_REVOKED", project: "production", member: member))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(
    status: 410, code: "DEVICE_ENROLLMENT_REVOKED", project: "rhkaerduobytsmezllpe", member: "not-a-member"))

precondition(SoulGolfRevokedEnrollmentRecoveryPolicy.matchesIdentity(
    member: member, enrollmentId: enrollment, installation: installation,
    publicKeySHA256: publicKey, certificateSHA256: certificate))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.matchesIdentity(
    member: member, enrollmentId: enrollment, installation: "GPS-" + String(repeating: "d", count: 32),
    publicKeySHA256: publicKey, certificateSHA256: certificate))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.matchesIdentity(
    member: member, enrollmentId: enrollment, installation: installation,
    publicKeySHA256: String(repeating: "A", count: 64), certificateSHA256: certificate))
precondition(!SoulGolfRevokedEnrollmentRecoveryPolicy.matchesIdentity(
    member: member, enrollmentId: "invalid", installation: installation,
    publicKeySHA256: publicKey, certificateSHA256: certificate))

print("PASS native revoked-enrollment admission and exact identity scope")
