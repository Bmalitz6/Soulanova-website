// Request-scoped provider-dispatch permission. The signed, server-held course
// policy remains the source of course, licensing, price and spending authority;
// this envelope adds the authenticated member/device/entitlement bindings for
// the individual request. It contains metadata only and always forbids Watch
// transfer (Watch authorization is a separate protocol).
import { signedMetadata, verifySignedMetadata } from './development-enrollment-v2.mjs';
import { completeCoursePolicyFailures, sha256 } from './complete-course-policy.mjs';

export const REQUEST_TIME_COURSE_PERMISSION_SCHEMA = 'soulgolf.complete-course-request-permission.v1';
const SHA = /^[a-f0-9]{64}$/;
const ID = /^[-A-Za-z0-9_]{1,150}$/;
const KEYS = Object.freeze([
  'schemaVersion','environment','publicId','endpoint','coursePolicySHA256','requestId',
  'memberScope','installationScope','enrollmentId','clientCertificateSHA256','publicKeyX963SHA256',
  'entitlementRevision','providerUpdateRevision','sourceClass','associationSourceSHA256',
  'nativeIntegrationCommit','ownerApprovalEvidenceRef','licenseEvidenceRef','issuedAt','expiresAt',
  'maximumRequests','maximumCredits','noRetry','watchTransfer','serverPersistence','devicePersistence',
].sort());

function assertPermissionContext({ coursePolicy, coursePolicySHA256, requestId, binding,
  activeEnrollment, peerCertificateSHA256, now }) {
  if (!coursePolicy || completeCoursePolicyFailures(coursePolicy, now).length ||
      !SHA.test(coursePolicySHA256 ?? '') || !ID.test(requestId ?? '') ||
      binding?.authorized !== true || binding.memberScope !== coursePolicy.binding.memberScope ||
      binding.installationScope !== coursePolicy.binding.installationScope ||
      binding.grantId !== coursePolicy.binding.grantScope ||
      !Number.isSafeInteger(binding.expiresAt) || binding.expiresAt <= now ||
      !activeEnrollment || activeEnrollment.memberScope !== binding.memberScope ||
      activeEnrollment.installationScope !== binding.installationScope ||
      activeEnrollment.enrollmentId !== coursePolicy.enrollmentId ||
      !SHA.test(activeEnrollment.clientCertificateSHA256 ?? '') ||
      !SHA.test(peerCertificateSHA256 ?? '') || activeEnrollment.clientCertificateSHA256 !== peerCertificateSHA256 ||
      !SHA.test(activeEnrollment.publicKeyX963SHA256 ?? '') ||
      !Number.isSafeInteger(activeEnrollment.validUntil) || activeEnrollment.validUntil <= now ||
      !Number.isSafeInteger(activeEnrollment.entitlementUntil) || activeEnrollment.entitlementUntil <= now ||
      !Number.isSafeInteger(activeEnrollment.entitlementRevision) || activeEnrollment.entitlementRevision < 1 ||
      !Number.isSafeInteger(activeEnrollment.providerUpdateRevision) || activeEnrollment.providerUpdateRevision < 1 ||
      !Number.isSafeInteger(now)) throw Error('REQUEST_TIME_COURSE_PERMISSION_CONTEXT_INVALID');
  return coursePolicy;
}

