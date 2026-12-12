// Additive round18 permission variant for Session 3's volatile Watch receiver.
// The legacy one-hole V2 payload remains unchanged in scorecard-watch-v2-permission.mjs.
// This module is a contract/validator only; production issuance remains default-off.
import { createHash, createPublicKey, verify as verifySignature, X509Certificate } from 'node:crypto';
import { signedMetadata, verifySignedMetadata } from './development-enrollment-v2.mjs';

export const SCORECARD_WATCH_V2_ROUND18 = 'soulgolf.scorecard-watch.v2';
export const SCORECARD_WATCH_V2_ROUND18_MODE = 'round18-scorecard';
export const SCORECARD_WATCH_V2_ROUND18_CHALLENGE = 'soulgolf.device-local-scorecard-round18-proof-challenge.v1';
export const SCORECARD_WATCH_V2_ROUND18_PROOF = 'soulgolf.device-local-scorecard-round18-proof.v1';
export const SCORECARD_WATCH_V2_ROUND18_DOMAIN = 'soulgolf.scorecard-watch.v2.round18.snapshot.v1\n';
export const SCORECARD_WATCH_V2_ROUND18_FIELDS = Object.freeze([
  'course.id', 'course.name', 'tee.id', 'tee.name',
  'holes[].id', 'holes[].number', 'holes[].par', 'holes[].scorecardDistance', 'holes[].distanceUnit',
  'assetReferences',
]);
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[-A-Za-z0-9_:]{1,150}$/;
const sha = value => typeof value === 'string' && HASH.test(value);
const text = value => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 150 && !/[\u0000-\u001f\u007f]/.test(value);
const exact = (value, keys) => !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const positiveRevision = value => Number.isSafeInteger(value) && value > 0;
const revision = value => Number.isSafeInteger(value) && value >= 0;
const timestamp = value => Number.isSafeInteger(value) && value >= 0;
const sortJSON = value => Array.isArray(value) ? value.map(sortJSON) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortJSON(value[key])])) : value;

function canonicalId(value) {
  if (typeof value === 'string' && ID.test(value)) return `S${Buffer.byteLength(value, 'utf8')}:${value}`;
  if (Number.isSafeInteger(value) && value >= 0) return `N${String(value)}`;
  throw Error('SCORECARD_WATCH_V2_ROUND18_HOLE_ID');
}

/**
 * Stable cross-runtime digest for verified hole facts. IDs are type-tagged;
 * distance is represented in exact thousandths to avoid JSON float formatting.
 */
export function scorecardWatchV2Round18SnapshotSHA256(holes) {
  if (!Array.isArray(holes) || holes.length !== 18) throw Error('SCORECARD_WATCH_V2_ROUND18_HOLES');
  const rows = holes.map((hole, index) => {
    if (!exact(hole, ['id', 'number', 'par', 'scorecardDistance', 'distanceUnit']) ||
        hole.number !== index + 1 || !Number.isInteger(hole.par) || hole.par < 3 || hole.par > 6 ||
        !Number.isFinite(hole.scorecardDistance) || hole.scorecardDistance <= 0 || hole.scorecardDistance > 1000 ||
        !Number.isSafeInteger(hole.scorecardDistance * 1000) || !['yd', 'm'].includes(hole.distanceUnit)) {
      throw Error('SCORECARD_WATCH_V2_ROUND18_HOLE_FIELDS');
    }
    return `${hole.number}\t${canonicalId(hole.id)}\t${hole.par}\t${hole.scorecardDistance * 1000}\t${hole.distanceUnit}\n`;
  });
  return createHash('sha256').update(SCORECARD_WATCH_V2_ROUND18_DOMAIN + rows.join(''), 'utf8').digest('hex');
}

export function scorecardWatchV2AttributionSHA256(attribution) {
  if (!validAttribution(attribution)) throw Error('SCORECARD_WATCH_V2_ROUND18_ATTRIBUTION');
  return createHash('sha256').update(JSON.stringify(sortJSON(attribution)), 'utf8').digest('hex');
}

const ATTRIBUTION_KEYS = ['providerName', 'disclosure'];
function validAttribution(value) {
  return exact(value, ATTRIBUTION_KEYS) && text(value.providerName) && text(value.disclosure);
}

