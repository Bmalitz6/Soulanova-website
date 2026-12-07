// Explicit verifier for the existing signed cache-access.v2 decision when it
// is used as V3 source evidence. It verifies the original V2 bytes and returns
// their original schema identity; it never relabels or re-signs the decision.
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { verifyDeviceCachePermission } from './course-device-cache-authority.mjs';
import { verifyDeviceCacheAcquisition } from './course-device-cache-acquisition.mjs';

const HASH = /^[a-f0-9]{64}$/;
const PUBLIC_ID = /^[-A-Za-z0-9_]{1,150}$/;
const V2_KEYS = [
  'schemaVersion','decision','purge','signerKeyId','decisionSequence','publicId','memberScope',
  'installationScope','devicePublicKeyX963SHA256','clientCertificateSHA256','sourcePermissionSHA256',
  'sourceAcquisitionSHA256','bindingRevision','normalizedSHA256','providerUpdateSequence','checkedAt','courseFetchedAt','courseExpiresAt',
  'providerStatusActive','providerStatusRevision','memberActive','accountActive','deviceActive',
  'memberEntitlementRevision','validUntil','renewal','providerRequests','serverCoursePayloadPersistence',
];
const fail = code => Object.assign(new Error(code), { code });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function strictBase64(value, max) {
  if (typeof value !== 'string' || value.length > max) throw fail('CACHE_V2_ENVELOPE_INVALID');
  const bytes = Buffer.from(value, 'base64');
  if (!bytes.length || bytes.toString('base64') !== value) throw fail('CACHE_V2_ENVELOPE_INVALID');
  return bytes;
}
function accessKey(pin) {
  if (!pin || !HASH.test(pin.keyId || '') || typeof pin.publicKeySPKIBase64 !== 'string') throw fail('CACHE_V2_SIGNER_PIN_INVALID');
  const der = strictBase64(pin.publicKeySPKIBase64, 1024);
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || sha(der) !== pin.keyId) {
    throw fail('CACHE_V2_SIGNER_PIN_INVALID');
  }
  return { key, keyId: pin.keyId };
}

/**
 * Verify the exact signed V2 course permission, acquisition and current
 * access decision, then bind them to server-authoritative V3 context.
 * `accessSignerPins` must come from the reviewed Development pin set already
 * trusted by the native V2 verifier, never from request data.
 */
