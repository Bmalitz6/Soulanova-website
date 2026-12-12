import { createHash, verify, X509Certificate } from 'node:crypto';

export const DETACHED_SOURCE_REVIEW_SCHEMA = 'soulgolf.detached-source-review.v1';
export const DETACHED_SOURCE_REVIEW_SIGNATURE_SCHEMA = 'soulanova.development.native-review-signature.v1';
export const DETACHED_SOURCE_REVIEW_PURPOSE = 'development-static-source-and-archive-review';
export const DEVELOPMENT_REVIEW_SIGNER_KEY_ID = 'soulanova-development-native-review-v1';
export const DEVELOPMENT_REVIEW_SIGNER_CERT_SHA256 = 'd1e61dfcb9852dffea837f5841e1de8d6b9f7b246890d6518bcfa8343c46a884';
export const DETACHED_REVIEW_SIGNATURE_DOMAIN = 'soulanova.development.native-review-signature.v1\n';

const SHA256 = /^[a-f0-9]{64}$/;
const GIT_OBJECT = /^[a-f0-9]{40}$/;
const NON_AUTHORIZATION_KEYS = Object.freeze([
  'acquisitionCapabilityIssued',
  'providerSpendingAuthorized',
  'providerRequestAuthorized',
  'listenerStartAuthorized',
  'watchTransferAuthorized',
  'deploymentAuthorized',
  'productionChangeAuthorized',
]);
const PAYLOAD_KEYS = Object.freeze([
  'schemaVersion', 'purpose', 'reviewedAt', 'reviewStatus', 'sourceTree', 'archive',
  'reviewedFiles', 'limitations', 'nonAuthorizations',
]);
const SOURCE_KEYS = Object.freeze(['sourceCommit', 'gitTree']);
const ARCHIVE_KEYS = Object.freeze([
  'archiveTreeSHA256', 'featureManifestSHA256', 'hermesSHA256',
  'appBundleId', 'appBuild', 'watchBundleId', 'watchBuild', 'teamIdentifier',
]);
const FILE_KEYS = Object.freeze(['path', 'sha256']);
const SIGNATURE_KEYS = Object.freeze([
  'schemaVersion', 'algorithm', 'signatureEncoding', 'signerKeyId',
  'signerCertificateSHA256', 'certificateDERBase64', 'payloadSHA256', 'signatureBase64',
]);

const fail = code => { throw new Error(code); };
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
const utf8Compare = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

/** Canonical JSON v1: UTF-8, recursively sorted object keys, ordered arrays,
 * JSON string escaping, and safe integer numbers only. */
export function canonicalDetachedReviewJSON(value) {
  const encode = item => {
    if (item === null) return 'null';
    if (typeof item === 'string') return JSON.stringify(item);
    if (typeof item === 'boolean') return item ? 'true' : 'false';
    if (typeof item === 'number') {
      if (!Number.isSafeInteger(item) || Object.is(item, -0)) fail('REVIEW_CANONICAL_NUMBER_INVALID');
      return String(item);
    }
    if (Array.isArray(item)) return `[${item.map(encode).join(',')}]`;
    if (typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype) {
      const keys = Object.keys(item).sort(utf8Compare);
      return `{${keys.map(key => `${JSON.stringify(key)}:${encode(item[key])}`).join(',')}}`;
    }
    return fail('REVIEW_CANONICAL_VALUE_INVALID');
  };
  return Buffer.from(encode(value), 'utf8');
}