const PERMISSION_KEYS = [
  'schemaVersion', 'deliveryMode', 'challengeId', 'challengePayloadSHA256',
  'memberScope', 'phoneInstallationScope', 'phoneCertificateSHA256',
  'watchInstallationScope', 'pairingBindingSHA256', 'pairGeneration', 'pairRevision',
  'roundId', 'roundRevision', 'sequence', 'course', 'tee', 'holes', 'holesSnapshotSHA256',
  'attribution', 'attributionEnvelopeSHA256', 'attributionSourceEvidenceSHA256', 'assetReferences', 'sourcePermissionSHA256', 'sourceAcquisitionSHA256',
  'sourceNormalizedSHA256', 'sourceFetchedAt', 'sourceExpiresAt', 'accessValidUntil',
  'pairValidUntil', 'roundValidUntil', 'entitlementAccessUntil', 'challengeExpiresAt',
  'entitlementRevision', 'providerUpdateRevision', 'issuedAt', 'expiresAt', 'allowedFields',
  'watchPersistence', 'serverPersistence', 'providerRequests', 'paidRequestsAuthorized',
];

export function createScorecardWatchV2Round18Permission(input, now = Date.now()) {
  if (input.assetReferences !== undefined && (!Array.isArray(input.assetReferences) || input.assetReferences.length !== 0)) throw Error('SCORECARD_WATCH_V2_ROUND18_ASSETS_UNAPPROVED');
  const holesSnapshotSHA256 = scorecardWatchV2Round18SnapshotSHA256(input.holes);
  const permission = {
    schemaVersion: SCORECARD_WATCH_V2_ROUND18,
    deliveryMode: SCORECARD_WATCH_V2_ROUND18_MODE,
    challengeId: input.challengeId,
    challengePayloadSHA256: input.challengePayloadSHA256,
    memberScope: input.memberScope,
    phoneInstallationScope: input.phoneInstallationScope,
    phoneCertificateSHA256: input.phoneCertificateSHA256,
    watchInstallationScope: input.watchInstallationScope,
    pairingBindingSHA256: input.pairingBindingSHA256,
    pairGeneration: input.pairGeneration,
    pairRevision: input.pairRevision,
    roundId: input.roundId,
    roundRevision: input.roundRevision,
    sequence: input.sequence,
    course: { id: input.course.id, name: input.course.name },
    tee: { id: input.tee.id, name: input.tee.name },
    holes: input.holes.map(hole => ({ id: hole.id, number: hole.number, par: hole.par, scorecardDistance: hole.scorecardDistance, distanceUnit: hole.distanceUnit })),
    holesSnapshotSHA256,
    attribution: { providerName: input.attribution.providerName, disclosure: input.attribution.disclosure },
    attributionEnvelopeSHA256: input.attributionEnvelopeSHA256,
    attributionSourceEvidenceSHA256: input.attributionSourceEvidenceSHA256,
    assetReferences: [],
    sourcePermissionSHA256: input.sourcePermissionSHA256,
    sourceAcquisitionSHA256: input.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: input.sourceNormalizedSHA256,
    sourceFetchedAt: input.sourceFetchedAt,
    sourceExpiresAt: input.sourceExpiresAt,
    accessValidUntil: input.accessValidUntil,
    pairValidUntil: input.pairValidUntil,
    roundValidUntil: input.roundValidUntil,
    entitlementAccessUntil: input.entitlementAccessUntil,
    challengeExpiresAt: input.challengeExpiresAt,
    entitlementRevision: input.entitlementRevision,
    providerUpdateRevision: input.providerUpdateRevision,
    issuedAt: input.issuedAt,
    // Challenge expiry limits proof submission only. Once proof is consumed,
    // the issued Watch permission lives to the shortest trusted access/data/
    // pair/round/entitlement boundary, not the 60-second challenge deadline.
    expiresAt: Math.min(input.sourceExpiresAt, input.accessValidUntil,
      input.pairValidUntil, input.roundValidUntil, input.entitlementAccessUntil),
    allowedFields: SCORECARD_WATCH_V2_ROUND18_FIELDS,
    watchPersistence: false,
    serverPersistence: false,
    providerRequests: 0,
    paidRequestsAuthorized: 0,
  };
  return validateScorecardWatchV2Round18Permission(permission, now);
}

