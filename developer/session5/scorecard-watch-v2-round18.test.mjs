import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, sign as signBytes, X509Certificate } from 'node:crypto';
import { signedMetadata } from './development-enrollment-v2.mjs';
import {
  createScorecardWatchV2Round18Permission,
  scorecardWatchV2AttributionSHA256,
  scorecardWatchV2Round18SnapshotSHA256,
  signScorecardWatchV2Round18Permission,
  validateScorecardWatchV2Round18Permission,
  verifyScorecardWatchV2Round18Permission,
  verifyDeviceLocalScorecardRound18Proof,
} from './scorecard-watch-v2-round18.mjs';

const dir = await mkdtemp(join(tmpdir(), 'scorecard-watch-round18-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const openssl = (...args) => execFileSync('/usr/bin/openssl', args, { cwd: dir, stdio: 'ignore' });
openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key');
openssl('req', '-new', '-x509', '-key', 'ca.key', '-out', 'ca.crt', '-days', '1', '-subj', '/CN=SYNTHETIC-ROUND18-ISSUER');
openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'phone.key');
openssl('req', '-new', '-x509', '-key', 'phone.key', '-out', 'phone.crt', '-days', '1', '-subj', '/CN=SYNTHETIC-ROUND18-PHONE');
openssl('x509', '-in', 'phone.crt', '-outform', 'DER', '-out', 'phone.der');
const key = await readFile(join(dir, 'ca.key'));
const ca = await readFile(join(dir, 'ca.crt'));
const phoneKey = await readFile(join(dir, 'phone.key'));
const phoneDER = await readFile(join(dir, 'phone.der'));
const phoneCert = new X509Certificate(phoneDER);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sortJSON = value => Array.isArray(value) ? value.map(sortJSON) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sortJSON(value[k])])) : value;

const now = Date.now();
const holes = Array.from({ length: 18 }, (_, index) => ({
  id: `hole-${index + 1}`, number: index + 1, par: index % 3 === 0 ? 3 : 4,
  scorecardDistance: 310 + index * 7 + 0.125, distanceUnit: 'yd',
}));
const attribution = { providerName: 'Golf Intelligence', disclosure: 'Synthetic attribution copied from verified source permission.' };
const base = {
  challengeId: 'challenge_round18_0123456789', challengePayloadSHA256: 'a'.repeat(64),
  memberScope: 'member-synthetic', phoneInstallationScope: 'phone-synthetic', phoneCertificateSHA256: 'b'.repeat(64),
  watchInstallationScope: 'watch-synthetic', pairingBindingSHA256: 'c'.repeat(64), pairGeneration: 2, pairRevision: 3,
  roundId: 'round-synthetic', roundRevision: 0, sequence: 12,
  course: { id: '2XS4FGGP', name: 'Stony Ford · Synthetic' }, tee: { id: 'blue', name: 'Blue' },
  holes, attribution,
  sourcePermissionSHA256: 'd'.repeat(64), sourceAcquisitionSHA256: 'e'.repeat(64), sourceNormalizedSHA256: 'f'.repeat(64),
  attributionEnvelopeSHA256: 'd'.repeat(64), attributionSourceEvidenceSHA256: '9'.repeat(64),
  sourceFetchedAt: now - 10_000, sourceExpiresAt: now + 600_000, accessValidUntil: now + 500_000,
  pairValidUntil: now + 450_000, roundValidUntil: now + 400_000, entitlementAccessUntil: now + 350_000,
  challengeExpiresAt: now + 60_000, entitlementRevision: 4, providerUpdateRevision: 2, issuedAt: now,
};
base.phoneCertificateSHA256 = hash(phoneDER);
const context = input => ({
  now, afterSequence: input.sequence - 1, pairingActive: true, revoked: false, entitlementActive: true,
  memberScope: input.memberScope, phoneInstallationScope: input.phoneInstallationScope,
  phoneCertificateSHA256: input.phoneCertificateSHA256, watchInstallationScope: input.watchInstallationScope,
  pairingBindingSHA256: input.pairingBindingSHA256, pairGeneration: input.pairGeneration, pairRevision: input.pairRevision,
  roundId: input.roundId, roundRevision: input.roundRevision, sequence: input.sequence,
  entitlementRevision: input.entitlementRevision, providerUpdateRevision: input.providerUpdateRevision,
  sourcePermissionSHA256: input.sourcePermissionSHA256, sourceAcquisitionSHA256: input.sourceAcquisitionSHA256,
  attributionEnvelopeSHA256: input.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: input.attributionSourceEvidenceSHA256,
  sourceNormalizedSHA256: input.sourceNormalizedSHA256, sourceFetchedAt: input.sourceFetchedAt,
  sourceExpiresAt: input.sourceExpiresAt, accessValidUntil: input.accessValidUntil, pairValidUntil: input.pairValidUntil,
  roundValidUntil: input.roundValidUntil, entitlementAccessUntil: input.entitlementAccessUntil,
  challengeExpiresAt: input.challengeExpiresAt, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(input.holes),
  courseId: input.course.id, teeId: input.tee.id, attribution: input.attribution,
});