export function verifyV2CourseSourceForWatchV3({
  signedPermission, signedAcquisition, signedAccessV2, sourceCA,
  accessSignerPins, trustedContext, now = Date.now(),
} = {}) {
  if (!Buffer.isBuffer(sourceCA) || !Array.isArray(accessSignerPins) || accessSignerPins.length < 1 ||
      accessSignerPins.length > 4 || !trustedContext || !Number.isSafeInteger(now)) throw fail('CACHE_V2_TRUST_INPUT_REQUIRED');

  let permission, acquisition;
  try {
    permission = verifyDeviceCachePermission(signedPermission, sourceCA);
    acquisition = verifyDeviceCacheAcquisition(signedAcquisition, sourceCA);
  } catch { throw fail('CACHE_SOURCE_SIGNATURE_INVALID'); }
  const c = trustedContext;
  const permissionHash = permission.signedEnvelopeSHA256;
  const acquisitionBytes = strictBase64(signedAcquisition.payloadBase64, 32768);
  const acquisitionHash = sha(acquisitionBytes);
  const fetchedAt = acquisition.fetchedAt;
  const expiresAt = acquisition.expiresAt;
  if (!PUBLIC_ID.test(c.publicId || '') || permission.schemaVersion !== 'soulgolf.device-course-cache-permission.v1' ||
      permission.sourceClass !== 'STRACKA_INTERNAL' || permission.endpoint !== '/courses/getCourseGroupDetail' ||
      permission.publicId !== c.publicId ||
      permission.memberScope !== c.memberScope || permission.installationScope !== c.phoneInstallationScope ||
      permission.devicePersistence !== true || permission.serverPersistence !== false ||
      permission.maximumRetentionMs !== 365 * 24 * 60 * 60 * 1000 || permissionHash !== c.sourcePermissionSHA256 ||
      acquisition.schemaVersion !== 'soulgolf.course-device-cache-acquisition.v1' ||
      acquisition.publicId !== c.publicId || acquisition.memberScope !== c.memberScope ||
      acquisition.installationScope !== c.phoneInstallationScope || acquisition.permissionSHA256 !== permissionHash ||
      acquisition.normalizedSHA256 !== c.sourceNormalizedSHA256 || fetchedAt !== c.sourceFetchedAt ||
      expiresAt !== c.sourceExpiresAt || expiresAt !== fetchedAt + 365 * 24 * 60 * 60 * 1000 ||
      acquisition.providerUpdateSequence !== c.providerUpdateSequence || expiresAt <= now || fetchedAt > now) {
    throw fail('CACHE_SOURCE_BINDING_MISMATCH');
  }

  if (!signedAccessV2 || Object.keys(signedAccessV2).sort().join(',') !== 'algorithm,payloadBase64,signatureBase64' ||
      signedAccessV2.algorithm !== 'ECDSA-SHA256') throw fail('CACHE_V2_ACCESS_ENVELOPE_INVALID');
  const bytes = strictBase64(signedAccessV2.payloadBase64, 32768);
  const signature = strictBase64(signedAccessV2.signatureBase64, 512);
  let decision;
  try { decision = JSON.parse(bytes.toString('utf8')); } catch { throw fail('CACHE_V2_ACCESS_PAYLOAD_INVALID'); }
  if (!decision || Object.keys(decision).sort().join(',') !== [...V2_KEYS].sort().join(',') ||
      !Buffer.from(JSON.stringify(decision), 'utf8').equals(bytes)) throw fail('CACHE_V2_ACCESS_PAYLOAD_INVALID');

  let verifiedBy = null;
  for (const candidate of accessSignerPins) {
    try {
      const pin = accessKey(candidate);
      if (decision.signerKeyId !== pin.keyId) continue;
      if (verifySignature('sha256', bytes, pin.key, signature)) { verifiedBy = pin; break; }
    } catch { /* Invalid pin entries are ignored; no matching trusted key fails below. */ }
  }
  if (!verifiedBy) throw fail('CACHE_V2_ACCESS_SIGNATURE_INVALID');

  if (decision.schemaVersion !== 'soulgolf.course-cache-access.v2' || decision.decision !== 'allow' || decision.purge !== false ||
      decision.publicId !== c.publicId || decision.memberScope !== c.memberScope ||
      decision.installationScope !== c.phoneInstallationScope || decision.sourcePermissionSHA256 !== permissionHash ||
      decision.sourceAcquisitionSHA256 !== acquisitionHash ||
      !Number.isSafeInteger(decision.bindingRevision) || decision.bindingRevision < 1 ||
      decision.normalizedSHA256 !== c.sourceNormalizedSHA256 || decision.devicePublicKeyX963SHA256 !== c.phonePublicKeyX963SHA256 ||
      decision.clientCertificateSHA256 !== c.phoneCertificateSHA256 || decision.providerUpdateSequence !== c.providerUpdateSequence ||
      decision.courseFetchedAt !== fetchedAt || decision.courseExpiresAt !== expiresAt ||
      decision.providerStatusActive !== true || c.providerActive !== true || decision.memberActive !== true ||
      decision.accountActive !== true || decision.deviceActive !== true ||
      decision.memberEntitlementRevision !== c.entitlementRevision ||
      decision.providerStatusRevision !== c.providerUpdateRevision ||
      !Number.isSafeInteger(decision.decisionSequence) || decision.decisionSequence < 1 ||
      !Number.isSafeInteger(decision.providerStatusRevision) || decision.providerStatusRevision < 0 ||
      !Number.isSafeInteger(decision.checkedAt) || decision.checkedAt > now ||
      !Number.isSafeInteger(decision.validUntil) || decision.validUntil <= now || decision.validUntil <= decision.checkedAt ||
      decision.validUntil > Math.min(expiresAt, c.entitlementAccessUntil, c.pairValidUntil, c.roundValidUntil,
        Date.parse(c.phoneEnrollmentExpiresAt), Date.parse(c.phoneCertificateExpiresAt)) ||
      decision.renewal !== 'on-authenticated-foreground-or-online-refresh' || decision.providerRequests !== 0 ||
      decision.serverCoursePayloadPersistence !== false) throw fail('CACHE_V2_ACCESS_BINDING_MISMATCH');

  // Return the V2 schema explicitly. The V3 issuer must bind these fields and
  // this digest into its challenge/authorization; it must not cast this value
  // to the unrelated cache-access.v1 type.
  return Object.freeze({
    cryptographicallyVerified: true,
    providerId: 'STRACKA_GI',
    publicId: c.publicId,
    memberScope: c.memberScope,
    installationScope: c.phoneInstallationScope,
    sourcePermissionSHA256: permissionHash,
    sourceAcquisitionSHA256: acquisitionHash,
    sourceNormalizedSHA256: acquisition.normalizedSHA256,
    sourceFetchedAt: fetchedAt,
    sourceExpiresAt: expiresAt,
    sourceAccessSchemaVersion: decision.schemaVersion,
    sourceAccessSHA256: sha(bytes),
    sourceAccessSignerKeyId: verifiedBy.keyId,
    sourceAccessValidUntil: decision.validUntil,
    providerUpdateSequence: acquisition.providerUpdateSequence,
    maximumAccessValidUntil: decision.validUntil,
  });
}
