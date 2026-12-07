// Metadata-only V3 authorization for direct, volatile iPhone-to-Watch delivery.
// This module never accepts or returns course rows, geometry, images, or payload bytes.
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][0-9a-f]{3}-[a-f0-9]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const WATCH = /^watch-[a-f0-9-]{36}$/;
const ID = /^[-A-Za-z0-9_:]{1,150}$/;
const PUBLIC_ID = /^[-A-Za-z0-9_]{1,150}$/;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const AUTH_SCHEMA = 'soulgolf.scorecard-watch.authorization.v3';
const CHALLENGE_SCHEMA = 'soulgolf.scorecard-watch.authorization-challenge.v3';
const PROOF_SCHEMA = 'soulgolf.scorecard-watch.cache-proof.v3';
const SOURCE_SCHEMAS = Object.freeze({
  signedPermission: 'soulgolf.device-course-cache-permission.v1',
  signedAcquisition: 'soulgolf.course-device-cache-acquisition.v1',
  signedAccess: 'soulgolf.course-cache-access.v2',
});
const AUTH_KEYS = [
  'schemaVersion','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope',
  'pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','providerPublicId','courseId','teeId',
  'holeCount','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256',
  'sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','sourceAccessSchemaVersion','sourceAccessSHA256',
  'sourceAccessSignerKeyId','providerId',
  'entitlementRevision','providerUpdateRevision','pairValidUntil','roundValidUntil','entitlementAccessUntil',
  'issuedAt','expiresAt','dataTransferMode','watchPersistence','serverCourseDataPersistence','providerRequests',
  'paidRequestsAuthorized',
];
const PROOF_KEYS = [
  'schemaVersion','canonicalization','purpose','challengeId','challengeNonceSHA256','challengePayloadSHA256',
  'memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','pairingBindingSHA256',
  'pairGeneration','pairRevision','roundId','roundRevision','sequence','providerPublicId','courseId','teeId','holeCount',
  'holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256',
  'sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','sourceAccessSchemaVersion','sourceAccessSHA256',
  'sourceAccessSignerKeyId','providerId',
  'entitlementRevision','providerUpdateRevision','pairValidUntil','roundValidUntil','entitlementAccessUntil',
  'issuedAt','expiresAt','watchPersistence','serverCourseDataPersistence','providerRequests','paidRequestsAuthorized',
];
const fail = code => Object.assign(new Error(code), { code });
const exact = (value, keys) => !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const b64 = value => Buffer.from(value).toString('base64');
const unb64 = value => {
  if (typeof value !== 'string' || value.length > 65536) throw fail('WATCH_V3_BASE64_INVALID');
  const decoded = Buffer.from(value, 'base64');
  if (!decoded.length || decoded.toString('base64') !== value) throw fail('WATCH_V3_BASE64_INVALID');
  return decoded;
};
const sha = value => createHash('sha256').update(value).digest('hex');

function assertMetadataEnvelope(envelope, name) {
  const bytes = unb64(envelope.payloadBase64);
  if (bytes.length > 6144) throw fail('WATCH_V3_SOURCE_ENVELOPE_TOO_LARGE');
  let payload;
  try { payload = JSON.parse(bytes.toString('utf8')); } catch { throw fail('WATCH_V3_SOURCE_ENVELOPE_INVALID'); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payload.schemaVersion !== SOURCE_SCHEMAS[name]) throw fail('WATCH_V3_SOURCE_ENVELOPE_INVALID');
  for (const [key, value] of Object.entries(payload)) {
    const normalizedKey = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const internalAttribution = key === 'attribution' && value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).sort().join(',') === 'disclosure,providerName' &&
      ['providerName','disclosure'].every(field => typeof value[field] === 'string' && value[field].length > 0 &&
        value[field].length <= (field === 'providerName' ? 150 : 300) && !/[\u0000-\u001f\u007f]/.test(value[field]));
    const explicitNoPersistence = key === 'serverCoursePayloadPersistence' && value === false;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) ||
        (/(holes?|geometry|coordinates?|scorecard|coursedata|courserows|coursepayload|coursebytes|normalizedcourse|teedata|teerows|teepayload|images?|fairway|bunker|latitude|longitude)/.test(normalizedKey) && !explicitNoPersistence) ||
        value !== null && !['string','number','boolean'].includes(typeof value) && !internalAttribution ||
        typeof value === 'string' && (value.length > 512 || /^[\[{]/.test(value.trim()))) {
      throw fail('WATCH_V3_SOURCE_ENVELOPE_NOT_METADATA_ONLY');
    }
    if (typeof value === 'number' && !Number.isFinite(value)) throw fail('WATCH_V3_SOURCE_ENVELOPE_INVALID');
  }
}