export function validateScorecardWatchV2Round18Permission(value, now = Date.now()) {
  if (!exact(value, PERMISSION_KEYS) || value.schemaVersion !== SCORECARD_WATCH_V2_ROUND18 || value.deliveryMode !== SCORECARD_WATCH_V2_ROUND18_MODE) throw Error('SCORECARD_WATCH_V2_ROUND18_SCHEMA');
  if (!['memberScope', 'phoneInstallationScope', 'watchInstallationScope', 'roundId'].every(key => text(value[key])) ||
      value.phoneInstallationScope === value.watchInstallationScope || !/^[A-Za-z0-9_-]{16,120}$/.test(value.challengeId || '') ||
      !['sequence', 'pairGeneration', 'pairRevision', 'entitlementRevision', 'providerUpdateRevision'].every(key => positiveRevision(value[key])) || !revision(value.roundRevision)) throw Error('SCORECARD_WATCH_V2_ROUND18_BINDING');
  if (!['challengePayloadSHA256', 'phoneCertificateSHA256', 'pairingBindingSHA256', 'holesSnapshotSHA256',
      'sourcePermissionSHA256', 'sourceAcquisitionSHA256', 'sourceNormalizedSHA256', 'attributionEnvelopeSHA256',
      'attributionSourceEvidenceSHA256'].every(key => sha(value[key]))) throw Error('SCORECARD_WATCH_V2_ROUND18_PROVENANCE');
  if (value.attributionEnvelopeSHA256 !== value.sourcePermissionSHA256) throw Error('SCORECARD_WATCH_V2_ROUND18_ATTRIBUTION_PROVENANCE');
  if (!exact(value.course, ['id', 'name']) || !(typeof value.course.id === 'string' ? ID.test(value.course.id) : Number.isSafeInteger(value.course.id) && value.course.id >= 0) || !text(value.course.name) ||
      !exact(value.tee, ['id', 'name']) || !(typeof value.tee.id === 'string' ? ID.test(value.tee.id) : Number.isSafeInteger(value.tee.id) && value.tee.id >= 0) || !text(value.tee.name)) throw Error('SCORECARD_WATCH_V2_ROUND18_COURSE_TEE');
  const digest = scorecardWatchV2Round18SnapshotSHA256(value.holes);
  if (value.holesSnapshotSHA256 !== digest || !validAttribution(value.attribution) || !Array.isArray(value.assetReferences) || value.assetReferences.length !== 0) throw Error('SCORECARD_WATCH_V2_ROUND18_SNAPSHOT_OR_ASSET_SCOPE');
  for (const timestampKey of ['sourceFetchedAt', 'sourceExpiresAt', 'accessValidUntil', 'pairValidUntil', 'roundValidUntil', 'entitlementAccessUntil', 'challengeExpiresAt', 'issuedAt', 'expiresAt']) {
    if (!timestamp(value[timestampKey])) throw Error('SCORECARD_WATCH_V2_ROUND18_EXPIRY');
  }
  const expectedExpiry = Math.min(value.sourceExpiresAt, value.accessValidUntil,
    value.pairValidUntil, value.roundValidUntil, value.entitlementAccessUntil);
  if (value.sourceFetchedAt > value.issuedAt || value.issuedAt > now + 5000 ||
      value.sourceExpiresAt <= now || value.accessValidUntil <= now || value.pairValidUntil <= now ||
      value.roundValidUntil <= now || value.entitlementAccessUntil <= now || value.challengeExpiresAt <= value.issuedAt ||
      value.issuedAt >= value.challengeExpiresAt || value.expiresAt !== expectedExpiry || value.expiresAt <= now) throw Error('SCORECARD_WATCH_V2_ROUND18_EXPIRY');
  if (JSON.stringify(value.allowedFields) !== JSON.stringify(SCORECARD_WATCH_V2_ROUND18_FIELDS) || value.watchPersistence !== false ||
      value.serverPersistence !== false || value.providerRequests !== 0 || value.paidRequestsAuthorized !== 0) throw Error('SCORECARD_WATCH_V2_ROUND18_SCOPE');
  return value;
}

export function signScorecardWatchV2Round18Permission(input, key, now = Date.now()) {
  return signedMetadata(createScorecardWatchV2Round18Permission(input, now), key);
}