function validatePayload(payload) {
  if (!exactKeys(payload, PAYLOAD_KEYS) || payload.schemaVersion !== DETACHED_SOURCE_REVIEW_SCHEMA ||
      payload.purpose !== DETACHED_SOURCE_REVIEW_PURPOSE ||
      !Number.isSafeInteger(payload.reviewedAt) || payload.reviewedAt < 0 ||
      !['PASS_STATIC_REVIEW', 'PASS_STATIC_REVIEW_WITH_LIMITS'].includes(payload.reviewStatus)) {
    fail('REVIEW_PAYLOAD_SCHEMA_INVALID');
  }
  if (!exactKeys(payload.sourceTree, SOURCE_KEYS) || !GIT_OBJECT.test(payload.sourceTree.sourceCommit ?? '') ||
      !GIT_OBJECT.test(payload.sourceTree.gitTree ?? '')) fail('REVIEW_SOURCE_BINDING_INVALID');
  if (!exactKeys(payload.archive, ARCHIVE_KEYS) ||
      !['archiveTreeSHA256', 'featureManifestSHA256', 'hermesSHA256'].every(key => SHA256.test(payload.archive[key] ?? '')) ||
      typeof payload.archive.appBundleId !== 'string' || !/^[-A-Za-z0-9.]{3,255}$/.test(payload.archive.appBundleId) ||
      typeof payload.archive.watchBundleId !== 'string' || !/^[-A-Za-z0-9.]{3,255}$/.test(payload.archive.watchBundleId) ||
      typeof payload.archive.teamIdentifier !== 'string' || !/^[A-Z0-9]{10}$/.test(payload.archive.teamIdentifier) ||
      !Number.isSafeInteger(payload.archive.appBuild) || payload.archive.appBuild < 1 ||
      !Number.isSafeInteger(payload.archive.watchBuild) || payload.archive.watchBuild < 1) {
    fail('REVIEW_ARCHIVE_BINDING_INVALID');
  }
  if (!Array.isArray(payload.reviewedFiles) || payload.reviewedFiles.length < 1 || payload.reviewedFiles.length > 512) {
    fail('REVIEW_FILES_INVALID');
  }
  const paths = new Set();
  for (const entry of payload.reviewedFiles) {
    if (!exactKeys(entry, FILE_KEYS) || typeof entry.path !== 'string' || entry.path.length > 512 ||
        entry.path.startsWith('/') || entry.path.split('/').some(part => !part || part === '.' || part === '..') ||
        !SHA256.test(entry.sha256 ?? '') || paths.has(entry.path)) fail('REVIEW_FILES_INVALID');
    paths.add(entry.path);
  }
  if (!Array.isArray(payload.limitations) || payload.limitations.length > 64 ||
      payload.limitations.some(value => typeof value !== 'string' || value.length > 2048)) fail('REVIEW_LIMITATIONS_INVALID');
  if (!exactKeys(payload.nonAuthorizations, NON_AUTHORIZATION_KEYS) ||
      NON_AUTHORIZATION_KEYS.some(key => payload.nonAuthorizations[key] !== false)) {
    fail('REVIEW_AUTHORIZATION_BOUNDARY_INVALID');
  }
}

function decodePinnedCertificate(envelope, trust, reviewedAt) {
  const { pinnedCertificateSHA256, signerKeyId } = trust ?? {};
  if (!SHA256.test(pinnedCertificateSHA256 ?? '') || typeof signerKeyId !== 'string' ||
      typeof envelope.certificateDERBase64 !== 'string' || envelope.certificateDERBase64.length > 32_768) fail('REVIEW_SIGNER_PIN_INVALID');
  const der = Buffer.from(envelope.certificateDERBase64, 'base64');
  if (!der.length || der.toString('base64') !== envelope.certificateDERBase64 || sha256(der) !== pinnedCertificateSHA256 ||
      envelope.signerCertificateSHA256 !== pinnedCertificateSHA256 || envelope.signerKeyId !== signerKeyId) {
    fail('REVIEW_SIGNER_PIN_MISMATCH');
  }
  let certificate;
  try { certificate = new X509Certificate(der); } catch { fail('REVIEW_SIGNER_CERTIFICATE_INVALID'); }
  const keyDetails = certificate.publicKey.asymmetricKeyDetails;
  if (certificate.ca || certificate.publicKey.asymmetricKeyType !== 'ec' || keyDetails?.namedCurve !== 'prime256v1') {
    fail('REVIEW_SIGNER_KEY_INVALID');
  }
  const at = new Date(reviewedAt);
  if (!Number.isFinite(at.getTime()) || at < new Date(certificate.validFrom) || at > new Date(certificate.validTo)) {
    fail('REVIEW_SIGNER_CERTIFICATE_TIME_INVALID');
  }
  return certificate;
}