import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';

function safeContext(context, memberScope, installationScope, publicId, now) {
  if (!context) throw fail('WATCH_V3_TRUSTED_IDENTITY_INVALID');
  if (context.memberScope !== memberScope) throw fail('WATCH_V3_TRUSTED_MEMBER_MISMATCH');
  if (context.phoneInstallationScope !== installationScope) throw fail('WATCH_V3_TRUSTED_DEVICE_MISMATCH');
  if (!PUBLIC_ID.test(publicId || '') || context.publicId !== publicId) throw fail('WATCH_V3_TRUSTED_COURSE_MISMATCH');
  if (context.coursePayloadAvailable !== false) throw fail('WATCH_V3_COURSE_PAYLOAD_BOUNDARY_INVALID');
  if (!UUID.test(memberScope || '') || !INSTALL.test(installationScope || '')) throw fail('WATCH_V3_TRUSTED_IDENTITY_INVALID');
  if (!HASH.test(context.phoneCertificateSHA256 || '') || !WATCH.test(context.watchInstallationScope || '') ||
      !HASH.test(context.pairingBindingSHA256 || '') || !HASH.test(context.phonePublicKeyX963SHA256 || '') ||
      typeof context.phonePublicKeyX963Base64 !== 'string' || context.phonePublicKeyX963Base64.length !== 88 ||
      context.pairActive !== true) throw fail('WATCH_V3_DEVICE_PAIR_INVALID');
  if (![context.pairGeneration,context.pairRevision].every(Number.isSafeInteger) || context.pairGeneration < 1 || context.pairRevision < 1) {
    throw fail('WATCH_V3_PAIR_REVISION_INVALID');
  }
  if (!ID.test(context.roundId || '') || !Number.isSafeInteger(context.roundRevision) || context.roundRevision < 0 ||
      context.roundActive !== true) throw fail('WATCH_V3_ACTIVE_ROUND_INVALID');
  // Provider/cache identity and application course identity may differ.
  // Their relationship must come from trusted round/cache metadata and the
  // enrolled phone's signed proof, never from a course-specific constant.
  if (!ID.test(context.selectedCourseId || '') || !ID.test(context.selectedTeeId || '')) throw fail('WATCH_V3_ACTIVE_SELECTION_INVALID');
  if (context.entitlementKey !== 'soulanova_all_access' || context.entitlementActive !== true || context.providerActive !== true ||
      !Number.isSafeInteger(context.entitlementRevision) || context.entitlementRevision < 1 ||
      !Number.isSafeInteger(context.providerUpdateRevision) || context.providerUpdateRevision < 0) throw fail('WATCH_V3_ENTITLEMENT_INVALID');
  if (!Number.isSafeInteger(context.providerUpdateSequence) || context.providerUpdateSequence < 0) throw fail('WATCH_V3_SOURCE_REVISION_INVALID');
  if (![context.pairValidUntil,context.roundValidUntil,context.entitlementAccessUntil].every(Number.isSafeInteger) ||
      !Number.isFinite(Date.parse(context.phoneEnrollmentExpiresAt)) ||
      !Number.isFinite(Date.parse(context.phoneCertificateExpiresAt)) ||
      Math.min(context.pairValidUntil,context.roundValidUntil,context.entitlementAccessUntil,
        Date.parse(context.phoneEnrollmentExpiresAt),Date.parse(context.phoneCertificateExpiresAt)) <= now) {
    throw fail('WATCH_V3_TRUSTED_EXPIRY_INVALID');
  }
}