test('round18 digest is deterministic and binds ordered, typed hole facts', () => {
  assert.equal(scorecardWatchV2Round18SnapshotSHA256(holes), scorecardWatchV2Round18SnapshotSHA256(structuredClone(holes)));
  assert.notEqual(scorecardWatchV2Round18SnapshotSHA256(holes), scorecardWatchV2Round18SnapshotSHA256([...holes.slice(1), holes[0]].map((h, i) => ({ ...h, number: i + 1 }))));
  assert.notEqual(scorecardWatchV2Round18SnapshotSHA256(holes), scorecardWatchV2Round18SnapshotSHA256(holes.map((h, i) => i === 0 ? { ...h, id: 1 } : h)));
  assert.throws(() => scorecardWatchV2Round18SnapshotSHA256(holes.slice(0, 17)), /HOLES/);
  assert.throws(() => scorecardWatchV2Round18SnapshotSHA256(holes.map((h, i) => i === 4 ? { ...h, number: 6 } : h)), /HOLE_FIELDS/);
  assert.throws(() => scorecardWatchV2Round18SnapshotSHA256(holes.map((h, i) => i === 4 ? { ...h, scorecardDistance: 1.0001 } : h)), /HOLE_FIELDS/);
});

test('signed round18 permission verifies full identity, source, round, attribution, digest and expiry context', () => {
  const signed = signScorecardWatchV2Round18Permission(base, key, now);
  const p = verifyScorecardWatchV2Round18Permission(signed, ca, context(base));
  assert.equal(p.deliveryMode, 'round18-scorecard');
  assert.equal(p.holes.length, 18);
  assert.deepEqual(p.attribution, attribution, 'provider identity remains signed internal provenance');
  assert.ok(!p.allowedFields.includes('attribution.providerName'), 'provider identity is not authorized for display');
  assert.ok(!p.allowedFields.includes('attribution.disclosure'), 'license disclosure metadata is not required as visible branding');
  assert.deepEqual(p.holes.map(h => h.number), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.deepEqual(p.assetReferences, []);
  assert.equal(p.watchPersistence, false);
  assert.equal(p.serverPersistence, false);
  assert.equal(p.expiresAt, Math.min(base.sourceExpiresAt, base.accessValidUntil, base.pairValidUntil, base.roundValidUntil, base.entitlementAccessUntil));
  assert.ok(p.expiresAt > base.challengeExpiresAt, 'the proof challenge is short-lived; the signed round permission remains valid to its independent trusted expiry');
  assert.doesNotThrow(() => validateScorecardWatchV2Round18Permission(p, base.challengeExpiresAt + 1),
    'an already consumed challenge expiring must not interrupt the still-valid round permission');
});

test('wrong member, phone, Watch, pair generation, round, sequence, source, tee, attribution or expiry fails closed', () => {
  const signed = signScorecardWatchV2Round18Permission(base, key, now);
  const good = context(base);
  for (const change of [
    { memberScope: 'other' }, { phoneInstallationScope: 'other' }, { watchInstallationScope: 'other' },
    { pairingBindingSHA256: '0'.repeat(64) }, { pairGeneration: 3 }, { pairRevision: 4 },
    { roundId: 'other' }, { roundRevision: 1 }, { sequence: 11 }, { sourceNormalizedSHA256: '0'.repeat(64) },
    { sourcePermissionSHA256: '0'.repeat(64) }, { sourceAcquisitionSHA256: '0'.repeat(64) },
    { teeId: 'other' }, { attribution: { ...attribution, disclosure: 'other' } },
    { pairingActive: false }, { revoked: true }, { entitlementActive: false },
  ]) assert.throws(() => verifyScorecardWatchV2Round18Permission(signed, ca, { ...good, ...change }));
});

test('challenge/source/pair/round/access expiry bounds the signed permission and expired context is rejected', async () => {
  const input = { ...base, pairValidUntil: now + 20_000, challengeExpiresAt: now + 30_000 };
  const signed = signScorecardWatchV2Round18Permission(input, key, now);
  const p = validateScorecardWatchV2Round18Permission((await import('./development-enrollment-v2.mjs')).verifySignedMetadata(signed, ca), now);
  assert.equal(p.expiresAt, input.pairValidUntil);
  assert.throws(() => validateScorecardWatchV2Round18Permission(p, input.pairValidUntil), /EXPIRY/);
});

test('non-empty asset references and tampered signed payload are rejected', () => {
  assert.throws(() => createScorecardWatchV2Round18Permission({ ...base, assetReferences: [{ id: 'unapproved-map' }] }, now), /ASSETS_UNAPPROVED/);
  const signed = signScorecardWatchV2Round18Permission(base, key, now);
  const decoded = JSON.parse(Buffer.from(signed.payloadBase64, 'base64').toString('utf8'));
  decoded.holes[0].par = 6;
  const tampered = { ...signed, payloadBase64: Buffer.from(JSON.stringify(decoded)).toString('base64') };
  assert.throws(() => verifyScorecardWatchV2Round18Permission(tampered, ca, context(base)));
});

test('cache-derived round18 phone proof verifies challenge, enrolled certificate, source and pair bindings once', async () => {
  const snapshot = scorecardWatchV2Round18SnapshotSHA256(holes);
  const challengePayload = {
    schemaVersion: 'soulgolf.device-local-scorecard-round18-proof-challenge.v1',
    challengeId: 'challenge_round18_phoneproof_123', nonceBase64: Buffer.alloc(32, 11).toString('base64'),
    memberScope: base.memberScope, phoneInstallationScope: base.phoneInstallationScope,
    phoneCertificateSHA256: hash(phoneDER), watchInstallationScope: base.watchInstallationScope,
    pairingBindingSHA256: base.pairingBindingSHA256, pairGeneration: base.pairGeneration, pairRevision: base.pairRevision,
    roundId: base.roundId, roundRevision: base.roundRevision, sequence: base.sequence,
    pairValidUntil: base.pairValidUntil, roundValidUntil: base.roundValidUntil,
    entitlementRevision: base.entitlementRevision, providerUpdateRevision: base.providerUpdateRevision,
    entitlementAccessUntil: base.entitlementAccessUntil,
    attributionEnvelopeSHA256: base.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: base.attributionSourceEvidenceSHA256,
    publicId: base.course.id, courseId: base.course.id, teeId: base.tee.id,
    sourcePermissionSHA256: base.sourcePermissionSHA256, sourceAcquisitionSHA256: base.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: base.sourceNormalizedSHA256, sourceFetchedAt: base.sourceFetchedAt,
    sourceExpiresAt: base.sourceExpiresAt, sourceAccessValidUntil: base.accessValidUntil,
    holesSnapshotSHA256: snapshot, attributionSHA256: scorecardWatchV2AttributionSHA256(attribution), issuedAt: now - 1000, expiresAt: now + 50_000,
  };
  const signedChallenge = signedMetadata(challengePayload, key);
  const challengeBytes = Buffer.from(signedChallenge.payloadBase64, 'base64');
  const phonePublicKeyX963SHA256 = hash(phoneCert.publicKey.export({ format: 'der', type: 'spki' }));
  const proofPayload = {
    schemaVersion: 'soulgolf.device-local-scorecard-round18-proof.v1', canonicalization: 'sorted-keys-utf8-v1',
    purpose: 'soulgolf.scorecard-watch.v2.device-local-round18-proof', challengeId: challengePayload.challengeId,
    challengeNonceSHA256: hash(Buffer.from(challengePayload.nonceBase64, 'base64')),
    challengePayloadSHA256: hash(challengeBytes), challengeIssuedAt: challengePayload.issuedAt,
    challengeExpiresAt: challengePayload.expiresAt, issuedAt: now,
    expiresAt: Math.min(challengePayload.expiresAt, base.sourceExpiresAt, base.accessValidUntil),
    memberScope: base.memberScope, phoneInstallationScope: base.phoneInstallationScope,
    phoneCertificateSHA256: hash(phoneDER), phonePublicKeyX963SHA256,
    watchInstallationScope: base.watchInstallationScope, pairingBindingSHA256: base.pairingBindingSHA256,
    pairGeneration: base.pairGeneration, pairRevision: base.pairRevision, roundId: base.roundId,
    roundRevision: base.roundRevision, sequence: base.sequence, pairValidUntil: base.pairValidUntil,
    roundValidUntil: base.roundValidUntil, entitlementRevision: base.entitlementRevision,
    providerUpdateRevision: base.providerUpdateRevision, entitlementAccessUntil: base.entitlementAccessUntil,
    attributionEnvelopeSHA256: base.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: base.attributionSourceEvidenceSHA256,
    publicId: base.course.id,
    sourcePermissionSHA256: base.sourcePermissionSHA256, sourceAcquisitionSHA256: base.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: base.sourceNormalizedSHA256, sourceFetchedAt: base.sourceFetchedAt,
    sourceExpiresAt: base.sourceExpiresAt, sourceAccessValidUntil: base.accessValidUntil,
    course: base.course, tee: base.tee, holes, holesSnapshotSHA256: snapshot, attributionSHA256: scorecardWatchV2AttributionSHA256(attribution), attribution, assetReferences: [],
    allowedFields: ['course.id','course.name','tee.id','tee.name','holes[].id','holes[].number','holes[].par',
      'holes[].scorecardDistance','holes[].distanceUnit','assetReferences'],
    deviceLocalSource: true, watchPersistence: false, serverPersistence: false, providerRequests: 0, paidRequestsAuthorized: 0,
  };
  const proofBytes = Buffer.from(JSON.stringify(sortJSON(proofPayload)));
  const proof = { algorithm: 'ECDSA-SHA256', payloadBase64: proofBytes.toString('base64'), signatureBase64: signBytes('sha256', proofBytes, phoneKey).toString('base64') };
  const expectedContext = {
    ...challengePayload, attribution, pairingActive: true, revoked: false, entitlementActive: true,
    afterSequence: base.sequence - 1,
  };
  let consumed = false;
  const consumeChallenge = async record => {
    assert.equal(record.challengeId, challengePayload.challengeId);
    assert.equal(record.sequence, base.sequence);
    assert.equal(record.holesSnapshotSHA256, snapshot);
    if (consumed) return false;
    consumed = true;
    return true;
  };
  const verified = await verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER: phoneDER, signedChallenge, pinnedCA: ca,
    context: { ...expectedContext, consumeChallenge }, now });
  assert.equal(verified.holes.length, 18);
  assert.equal(consumed, true);
  await assert.rejects(() => verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER: phoneDER, signedChallenge, pinnedCA: ca,
    context: { ...expectedContext, consumeChallenge }, now }), /REPLAY/);
});