/** Verify the pinned signer and canonical payload. The signer pin is a
 * dedicated Development review trust anchor, never the course/enrollment CA. */
export function verifyDetachedSourceReview(payloadBytes, envelope, trust) {
  if (!Buffer.isBuffer(payloadBytes) || payloadBytes.length < 1 || payloadBytes.length > 512_000 ||
      !exactKeys(envelope, SIGNATURE_KEYS) || envelope.schemaVersion !== DETACHED_SOURCE_REVIEW_SIGNATURE_SCHEMA ||
      envelope.algorithm !== 'ECDSA-SHA256' || envelope.signatureEncoding !== 'ASN.1-DER' ||
      !SHA256.test(envelope.payloadSHA256 ?? '') || typeof envelope.signatureBase64 !== 'string' ||
      envelope.signatureBase64.length > 1024) fail('REVIEW_SIGNATURE_ENVELOPE_INVALID');
  let payload;
  try { payload = JSON.parse(payloadBytes.toString('utf8')); } catch { fail('REVIEW_PAYLOAD_JSON_INVALID'); }
  validatePayload(payload);
  const canonicalBytes = canonicalDetachedReviewJSON(payload);
  if (!canonicalBytes.equals(payloadBytes) || sha256(payloadBytes) !== envelope.payloadSHA256) fail('REVIEW_PAYLOAD_CANONICAL_OR_HASH_INVALID');
  const cert = decodePinnedCertificate(envelope, trust, payload.reviewedAt);
  const signature = Buffer.from(envelope.signatureBase64, 'base64');
  if (!signature.length || signature.toString('base64') !== envelope.signatureBase64 ||
      !verify('sha256', Buffer.concat([Buffer.from(DETACHED_REVIEW_SIGNATURE_DOMAIN, 'utf8'), payloadBytes]), cert.publicKey, signature)) fail('REVIEW_SIGNATURE_INVALID');
  return Object.freeze({ valid: true, signerKeyId: envelope.signerKeyId, payload });
}

/** Production-facing Development verifier with the fixed, dedicated review pin. */
export function verifyDevelopmentNativeReview(payloadBytes, envelope) {
  return verifyDetachedSourceReview(payloadBytes, envelope, {
    pinnedCertificateSHA256: DEVELOPMENT_REVIEW_SIGNER_CERT_SHA256,
    signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
  });
}

export const detachedSourceReviewTrustContract = Object.freeze({
  schemaVersion: DETACHED_SOURCE_REVIEW_SCHEMA,
  signatureSchemaVersion: DETACHED_SOURCE_REVIEW_SIGNATURE_SCHEMA,
  canonicalization: 'sorted-keys-utf8-v1',
  domainSeparator: DETACHED_REVIEW_SIGNATURE_DOMAIN,
  algorithm: 'ECDSA-SHA256',
  signatureEncoding: 'ASN.1-DER',
  signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
  signerCertificateSHA256: DEVELOPMENT_REVIEW_SIGNER_CERT_SHA256,
  trustedPinConfig: 'DEVELOPMENT_REVIEW_SIGNER_CERT_SHA256 (compiled Development verifier pin)',
  trustSeparation: 'dedicated Development review certificate only; never course/enrollment CA or app signing identity',
  signatureMeaning: 'authenticates only the static review payload; grants no acquisition, provider, route, Watch, deployment, or Production authority',
});