function safeSource(source, context, now) {
  if (!source || source.cryptographicallyVerified !== true || source.providerId !== 'STRACKA_GI' ||
      source.publicId !== context.publicId || source.memberScope !== context.memberScope ||
      source.installationScope !== context.phoneInstallationScope ||
      ![source.sourcePermissionSHA256,source.sourceAcquisitionSHA256,source.sourceNormalizedSHA256,
        source.sourceAccessSHA256,source.sourceAccessSignerKeyId].every(value => HASH.test(value || '')) ||
      source.sourceAccessSchemaVersion !== SOURCE_SCHEMAS.signedAccess ||
      ![source.sourceFetchedAt,source.sourceExpiresAt,source.sourceAccessValidUntil,
        source.maximumAccessValidUntil].every(Number.isSafeInteger) ||
      source.sourceFetchedAt > now || source.sourceExpiresAt !== source.sourceFetchedAt + YEAR_MS ||
      source.sourceExpiresAt <= now || source.sourceAccessValidUntil <= now ||
      source.maximumAccessValidUntil <= now || source.sourceAccessValidUntil > context.entitlementAccessUntil ||
      source.sourcePermissionSHA256 !== context.sourcePermissionSHA256 ||
      source.sourceNormalizedSHA256 !== context.sourceNormalizedSHA256 ||
      source.sourceFetchedAt !== context.sourceFetchedAt || source.sourceExpiresAt !== context.sourceExpiresAt ||
      source.providerUpdateSequence !== context.providerUpdateSequence) {
    throw fail('WATCH_V3_SOURCE_PROVENANCE_INVALID');
  }
}

function canonicalProofPayload(value) {
  if (!exact(value, PROOF_KEYS) || value.schemaVersion !== PROOF_SCHEMA ||
      value.canonicalization !== 'sorted-keys-utf8-v1' ||
      value.purpose !== AUTH_SCHEMA || value.watchPersistence !== false ||
      value.serverCourseDataPersistence !== false || value.providerRequests !== 0 ||
      value.paidRequestsAuthorized !== 0 || !PUBLIC_ID.test(value.providerPublicId || '')) throw fail('WATCH_V3_PHONE_PROOF_SCHEMA_INVALID');
  // The protocol uses sorted-key UTF-8 JSON to match the native signer.
  const sorted = Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  return Buffer.from(JSON.stringify(sorted), 'utf8');
}

function verifyPhoneProof(proof, context) {
  if (!exact(proof, ['algorithm','payloadBase64','signatureBase64']) || proof.algorithm !== 'ECDSA-SHA256') {
    throw fail('WATCH_V3_PHONE_PROOF_ENVELOPE_INVALID');
  }
  const payloadBytes = unb64(proof.payloadBase64);
  const signatureBytes = unb64(proof.signatureBase64);
  let value;
  try { value = JSON.parse(payloadBytes.toString('utf8')); } catch { throw fail('WATCH_V3_PHONE_PROOF_JSON_INVALID'); }
  const canonicalBytes = canonicalProofPayload(value);
  if (!canonicalBytes.equals(payloadBytes)) throw fail('WATCH_V3_PHONE_PROOF_CANONICALIZATION_INVALID');
  let keyBytes;
  try { keyBytes = unb64(context.phonePublicKeyX963Base64); } catch { throw fail('WATCH_V3_PHONE_KEY_INVALID'); }
  if (keyBytes.length !== 65 || keyBytes[0] !== 4 || sha(keyBytes) !== context.phonePublicKeyX963SHA256) {
    throw fail('WATCH_V3_PHONE_KEY_INVALID');
  }
  // Match the existing iOS DER ECDSA-SHA256 envelope. Rebuild standard P-256 SPKI.
  let publicKey;
  try {
    const spkiPrefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
    publicKey = createPublicKey({ key: Buffer.concat([spkiPrefix, keyBytes]), format: 'der', type: 'spki' });
  } catch { throw fail('WATCH_V3_PHONE_KEY_INVALID'); }
  if (!verifySignature('sha256', payloadBytes, publicKey, signatureBytes)) {
    throw fail('WATCH_V3_PHONE_SIGNATURE_INVALID');
  }
  return { value, payloadBytes, proofSHA256: sha(payloadBytes) };
}

