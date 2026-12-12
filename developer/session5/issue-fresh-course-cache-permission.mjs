// Initial device-cache permission created as part of an already-authorized
// course response. This permits a first course to bootstrap a new member's
// cache; it never requires a previous cache record and never grants Watch
// transfer. Provider retrieval remains controlled by the signed course policy.
import { signDeviceCachePermission, DEVICE_CACHE_YEAR_MS } from './course-device-cache-authority.mjs';

const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const scope = value => typeof value === 'string' && /^[-A-Za-z0-9_]{1,150}$/.test(value);

export const FRESH_COURSE_CACHE_PERMISSION_ISSUER = 'soulgolf.fresh-course-cache-permission.v1';

export function issueFreshCourseCachePermission({ coursePolicy, coursePolicySHA256,
  enrollmentExpiresAt, memberScope, installationScope, trustedAssociationSourceSHA256,
  trustedNativeIntegrationCommit, signingKey, now = Date.now() } = {}) {
  const p = coursePolicy;
  if (p?.schemaVersion !== 'soulgolf.complete-course-policy.v1' ||
      p.endpoint !== '/courses/getCourseGroupDetail' || p.sourceClass !== 'STRACKA_INTERNAL' ||
      p.serverPersistence !== false || p.devicePersistence !== false || p.capabilities?.watchTransfer !== false ||
      !scope(p.publicId) || !scope(p.binding?.memberScope) || !scope(p.binding?.installationScope) ||
      !scope(memberScope) || !scope(installationScope) || memberScope !== p.binding.memberScope ||
      installationScope !== p.binding.installationScope ||
      !sha(coursePolicySHA256) || !sha(p.review?.associationSourceSHA256) ||
      !commit(p.review?.nativeIntegrationCommit) || !Number.isSafeInteger(p.approvedAt) ||
      trustedAssociationSourceSHA256 !== p.review.associationSourceSHA256 ||
      trustedNativeIntegrationCommit !== p.review.nativeIntegrationCommit ||
      !Number.isSafeInteger(p.expiresAt) || !Number.isSafeInteger(enrollmentExpiresAt) ||
      p.enrollmentExpiresAt !== enrollmentExpiresAt ||
      !Number.isSafeInteger(now) || now < p.approvedAt || now >= p.expiresAt || now >= enrollmentExpiresAt ||
      !Buffer.isBuffer(signingKey) || signingKey.length < 32 ||
      p.maximumRequests !== 1 || !Number.isInteger(p.maximumCredits) || p.maximumCredits < 1 || p.maximumCredits > 3 ||
      p.ownerSpendingApproval?.approved !== true || p.ownerSpendingApproval?.maximumRequests !== 1 ||
      p.ownerSpendingApproval?.maximumCredits !== p.maximumCredits) {
    throw Error('FRESH_COURSE_CACHE_AUTHORITY_INVALID');
  }
  const requestNotAfter = Math.min(p.expiresAt, enrollmentExpiresAt, now + 30 * 60_000);
  if (requestNotAfter <= now) throw Error('FRESH_COURSE_CACHE_AUTHORITY_EXPIRED');
  const input = {
    publicId: p.publicId,
    memberScope: p.binding.memberScope,
    installationScope: p.binding.installationScope,
    acquisitionPolicySHA256: coursePolicySHA256,
    associationSourceSHA256: p.review.associationSourceSHA256,
    nativeIntegrationCommit: p.review.nativeIntegrationCommit,
    watchTransfer: false,
    issuedAt: now,
    // The permission is issued before dispatch. This makes the later provider
    // request timestamp fall inside its <=30-minute signed acquisition window.
    requestNotBefore: now,
    requestNotAfter,
  };
  const signedPermission = signDeviceCachePermission(input, signingKey);
  if (signedPermission?.payloadBase64 === undefined) throw Error('FRESH_COURSE_CACHE_PERMISSION_SIGNING_FAILED');
  return Object.freeze({ signedPermission, cachePolicy: Object.freeze({
    maximumRetentionMs: DEVICE_CACHE_YEAR_MS,
    retentionStartsAt: 'provider-response-fetchedAt',
    requiresPriorCache: false,
    serverPersistence: false,
    watchTransfer: false,
  }) });
}