export function issueRequestTimeCoursePermission({ coursePolicy, coursePolicySHA256, requestId,
  binding, activeEnrollment, peerCertificateSHA256, signingKey, now = Date.now() } = {}) {
  const p = assertPermissionContext({ coursePolicy, coursePolicySHA256, requestId, binding, activeEnrollment, peerCertificateSHA256, now });
  if (!Buffer.isBuffer(signingKey) || signingKey.length < 32) throw Error('REQUEST_TIME_COURSE_PERMISSION_SIGNER_UNAVAILABLE');
  const expiresAt = Math.min(p.expiresAt, p.displayUntil, p.licenseUntil, p.hostUntil,
    p.enrollmentExpiresAt, binding.expiresAt, activeEnrollment.validUntil,
    activeEnrollment.entitlementUntil, now + 5 * 60_000);
  if (expiresAt <= now) throw Error('REQUEST_TIME_COURSE_PERMISSION_EXPIRED');
  const payload = {
    schemaVersion: REQUEST_TIME_COURSE_PERMISSION_SCHEMA,
    environment: 'development', publicId: p.publicId, endpoint: p.endpoint,
    coursePolicySHA256, requestId,
    memberScope: binding.memberScope, installationScope: binding.installationScope,
    enrollmentId: activeEnrollment.enrollmentId,
    clientCertificateSHA256: activeEnrollment.clientCertificateSHA256,
    publicKeyX963SHA256: activeEnrollment.publicKeyX963SHA256,
    entitlementRevision: activeEnrollment.entitlementRevision,
    providerUpdateRevision: activeEnrollment.providerUpdateRevision,
    sourceClass: p.sourceClass, associationSourceSHA256: p.review.associationSourceSHA256,
    nativeIntegrationCommit: p.review.nativeIntegrationCommit,
    ownerApprovalEvidenceRef: p.ownerSpendingApproval.evidenceRef,
    licenseEvidenceRef: p.licenseEvidenceRef,
    issuedAt: now, expiresAt, maximumRequests: 1,
    maximumCredits: p.maximumCredits, noRetry: true,
    watchTransfer: false, serverPersistence: false, devicePersistence: false,
  };
  const signedPermission = signedMetadata(payload, signingKey);
  if (Buffer.from(signedPermission.payloadBase64, 'base64').toString('utf8') !== JSON.stringify(payload))
    throw Error('REQUEST_TIME_COURSE_PERMISSION_SIGNING_FAILED');
  return Object.freeze({ signedPermission, payload: Object.freeze(payload),
    permissionSHA256: sha256(Buffer.from(signedPermission.payloadBase64, 'base64')) });
}

export function verifyRequestTimeCoursePermission(signedPermission, { pinnedCA, expected = {}, now = Date.now() } = {}) {
  if (!Buffer.isBuffer(pinnedCA)) throw Error('REQUEST_TIME_COURSE_PERMISSION_TRUST_ANCHOR_REQUIRED');
  const p = verifySignedMetadata(signedPermission, pinnedCA, 8192);
  if (JSON.stringify(Object.keys(p).sort()) !== JSON.stringify(KEYS) ||
      p.schemaVersion !== REQUEST_TIME_COURSE_PERMISSION_SCHEMA || p.environment !== 'development' ||
      p.endpoint !== '/courses/getCourseGroupDetail' || p.sourceClass !== 'STRACKA_INTERNAL' ||
      !ID.test(p.publicId ?? '') || !ID.test(p.requestId ?? '') ||
      !SHA.test(p.coursePolicySHA256 ?? '') || !ID.test(p.memberScope ?? '') || !ID.test(p.installationScope ?? '') ||
      !/^DEV-[a-f0-9]{64}$/.test(p.enrollmentId ?? '') || !SHA.test(p.clientCertificateSHA256 ?? '') ||
      !SHA.test(p.publicKeyX963SHA256 ?? '') || !Number.isSafeInteger(p.entitlementRevision) || p.entitlementRevision < 1 ||
      !Number.isSafeInteger(p.providerUpdateRevision) || p.providerUpdateRevision < 1 ||
      !SHA.test(p.associationSourceSHA256 ?? '') || !/^[a-f0-9]{40}$/.test(p.nativeIntegrationCommit ?? '') ||
      !ID.test(p.ownerApprovalEvidenceRef ?? '') || !ID.test(p.licenseEvidenceRef ?? '') ||
      !Number.isSafeInteger(p.issuedAt) || p.issuedAt > now || !Number.isSafeInteger(p.expiresAt) ||
      p.expiresAt <= now || p.expiresAt - p.issuedAt > 5 * 60_000 || p.maximumRequests !== 1 ||
      !Number.isInteger(p.maximumCredits) || p.maximumCredits < 1 || p.maximumCredits > 3 ||
      p.noRetry !== true || p.watchTransfer !== false || p.serverPersistence !== false || p.devicePersistence !== false)
    throw Error('REQUEST_TIME_COURSE_PERMISSION_INVALID');
  for (const [key, value] of Object.entries(expected)) if (value !== undefined && p[key] !== value)
    throw Error('REQUEST_TIME_COURSE_PERMISSION_BINDING_MISMATCH');
  return p;
}