export function createSoulGolfWatchDirectV3Issuer({
  enabled = false, verifyMember, loadTrustedContext, verifySourceEnvelopes,
  sequenceStore, signMetadata, verifyChallenge, now = Date.now,
  random = length => crypto.getRandomValues(new Uint8Array(length)),
} = {}) {
  const dependencies = [verifyMember,loadTrustedContext,verifySourceEnvelopes,
    sequenceStore?.reserve,sequenceStore?.finalize,sequenceStore?.consume,signMetadata,verifyChallenge];
  const configured = dependencies.every(value => typeof value === 'function');

  return async request => {
    const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    } });
    if (request.method !== 'POST') return respond(405, { error: 'METHOD_NOT_ALLOWED' });
    if (request.headers.has('origin')) return respond(403, { error: 'NATIVE_CLIENT_REQUIRED' });
    if (!enabled || !configured) return respond(423, { error: 'WATCH_V3_UNAVAILABLE' });
    const bearer = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(request.headers.get('authorization') || '');
    if (!bearer) return respond(401, { error: 'AUTH_REQUIRED' });
    let body;
    try {
      const declared = Number(request.headers.get('content-length') || 0);
      if (Number.isFinite(declared) && declared > 65536) return respond(413, { error: 'REQUEST_TOO_LARGE' });
      if (!request.body) return respond(400, { error: 'INVALID_REQUEST' });
      const reader = request.body.getReader(), chunks = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) { await reader.cancel(); return respond(413, { error: 'REQUEST_TOO_LARGE' }); }
        chunks.push(value);
      }
      const bytes = Buffer.concat(chunks.map(value => Buffer.from(value)));
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch { return respond(400, { error: 'INVALID_REQUEST' }); }
    let member;
    try { member = await verifyMember(bearer[1]); } catch { return respond(401, { error: 'AUTH_INVALID' }); }
    if (!UUID.test(member?.id || '') || member.is_anonymous === true) return respond(401, { error: 'AUTH_INVALID' });
    try {
      if (body?.action === 'challenge') return await issueChallenge(body, member.id);
      if (body?.action === 'authorize') return await issueAuthorization(body, member.id);
      return respond(400, { error: 'INVALID_REQUEST' });
    } catch (error) {
      const code = /^[A-Z][A-Z0-9_]{2,100}$/.test(error?.code || '') ? error.code : 'WATCH_V3_DENIED';
      return respond(403, { available: false, error: code, providerRequests: 0, paidRequestsAuthorized: 0 });
    }

    function parseRequest(value, action) {
      const keys = action === 'challenge'
        ? ['action','schemaVersion','installationScope','publicId','courseId','teeId','roundId','roundRevision','holesSnapshotSHA256','signedPermission','signedAcquisition','signedAccess']
        : ['action','schemaVersion','installationScope','publicId','signedChallenge','phoneProof','signedPermission','signedAcquisition','signedAccess'];
      if (!exact(value, keys) || value.schemaVersion !== 'soulgolf.scorecard-watch.authorization-request.v3' ||
          !INSTALL.test(value.installationScope || '') || !PUBLIC_ID.test(value.publicId || '')) throw fail('WATCH_V3_REQUEST_SCHEMA_INVALID');
      if (action === 'challenge' && (!ID.test(value.courseId || '') || !ID.test(value.teeId || '') ||
          !ID.test(value.roundId || '') || !Number.isSafeInteger(value.roundRevision) || value.roundRevision < 0 ||
          !HASH.test(value.holesSnapshotSHA256 || ''))) throw fail('WATCH_V3_REQUEST_METADATA_INVALID');
      if (action === 'authorize' && (!exact(value.signedChallenge, ['algorithm','payloadBase64','signatureBase64']) ||
          !exact(value.phoneProof, ['algorithm','payloadBase64','signatureBase64']))) throw fail('WATCH_V3_REQUEST_PROOF_INVALID');
      for (const name of ['signedPermission','signedAcquisition','signedAccess']) {
        if (!exact(value[name], ['algorithm','payloadBase64','signatureBase64']) ||
            value[name].algorithm !== 'ECDSA-SHA256' || value[name].payloadBase64.length > 32768 ||
            value[name].signatureBase64.length > 512) throw fail('WATCH_V3_SOURCE_ENVELOPE_INVALID');
        assertMetadataEnvelope(value[name], name);
      }
      return value;
    }
    async function readVerified(value, memberId) {
      const current = await loadTrustedContext({ memberScope: memberId, installationScope: value.installationScope, publicId: value.publicId });
      safeContext(current, memberId, value.installationScope, value.publicId, now());
      const source = await verifySourceEnvelopes({
        memberScope: memberId, installationScope: value.installationScope, publicId: value.publicId,
        signedPermission: value.signedPermission, signedAcquisition: value.signedAcquisition,
        signedAccess: value.signedAccess, trustedContext: current,
      });
      safeSource(source, current, now());
      return { current, source };
    }
    function metadataForChallenge({ current, source, body, sequence, issuedAt, expiresAt }) {
      const effectiveRoundValidUntil = Math.min(current.roundValidUntil, source.maximumAccessValidUntil);
      // The 60-second challenge deadline governs proof submission only. The
      // final authorization remains valid to the shortest already-trusted
      // course/access/pair/round/entitlement lease, never longer.
      const tokenExpiresAt = Math.min(source.sourceExpiresAt, source.sourceAccessValidUntil,
        current.pairValidUntil, effectiveRoundValidUntil, current.entitlementAccessUntil,
        Date.parse(current.phoneEnrollmentExpiresAt), Date.parse(current.phoneCertificateExpiresAt));
      if (expiresAt !== undefined && expiresAt !== tokenExpiresAt) throw fail('WATCH_V3_EXPIRY_MISMATCH');
      const base = {
        schemaVersion: AUTH_SCHEMA, memberScope: current.memberScope,
        phoneInstallationScope: current.phoneInstallationScope,
        phoneCertificateSHA256: current.phoneCertificateSHA256,
        watchInstallationScope: current.watchInstallationScope,
        pairingBindingSHA256: current.pairingBindingSHA256,
        pairGeneration: current.pairGeneration, pairRevision: current.pairRevision,
        roundId: current.roundId, roundRevision: current.roundRevision, sequence,
        providerPublicId: current.publicId,
        courseId: current.selectedCourseId, teeId: current.selectedTeeId, holeCount: 18,
        holesSnapshotSHA256: body.holesSnapshotSHA256,
        sourcePermissionSHA256: source.sourcePermissionSHA256,
        sourceAcquisitionSHA256: source.sourceAcquisitionSHA256,
        sourceNormalizedSHA256: source.sourceNormalizedSHA256,
        sourceFetchedAt: source.sourceFetchedAt, sourceExpiresAt: source.sourceExpiresAt,
        sourceAccessValidUntil: source.sourceAccessValidUntil, providerId: source.providerId,
        sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
        sourceAccessSHA256: source.sourceAccessSHA256,
        sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
        entitlementRevision: current.entitlementRevision,
        providerUpdateRevision: current.providerUpdateRevision,
        pairValidUntil: current.pairValidUntil, roundValidUntil: effectiveRoundValidUntil,
        entitlementAccessUntil: current.entitlementAccessUntil, issuedAt, expiresAt: tokenExpiresAt,
        dataTransferMode: 'paired-phone-direct-volatile', watchPersistence: false,
        serverCourseDataPersistence: false, providerRequests: 0, paidRequestsAuthorized: 0,
      };
      if (tokenExpiresAt <= issuedAt) throw fail('WATCH_V3_AUTHORIZATION_EXPIRED');
      return base;
    }
    async function issueChallenge(value, memberId) {
      const body = parseRequest(value, 'challenge');
      const { current, source } = await readVerified(body, memberId);
      if (body.courseId !== current.selectedCourseId || body.teeId !== current.selectedTeeId ||
          body.roundId !== current.roundId || body.roundRevision !== current.roundRevision) throw fail('WATCH_V3_ACTIVE_SELECTION_MISMATCH');
      const issuedAt = now(), expiresAt = Math.min(issuedAt + 60_000, source.maximumAccessValidUntil,
        source.sourceExpiresAt, source.sourceAccessValidUntil, current.pairValidUntil, current.roundValidUntil,
        current.entitlementAccessUntil, Date.parse(current.phoneEnrollmentExpiresAt), Date.parse(current.phoneCertificateExpiresAt));
      if (!Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt) || expiresAt <= issuedAt) throw fail('WATCH_V3_CHALLENGE_EXPIRED');
      const challengeId = Buffer.from(random(18)).toString('base64url');
      const nonceBase64 = b64(random(32));
      const nonceSHA256 = sha(unb64(nonceBase64));
      const reservation = {
        challengeId, nonceSHA256, holesSnapshotSHA256: body.holesSnapshotSHA256,
        sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
        sourceAccessSHA256: source.sourceAccessSHA256,
        sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
        memberId: current.memberScope, phoneInstallationScope: current.phoneInstallationScope,
        phoneCertificateSHA256: current.phoneCertificateSHA256,
        watchInstallationScope: current.watchInstallationScope,
        pairingBindingSHA256: current.pairingBindingSHA256, pairGeneration: current.pairGeneration,
        pairRevision: current.pairRevision, roundId: current.roundId,
        roundRevision: current.roundRevision, roundValidUntil: Math.min(current.roundValidUntil, source.maximumAccessValidUntil),
        publicId: current.publicId, courseId: current.selectedCourseId, teeId: current.selectedTeeId,
        sourcePermissionSHA256: source.sourcePermissionSHA256,
        sourceAcquisitionSHA256: source.sourceAcquisitionSHA256,
        sourceNormalizedSHA256: source.sourceNormalizedSHA256,
        providerUpdateSequence: current.providerUpdateSequence,
        sourceFetchedAt: source.sourceFetchedAt, sourceExpiresAt: source.sourceExpiresAt,
        sourceAccessValidUntil: source.sourceAccessValidUntil,
        entitlementRevision: current.entitlementRevision,
        entitlementAccessUntil: current.entitlementAccessUntil,
        providerUpdateRevision: current.providerUpdateRevision, issuedAt, expiresAt,
      };
      const sequence = await sequenceStore.reserve(reservation);
      if (!Number.isSafeInteger(sequence) || sequence < 1) throw fail('WATCH_V3_SEQUENCE_INVALID');
      const payload = {
        schemaVersion: CHALLENGE_SCHEMA, challengeId, nonceBase64, memberScope: current.memberScope,
        phoneInstallationScope: current.phoneInstallationScope,
        phoneCertificateSHA256: current.phoneCertificateSHA256,
        watchInstallationScope: current.watchInstallationScope,
        pairingBindingSHA256: current.pairingBindingSHA256,
        pairGeneration: current.pairGeneration, pairRevision: current.pairRevision,
        roundId: current.roundId, roundRevision: current.roundRevision, sequence,
        providerPublicId: current.publicId,
        courseId: current.selectedCourseId, teeId: current.selectedTeeId,
        holesSnapshotSHA256: body.holesSnapshotSHA256,
        sourcePermissionSHA256: source.sourcePermissionSHA256,
        sourceAcquisitionSHA256: source.sourceAcquisitionSHA256,
        sourceNormalizedSHA256: source.sourceNormalizedSHA256,
        sourceFetchedAt: source.sourceFetchedAt, sourceExpiresAt: source.sourceExpiresAt,
        sourceAccessValidUntil: source.sourceAccessValidUntil,
        providerId: source.providerId, sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
        sourceAccessSHA256: source.sourceAccessSHA256, sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
        entitlementRevision: current.entitlementRevision, providerUpdateRevision: current.providerUpdateRevision,
        pairValidUntil: current.pairValidUntil, roundValidUntil: Math.min(current.roundValidUntil, source.maximumAccessValidUntil),
        entitlementAccessUntil: current.entitlementAccessUntil, issuedAt, expiresAt,
      };
      const signedChallenge = await signMetadata(payload);
      const challengePayloadBytes = unb64(signedChallenge?.payloadBase64 || '');
      const signatureBytes = unb64(signedChallenge?.signatureBase64 || '');
      if (signedChallenge.algorithm !== 'ECDSA-SHA256' || !challengePayloadBytes.equals(Buffer.from(JSON.stringify(payload))) ||
          !await sequenceStore.finalize({ challengeId, sequence,
            sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
            sourceAccessSHA256: source.sourceAccessSHA256,
            sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
            payloadSHA256: sha(challengePayloadBytes), signatureSHA256: sha(signatureBytes) })) {
        throw fail('WATCH_V3_CHALLENGE_FINALIZE_FAILED');
      }
      return respond(200, { schemaVersion: 'soulgolf.scorecard-watch.authorization-challenge-response.v3', signedChallenge,
        providerRequests: 0, paidRequestsAuthorized: 0 });
    }
    async function issueAuthorization(value, memberId) {
      const body = parseRequest(value, 'authorize');
      const { current, source } = await readVerified(body, memberId);
      const challenge = await verifyChallenge(body.signedChallenge);
      if (!challenge || challenge.schemaVersion !== CHALLENGE_SCHEMA || challenge.memberScope !== memberId ||
          challenge.phoneInstallationScope !== current.phoneInstallationScope ||
          challenge.phoneCertificateSHA256 !== current.phoneCertificateSHA256 ||
          challenge.watchInstallationScope !== current.watchInstallationScope ||
          challenge.pairingBindingSHA256 !== current.pairingBindingSHA256 ||
          challenge.pairGeneration !== current.pairGeneration || challenge.pairRevision !== current.pairRevision ||
          challenge.roundId !== current.roundId || challenge.roundRevision !== current.roundRevision ||
          challenge.courseId !== current.selectedCourseId || challenge.teeId !== current.selectedTeeId ||
          challenge.sourcePermissionSHA256 !== source.sourcePermissionSHA256 ||
          challenge.sourceAcquisitionSHA256 !== source.sourceAcquisitionSHA256 ||
          challenge.sourceNormalizedSHA256 !== source.sourceNormalizedSHA256 ||
          challenge.sourceAccessSchemaVersion !== source.sourceAccessSchemaVersion ||
          challenge.sourceAccessSHA256 !== source.sourceAccessSHA256 ||
          challenge.sourceAccessSignerKeyId !== source.sourceAccessSignerKeyId ||
          challenge.providerId !== source.providerId || challenge.entitlementRevision !== current.entitlementRevision ||
          challenge.providerUpdateRevision !== current.providerUpdateRevision || challenge.pairValidUntil !== current.pairValidUntil ||
          challenge.entitlementAccessUntil !== current.entitlementAccessUntil || challenge.expiresAt <= now() ||
          !HASH.test(challenge.holesSnapshotSHA256 || '') || !Number.isSafeInteger(challenge.sequence) || challenge.sequence < 1 ||
          challenge.roundValidUntil !== Math.min(current.roundValidUntil, source.maximumAccessValidUntil) ||
          challenge.sourceFetchedAt !== source.sourceFetchedAt || challenge.sourceExpiresAt !== source.sourceExpiresAt ||
          challenge.sourceAccessValidUntil !== source.sourceAccessValidUntil) {
        throw fail('WATCH_V3_CHALLENGE_CONTEXT_MISMATCH');
      }
      const parsedProof = verifyPhoneProof(body.phoneProof, current);
      const proof = parsedProof.value;
      const expectedProof = {
        challengeId: challenge.challengeId, challengeNonceSHA256: sha(unb64(challenge.nonceBase64)),
        challengePayloadSHA256: sha(unb64(body.signedChallenge.payloadBase64)),
        memberScope: memberId, phoneInstallationScope: current.phoneInstallationScope,
        phoneCertificateSHA256: current.phoneCertificateSHA256,
        watchInstallationScope: current.watchInstallationScope, pairingBindingSHA256: current.pairingBindingSHA256,
        pairGeneration: current.pairGeneration, pairRevision: current.pairRevision,
        roundId: current.roundId, roundRevision: current.roundRevision, sequence: challenge.sequence,
        providerPublicId: current.publicId,
        courseId: current.selectedCourseId, teeId: current.selectedTeeId, holeCount: 18,
        holesSnapshotSHA256: challenge.holesSnapshotSHA256,
        sourcePermissionSHA256: source.sourcePermissionSHA256,
        sourceAcquisitionSHA256: source.sourceAcquisitionSHA256,
        sourceNormalizedSHA256: source.sourceNormalizedSHA256,
        sourceFetchedAt: source.sourceFetchedAt, sourceExpiresAt: source.sourceExpiresAt,
        sourceAccessValidUntil: source.sourceAccessValidUntil, providerId: source.providerId,
        sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
        sourceAccessSHA256: source.sourceAccessSHA256,
        sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
        entitlementRevision: current.entitlementRevision,
        providerUpdateRevision: current.providerUpdateRevision,
        pairValidUntil: current.pairValidUntil,
        roundValidUntil: Math.min(current.roundValidUntil, source.maximumAccessValidUntil),
        entitlementAccessUntil: current.entitlementAccessUntil,
        watchPersistence: false, serverCourseDataPersistence: false,
        providerRequests: 0, paidRequestsAuthorized: 0,
      };
      for (const [key, expected] of Object.entries(expectedProof)) if (proof[key] !== expected) throw fail('WATCH_V3_PHONE_PROOF_BINDING_MISMATCH');
      if (!Number.isSafeInteger(proof.issuedAt) || proof.issuedAt > now() || proof.issuedAt < challenge.issuedAt ||
          proof.expiresAt !== challenge.expiresAt || proof.expiresAt <= now()) throw fail('WATCH_V3_PHONE_PROOF_EXPIRY_INVALID');

      const challengePayloadBytes = unb64(body.signedChallenge.payloadBase64);
      const consumed = await sequenceStore.consume({ challengeId: challenge.challengeId, sequence: challenge.sequence,
        sourceAccessSchemaVersion: source.sourceAccessSchemaVersion,
        sourceAccessSHA256: source.sourceAccessSHA256,
        sourceAccessSignerKeyId: source.sourceAccessSignerKeyId,
        payloadSHA256: sha(challengePayloadBytes), holesSnapshotSHA256: challenge.holesSnapshotSHA256,
        phoneProofSHA256: parsedProof.proofSHA256 });
      if (consumed !== true) throw fail('WATCH_V3_CHALLENGE_REPLAY_OR_STALE');
      const issuedAt = now();
      const expiresAt = Math.min(source.sourceExpiresAt,
        source.sourceAccessValidUntil, current.pairValidUntil, current.roundValidUntil,
        current.entitlementAccessUntil, Date.parse(current.phoneEnrollmentExpiresAt), Date.parse(current.phoneCertificateExpiresAt));
      const payload = metadataForChallenge({ current, source, body: challenge, sequence: challenge.sequence, issuedAt, expiresAt });
      if (!exact(payload, AUTH_KEYS)) throw fail('WATCH_V3_AUTHORIZATION_SCHEMA_INVALID');
      const signedAuthorization = await signMetadata(payload);
      if (signedAuthorization?.algorithm !== 'ECDSA-SHA256') throw fail('WATCH_V3_AUTHORIZATION_SIGNING_FAILED');
      // Session 3's bridge consumes a convenience context alongside the
      // signed envelope. It is only a projection; clients verify equality
      // against the signed payload before trusting it.
      const context = Object.fromEntries([
        'memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope',
        'pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence',
        'courseId','teeId','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256',
        'sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','providerId',
        'sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId',
        'entitlementRevision','providerUpdateRevision','pairValidUntil',
        'roundValidUntil','entitlementAccessUntil','issuedAt','expiresAt',
      ].map(key => [key, payload[key]]));
      return respond(200, { schemaVersion: 'soulgolf.scorecard-watch.authorization-response.v3', signedAuthorization, context,
        providerRequests: 0, paidRequestsAuthorized: 0 });
    }
  };
}

export const SOULGOLF_WATCH_DIRECT_V3 = Object.freeze({ authSchema: AUTH_SCHEMA,
  challengeSchema: CHALLENGE_SCHEMA, proofSchema: PROOF_SCHEMA, authorizationKeys: Object.freeze([...AUTH_KEYS]),
  proofKeys: Object.freeze([...PROOF_KEYS]) });