/** Verify signature and compare every authority-bearing value to current server context. */
export function verifyScorecardWatchV2Round18Permission(signed, pinnedCA, context) {
  const ca = new X509Certificate(pinnedCA);
  const value = validateScorecardWatchV2Round18Permission(verifySignedMetadata(signed, ca.raw, 32768), context.now);
  const expected = {
    memberScope: context.memberScope,
    phoneInstallationScope: context.phoneInstallationScope,
    phoneCertificateSHA256: context.phoneCertificateSHA256,
    watchInstallationScope: context.watchInstallationScope,
    pairingBindingSHA256: context.pairingBindingSHA256,
    pairGeneration: context.pairGeneration,
    pairRevision: context.pairRevision,
    roundId: context.roundId,
    roundRevision: context.roundRevision,
    sequence: context.sequence,
    entitlementRevision: context.entitlementRevision,
    providerUpdateRevision: context.providerUpdateRevision,
    sourcePermissionSHA256: context.sourcePermissionSHA256,
    attributionEnvelopeSHA256: context.attributionEnvelopeSHA256,
    attributionSourceEvidenceSHA256: context.attributionSourceEvidenceSHA256,
    sourceAcquisitionSHA256: context.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: context.sourceNormalizedSHA256,
    sourceFetchedAt: context.sourceFetchedAt,
    sourceExpiresAt: context.sourceExpiresAt,
    accessValidUntil: context.accessValidUntil,
    pairValidUntil: context.pairValidUntil,
    roundValidUntil: context.roundValidUntil,
    entitlementAccessUntil: context.entitlementAccessUntil,
    challengeExpiresAt: context.challengeExpiresAt,
    holesSnapshotSHA256: context.holesSnapshotSHA256,
  };
  for (const [key, expectedValue] of Object.entries(expected)) if (value[key] !== expectedValue) throw Error('SCORECARD_WATCH_V2_ROUND18_CONTEXT');
  if (context.pairingActive !== true || context.revoked === true || context.entitlementActive !== true || value.sequence <= context.afterSequence ||
      value.course.id !== context.courseId || value.tee.id !== context.teeId ||
      value.attribution.providerName !== context.attribution?.providerName || value.attribution.disclosure !== context.attribution?.disclosure) throw Error('SCORECARD_WATCH_V2_ROUND18_CONTEXT');
  const digest = scorecardWatchV2Round18SnapshotSHA256(value.holes);
  if (digest !== context.holesSnapshotSHA256) throw Error('SCORECARD_WATCH_V2_ROUND18_SNAPSHOT');
  return value;
}

const CHALLENGE_KEYS = [
  'schemaVersion', 'challengeId', 'nonceBase64', 'memberScope', 'phoneInstallationScope',
  'phoneCertificateSHA256', 'watchInstallationScope', 'pairingBindingSHA256', 'pairGeneration',
  'pairRevision', 'roundId', 'roundRevision', 'sequence', 'pairValidUntil', 'roundValidUntil',
  'entitlementRevision', 'providerUpdateRevision', 'entitlementAccessUntil', 'attributionEnvelopeSHA256',
  'attributionSourceEvidenceSHA256', 'publicId', 'courseId', 'teeId',
  'sourcePermissionSHA256', 'sourceAcquisitionSHA256', 'sourceNormalizedSHA256', 'sourceFetchedAt',
  'sourceExpiresAt', 'sourceAccessValidUntil', 'holesSnapshotSHA256', 'attributionSHA256', 'issuedAt', 'expiresAt',
];
const PROOF_KEYS = [
  'schemaVersion', 'canonicalization', 'purpose', 'challengeId', 'challengeNonceSHA256',
  'challengePayloadSHA256', 'challengeIssuedAt', 'challengeExpiresAt', 'issuedAt', 'expiresAt',
  'memberScope', 'phoneInstallationScope', 'phoneCertificateSHA256', 'phonePublicKeyX963SHA256',
  'watchInstallationScope', 'pairingBindingSHA256', 'pairGeneration', 'pairRevision', 'roundId',
  'roundRevision', 'sequence', 'pairValidUntil', 'roundValidUntil', 'entitlementRevision',
  'providerUpdateRevision', 'entitlementAccessUntil', 'attributionEnvelopeSHA256',
  'attributionSourceEvidenceSHA256', 'publicId', 'sourcePermissionSHA256', 'sourceAcquisitionSHA256',
  'sourceNormalizedSHA256', 'sourceFetchedAt', 'sourceExpiresAt', 'sourceAccessValidUntil',
  'course', 'tee', 'holes', 'holesSnapshotSHA256', 'attributionSHA256', 'attribution', 'assetReferences', 'allowedFields',
  'deviceLocalSource', 'watchPersistence', 'serverPersistence', 'providerRequests', 'paidRequestsAuthorized',
];
const PROOF_PURPOSE = 'soulgolf.scorecard-watch.v2.device-local-round18-proof';