test('wrong signed context, tampered source, Watch binding, holes or expired challenge cannot consume the nonce', async () => {
  const snapshot = scorecardWatchV2Round18SnapshotSHA256(holes);
  const challengePayload = {
    schemaVersion: 'soulgolf.device-local-scorecard-round18-proof-challenge.v1',
    challengeId: 'challenge_round18_reject_123456', nonceBase64: Buffer.alloc(32, 12).toString('base64'),
    memberScope: base.memberScope, phoneInstallationScope: base.phoneInstallationScope, phoneCertificateSHA256: hash(phoneDER),
    watchInstallationScope: base.watchInstallationScope, pairingBindingSHA256: base.pairingBindingSHA256,
    pairGeneration: base.pairGeneration, pairRevision: base.pairRevision, roundId: base.roundId,
    roundRevision: base.roundRevision, sequence: base.sequence + 1, pairValidUntil: base.pairValidUntil,
    roundValidUntil: base.roundValidUntil, entitlementRevision: base.entitlementRevision,
    providerUpdateRevision: base.providerUpdateRevision, entitlementAccessUntil: base.entitlementAccessUntil,
    attributionEnvelopeSHA256: base.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: base.attributionSourceEvidenceSHA256,
    publicId: base.course.id,
    courseId: base.course.id, teeId: base.tee.id, sourcePermissionSHA256: base.sourcePermissionSHA256,
    sourceAcquisitionSHA256: base.sourceAcquisitionSHA256, sourceNormalizedSHA256: base.sourceNormalizedSHA256,
    sourceFetchedAt: base.sourceFetchedAt, sourceExpiresAt: base.sourceExpiresAt, sourceAccessValidUntil: base.accessValidUntil,
    holesSnapshotSHA256: snapshot, attributionSHA256: scorecardWatchV2AttributionSHA256(attribution), issuedAt: now - 1000, expiresAt: now + 50_000,
  };
  const signedChallenge = signedMetadata(challengePayload, key), challengeBytes = Buffer.from(signedChallenge.payloadBase64, 'base64');
  const phonePublicKeyX963SHA256 = hash(phoneCert.publicKey.export({ format: 'der', type: 'spki' }));
  const proofPayload = {
    schemaVersion: 'soulgolf.device-local-scorecard-round18-proof.v1', canonicalization: 'sorted-keys-utf8-v1',
    purpose: 'soulgolf.scorecard-watch.v2.device-local-round18-proof', challengeId: challengePayload.challengeId,
    challengeNonceSHA256: hash(Buffer.from(challengePayload.nonceBase64, 'base64')), challengePayloadSHA256: hash(challengeBytes),
    challengeIssuedAt: challengePayload.issuedAt, challengeExpiresAt: challengePayload.expiresAt, issuedAt: now,
    expiresAt: Math.min(challengePayload.expiresAt, base.sourceExpiresAt, base.accessValidUntil),
    memberScope: base.memberScope, phoneInstallationScope: base.phoneInstallationScope, phoneCertificateSHA256: hash(phoneDER),
    phonePublicKeyX963SHA256, watchInstallationScope: base.watchInstallationScope, pairingBindingSHA256: base.pairingBindingSHA256,
    pairGeneration: base.pairGeneration, pairRevision: base.pairRevision, roundId: base.roundId,
    roundRevision: base.roundRevision, sequence: challengePayload.sequence, pairValidUntil: base.pairValidUntil,
    roundValidUntil: base.roundValidUntil, entitlementRevision: base.entitlementRevision,
    providerUpdateRevision: base.providerUpdateRevision, entitlementAccessUntil: base.entitlementAccessUntil,
    attributionEnvelopeSHA256: base.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: base.attributionSourceEvidenceSHA256,
    publicId: base.course.id,
    sourcePermissionSHA256: base.sourcePermissionSHA256, sourceAcquisitionSHA256: base.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: base.sourceNormalizedSHA256, sourceFetchedAt: base.sourceFetchedAt,
    sourceExpiresAt: base.sourceExpiresAt, sourceAccessValidUntil: base.accessValidUntil,
    course: base.course, tee: base.tee, holes, holesSnapshotSHA256: snapshot, attributionSHA256: scorecardWatchV2AttributionSHA256(attribution), attribution, assetReferences: [],
    allowedFields: ['course.id','course.name','tee.id','tee.name','holes[].id','holes[].number','holes[].par',
      'holes[].scorecardDistance','holes[].distanceUnit','assetReferences'],
    deviceLocalSource: true, watchPersistence: false, serverPersistence: false, providerRequests: 0, paidRequestsAuthorized: 0,
  };
  const proofBytes = Buffer.from(JSON.stringify(sortJSON(proofPayload)));
  const proof = { algorithm: 'ECDSA-SHA256', payloadBase64: proofBytes.toString('base64'), signatureBase64: signBytes('sha256', proofBytes, phoneKey).toString('base64') };
  let consumeCalls = 0;
  const consumeChallenge = async () => { consumeCalls++; return true; };
  const context = { ...challengePayload, attribution, pairingActive: true, revoked: false, entitlementActive: true,
    afterSequence: challengePayload.sequence, consumeChallenge };
  await assert.rejects(() => verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER: phoneDER, signedChallenge, pinnedCA: ca, context, now }), /INVALID/);
  await assert.rejects(() => verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER: phoneDER, signedChallenge, pinnedCA: ca,
    context: { ...context, sourceNormalizedSHA256: '0'.repeat(64), afterSequence: 0 }, now }), /INVALID/);
  await assert.rejects(() => verifyDeviceLocalScorecardRound18Proof({ proof, phoneCertificateDER: phoneDER, signedChallenge, pinnedCA: ca,
    context: { ...context, pairingBindingSHA256: '0'.repeat(64), afterSequence: 0 }, now }), /INVALID/);
  assert.equal(consumeCalls, 0);
});