/** Verify the cache-derived phone signature against the server challenge and trusted metadata. */
export async function verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER, signedChallenge, pinnedCA, context, now = Date.now() }) {
  const fail = () => { throw Error('SCORECARD_WATCH_V2_ROUND18_DEVICE_PROOF_INVALID'); };
  const envelope = value => {
    if (!exact(value, ['algorithm', 'payloadBase64', 'signatureBase64']) || value.algorithm !== 'ECDSA-SHA256' ||
        typeof value.payloadBase64 !== 'string' || typeof value.signatureBase64 !== 'string' ||
        value.payloadBase64.length > 32768 || value.signatureBase64.length > 512) fail();
    const bytes = Buffer.from(value.payloadBase64, 'base64'), signature = Buffer.from(value.signatureBase64, 'base64');
    if (!bytes.length || bytes.toString('base64') !== value.payloadBase64 || !signature.length || signature.toString('base64') !== value.signatureBase64) fail();
    return { bytes, signature };
  };
  const challengeEnvelope = envelope(signedChallenge), proofEnvelope = envelope(proof);
  if (!context?.consumeChallenge || !phoneCertificateDER || !pinnedCA) fail();
  const ca = new X509Certificate(pinnedCA);
  const challenge = verifySignedMetadata(signedChallenge, ca.raw, 16384);
  if (!exact(challenge, CHALLENGE_KEYS) || challenge.schemaVersion !== SCORECARD_WATCH_V2_ROUND18_CHALLENGE ||
      !/^[A-Za-z0-9_-]{16,120}$/.test(challenge.challengeId || '') || typeof challenge.nonceBase64 !== 'string' ||
      !timestamp(challenge.issuedAt) || !timestamp(challenge.expiresAt) || challenge.issuedAt > now + 3000 ||
      now < challenge.issuedAt || challenge.expiresAt <= now || challenge.expiresAt - challenge.issuedAt > 60_000 ||
      !['pairGeneration', 'pairRevision', 'sequence'].every(key => positiveRevision(challenge[key])) || !revision(challenge.roundRevision) ||
      !positiveRevision(challenge.entitlementRevision) || !revision(challenge.providerUpdateRevision) ||
      !text(challenge.memberScope) || !text(challenge.phoneInstallationScope) || !text(challenge.watchInstallationScope) ||
      !text(challenge.roundId) || !text(challenge.publicId) ||
      !['phoneCertificateSHA256', 'pairingBindingSHA256', 'sourcePermissionSHA256', 'sourceAcquisitionSHA256',
        'sourceNormalizedSHA256', 'holesSnapshotSHA256', 'attributionEnvelopeSHA256', 'attributionSourceEvidenceSHA256'].every(key => sha(challenge[key])) ||
      challenge.attributionEnvelopeSHA256 !== challenge.sourcePermissionSHA256 ||
      !sha(challenge.attributionSHA256)) fail();
  if (!['pairValidUntil', 'roundValidUntil', 'entitlementAccessUntil'].every(key => timestamp(challenge[key]) && challenge[key] > now)) fail();
  const nonce = Buffer.from(challenge.nonceBase64, 'base64');
  if (nonce.length !== 32 || nonce.toString('base64') !== challenge.nonceBase64) fail();
  let payload;
  try { payload = JSON.parse(proofEnvelope.bytes.toString('utf8')); } catch { fail(); }
  if (!exact(payload, PROOF_KEYS) || payload.schemaVersion !== SCORECARD_WATCH_V2_ROUND18_PROOF ||
      payload.canonicalization !== 'sorted-keys-utf8-v1' || payload.purpose !== PROOF_PURPOSE ||
      Buffer.from(JSON.stringify(sortJSON(payload)), 'utf8').compare(proofEnvelope.bytes) !== 0) fail();
  const certificate = new X509Certificate(phoneCertificateDER);
  const publicKey = certificate.publicKey;
  if (publicKey.asymmetricKeyType !== 'ec' || publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
      createHash('sha256').update(certificate.raw).digest('hex') !== challenge.phoneCertificateSHA256 ||
      !verifySignature('sha256', proofEnvelope.bytes, publicKey, proofEnvelope.signature)) fail();
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  if (payload.phonePublicKeyX963SHA256 !== digest(publicKey.export({ format: 'der', type: 'spki' })) ||
      payload.challengeId !== challenge.challengeId || payload.challengeNonceSHA256 !== digest(nonce) ||
      payload.challengePayloadSHA256 !== digest(challengeEnvelope.bytes) || payload.challengeIssuedAt !== challenge.issuedAt ||
      payload.challengeExpiresAt !== challenge.expiresAt || payload.issuedAt < challenge.issuedAt ||
      payload.issuedAt > now || now >= challenge.expiresAt) fail();
  const challengeBindings = [
    'memberScope', 'phoneInstallationScope', 'phoneCertificateSHA256', 'watchInstallationScope', 'pairingBindingSHA256',
    'pairGeneration', 'pairRevision', 'roundId', 'roundRevision', 'sequence', 'pairValidUntil', 'roundValidUntil',
    'entitlementRevision', 'providerUpdateRevision', 'entitlementAccessUntil', 'publicId', 'sourcePermissionSHA256',
    'attributionEnvelopeSHA256', 'attributionSourceEvidenceSHA256',
    'sourceAcquisitionSHA256', 'sourceNormalizedSHA256', 'sourceFetchedAt', 'sourceExpiresAt',
    'sourceAccessValidUntil', 'holesSnapshotSHA256', 'attributionSHA256',
  ];
  for (const key of challengeBindings) if (JSON.stringify(sortJSON(payload[key])) !== JSON.stringify(sortJSON(challenge[key]))) fail();
  const contextBindings = [
    'memberScope', 'phoneInstallationScope', 'phoneCertificateSHA256', 'watchInstallationScope', 'pairingBindingSHA256',
    'pairGeneration', 'pairRevision', 'roundId', 'roundRevision', 'sequence', 'pairValidUntil', 'roundValidUntil',
    'entitlementRevision', 'providerUpdateRevision', 'entitlementAccessUntil', 'publicId', 'sourcePermissionSHA256',
    'attributionEnvelopeSHA256', 'attributionSourceEvidenceSHA256',
    'sourceAcquisitionSHA256', 'sourceNormalizedSHA256', 'sourceFetchedAt', 'sourceExpiresAt',
    'sourceAccessValidUntil', 'holesSnapshotSHA256',
  ];
  for (const key of contextBindings) if (payload[key] !== context[key]) fail();
  if (!validAttribution(payload.attribution) || payload.attribution.providerName !== context.attribution?.providerName ||
      payload.attribution.disclosure !== context.attribution?.disclosure ||
      payload.attributionSHA256 !== scorecardWatchV2AttributionSHA256(payload.attribution) ||
      payload.attributionSHA256 !== challenge.attributionSHA256 ||
      !exact(payload.course, ['id', 'name']) || payload.course.id !== challenge.courseId || !text(payload.course.name) ||
      !exact(payload.tee, ['id', 'name']) || payload.tee.id !== challenge.teeId || !text(payload.tee.name) ||
      !Array.isArray(payload.assetReferences) || payload.assetReferences.length !== 0 ||
      JSON.stringify(payload.allowedFields) !== JSON.stringify(SCORECARD_WATCH_V2_ROUND18_FIELDS) ||
      payload.deviceLocalSource !== true || payload.watchPersistence !== false || payload.serverPersistence !== false ||
      payload.providerRequests !== 0 || payload.paidRequestsAuthorized !== 0) fail();
  const holesSnapshotSHA256 = scorecardWatchV2Round18SnapshotSHA256(payload.holes);
  if (holesSnapshotSHA256 !== challenge.holesSnapshotSHA256 || holesSnapshotSHA256 !== payload.holesSnapshotSHA256 ||
      payload.expiresAt !== Math.min(challenge.expiresAt, challenge.sourceExpiresAt, challenge.sourceAccessValidUntil) ||
      payload.expiresAt <= now) fail();
  if (context.pairingActive !== true || context.revoked === true || context.entitlementActive !== true ||
      payload.sequence <= context.afterSequence) fail();
  if (await context.consumeChallenge({
    challengeId: challenge.challengeId,
    nonceSHA256: digest(nonce),
    payloadSHA256: digest(challengeEnvelope.bytes),
    holesSnapshotSHA256,
    sequence: challenge.sequence,
    expiresAt: challenge.expiresAt,
  }) !== true) throw Error('SCORECARD_WATCH_V2_ROUND18_CHALLENGE_REPLAY');
  return { courseId: payload.publicId, course: payload.course, tee: payload.tee, holes: payload.holes, holesSnapshotSHA256 };
}
