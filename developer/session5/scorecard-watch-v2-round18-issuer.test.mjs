import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, sign as signBytes } from 'node:crypto';
import { signedMetadata, verifySignedMetadata } from './development-enrollment-v2.mjs';
import { createScorecardWatchV2Round18Issuer, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE } from './scorecard-watch-v2-round18-issuer.mjs';
import { createVerifiedScorecardWatchV2SourceResolver } from './scorecard-watch-v2-source-resolver.mjs';
import { SCORECARD_WATCH_V2_ROUND18_FIELDS, scorecardWatchV2AttributionSHA256, scorecardWatchV2Round18SnapshotSHA256, validateScorecardWatchV2Round18Permission } from './scorecard-watch-v2-round18.mjs';

const dir = await mkdtemp(join(tmpdir(), 'watch-v2-round18-issuer-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const openssl = (...args) => execFileSync('/usr/bin/openssl', args, { cwd: dir, stdio: 'ignore' });
openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key');
openssl('req', '-new', '-x509', '-key', 'ca.key', '-out', 'ca.crt', '-days', '1', '-subj', '/CN=SYNTHETIC-WATCH-ISSUER');
openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'phone.key');
openssl('req', '-new', '-x509', '-key', 'phone.key', '-out', 'phone.crt', '-days', '1', '-subj', '/CN=SYNTHETIC-WATCH-PHONE');
openssl('x509', '-in', 'phone.crt', '-outform', 'DER', '-out', 'phone.der');
const caKey = await readFile(join(dir, 'ca.key')), ca = await readFile(join(dir, 'ca.crt'));
const phoneKey = await readFile(join(dir, 'phone.key')), phoneDER = await readFile(join(dir, 'phone.der'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sortJSON = value => Array.isArray(value) ? value.map(sortJSON) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sortJSON(value[k])])) : value;
const now = Date.now(), memberScope = '10000000-0000-4000-8000-000000000001', publicId = '2XS4FGGP';
const holes = Array.from({ length: 18 }, (_, i) => ({ id: `hole-${i + 1}`, number: i + 1, par: i % 3 === 0 ? 3 : 4, scorecardDistance: 300 + i * 5, distanceUnit: 'yd' }));
const attribution = { providerName: 'Golf Intelligence', disclosure: 'Synthetic test attribution.' };
const trusted = {
  memberScope, publicId, phoneInstallationScope: 'phone-01', phoneCertificateSHA256: sha(phoneDER), phoneCertificateDER: new Uint8Array(phoneDER),
  phoneEnrollmentExpiresAt: now + 86400000, phoneCertificateExpiresAt: now + 86400000,
  watchInstallationScope: 'watch-00000000-0000-4000-8000-000000000001', pairingBindingSHA256: 'a'.repeat(64),
  pairGeneration: 1, pairRevision: 2, pairValidUntil: now + 3600000, roundId: 'round-01', roundRevision: 4,
  roundValidUntil: now + 3 * 3600000, selectedTeeId: 'blue', entitlementRevision: 3, entitlementAccessUntil: now + 86400000,
  providerUpdateRevision: 2, providerUpdateSequence: 0, sourcePermissionSHA256: 'b'.repeat(64), sourceNormalizedSHA256: 'c'.repeat(64),
  sourceFetchedAt: now - 1000, sourceExpiresAt: now + 30 * 86400000, bindingSHA256: 'd'.repeat(64),
};
const sourceVerified = { sourcePermissionSHA256: trusted.sourcePermissionSHA256, sourceAcquisitionSHA256: 'e'.repeat(64),
  sourceNormalizedSHA256: trusted.sourceNormalizedSHA256, sourceFetchedAt: trusted.sourceFetchedAt, sourceExpiresAt: trusted.sourceExpiresAt,
  sourceAccessValidUntil: now + 8 * 3600000, maximumAccessValidUntil: now + 2 * 3600000,
  attributionEnvelopeSHA256: trusted.sourcePermissionSHA256, attributionSourceEvidenceSHA256: '9'.repeat(64),
  effectiveRoundValidUntil: now + 2 * 3600000 };
const source = { pinnedCA: ca, verifiedSnapshots: { permission: { attribution, signedEnvelopeSHA256: trusted.sourcePermissionSHA256,
  attributionSourceEvidenceSHA256: sourceVerified.attributionSourceEvidenceSHA256 }, acquisition: {}, access: {} }, verifiedSource: sourceVerified };
function makeHarness({ stale = false, consumeAllowed = true } = {}) {
  let current = structuredClone(trusted), reserved, finalized, consumed = false, consumeCalls = 0, staleNow = stale;
  const contextAdapters = {
    verifyMember: async () => ({ id: memberScope }),
    loadTrustedChallengeContext: async () => structuredClone(staleNow ? { ...current, roundRevision: current.roundRevision + 1 } : current),
    assertCurrentWatchV2Context: ({ expected, current: actual }) => { if (expected.bindingSHA256 !== actual.bindingSHA256 || expected.roundRevision !== actual.roundRevision) throw Error('WATCH_V2_CONTEXT_STALE'); },
    createTrustedRound18ChallengeContext: async ({ trustedContext, verifiedScorecard }) => ({ ...trustedContext,
      holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(verifiedScorecard.holes), attributionSHA256: scorecardWatchV2AttributionSHA256(attribution),
      sourceAccessValidUntil: sourceVerified.sourceAccessValidUntil, sourceAcquisitionSHA256: sourceVerified.sourceAcquisitionSHA256,
      maximumAccessValidUntil: sourceVerified.maximumAccessValidUntil, roundValidUntil: sourceVerified.effectiveRoundValidUntil }),
    validateVerifiedScorecardRound18: async ({ trustedContext, verifiedScorecard }) => {
      assert.equal(trustedContext.holesSnapshotSHA256, scorecardWatchV2Round18SnapshotSHA256(verifiedScorecard.holes));
      return { ...verifiedScorecard, attribution, holesSnapshotSHA256: trustedContext.holesSnapshotSHA256,
        roundValidUntil: trustedContext.roundValidUntil };
    },
  };
  const sequenceStore = {
    reserve: async input => { reserved = input; return 8; },
    finalize: async value => { finalized = value; return true; },
    consume: async value => { consumeCalls++; if (!consumeAllowed || consumed || value.challengeId !== reserved.challengeId) return false; consumed = true; return true; },
  };
  const handler = createScorecardWatchV2Round18Issuer({ enabled: true, contextAdapters,
    resolveTrustedSource: async () => source, sequenceStore, verifyDevice: async () => true,
    signingKeyProvider: async () => Buffer.from(caKey), now: () => now });
  return { handler, contextAdapters, setStale(value = true) { staleNow = value; }, get state() { return { reserved, finalized, consumed, consumeCalls }; } };
}
async function call(handler, url, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]); Object.assign(req, { method: 'POST', url,
    headers: { authorization: 'Bearer synthetic' }, socket: { encrypted: true, authorized: true, getPeerCertificate: () => ({ raw: phoneDER }) } });
  let text = ''; const res = new Writable({ write(chunk, enc, cb) { text += chunk; cb(); } });
  res.writeHead = status => { res.statusCode = status; res.headersSent = true; }; await handler(req, res);
  return { status: res.statusCode, body: JSON.parse(text) };
}
function createPhoneProof(signedChallenge) {
  const c = verifySignedMetadata(signedChallenge, ca), challengeBytes = Buffer.from(signedChallenge.payloadBase64, 'base64');
  const holesSnapshotSHA256 = scorecardWatchV2Round18SnapshotSHA256(holes), attributionSHA256 = scorecardWatchV2AttributionSHA256(attribution);
  const payload = { schemaVersion: 'soulgolf.device-local-scorecard-round18-proof.v1', canonicalization: 'sorted-keys-utf8-v1',
    purpose: 'soulgolf.scorecard-watch.v2.device-local-round18-proof', challengeId: c.challengeId,
    challengeNonceSHA256: sha(Buffer.from(c.nonceBase64, 'base64')), challengePayloadSHA256: sha(challengeBytes),
    challengeIssuedAt: c.issuedAt, challengeExpiresAt: c.expiresAt, issuedAt: now,
    expiresAt: Math.min(c.expiresAt, c.sourceExpiresAt, c.sourceAccessValidUntil), memberScope, phoneInstallationScope: trusted.phoneInstallationScope,
    phoneCertificateSHA256: sha(phoneDER), phonePublicKeyX963SHA256: sha((awaitlessPhonePublicKey()).export({ format: 'der', type: 'spki' })),
    watchInstallationScope: c.watchInstallationScope, pairingBindingSHA256: c.pairingBindingSHA256, pairGeneration: c.pairGeneration,
    pairRevision: c.pairRevision, roundId: c.roundId, roundRevision: c.roundRevision, sequence: c.sequence,
    pairValidUntil: c.pairValidUntil, roundValidUntil: c.roundValidUntil, entitlementRevision: c.entitlementRevision,
    providerUpdateRevision: c.providerUpdateRevision, entitlementAccessUntil: c.entitlementAccessUntil, publicId,
    attributionEnvelopeSHA256: c.attributionEnvelopeSHA256, attributionSourceEvidenceSHA256: c.attributionSourceEvidenceSHA256,
    sourcePermissionSHA256: c.sourcePermissionSHA256, sourceAcquisitionSHA256: c.sourceAcquisitionSHA256,
    sourceNormalizedSHA256: c.sourceNormalizedSHA256, sourceFetchedAt: c.sourceFetchedAt, sourceExpiresAt: c.sourceExpiresAt,
    sourceAccessValidUntil: c.sourceAccessValidUntil, course: { id: c.courseId, name: 'Stony Ford' }, tee: { id: c.teeId, name: 'Blue' }, holes,
    holesSnapshotSHA256, attributionSHA256, attribution, assetReferences: [], allowedFields: SCORECARD_WATCH_V2_ROUND18_FIELDS,
    deviceLocalSource: true, watchPersistence: false, serverPersistence: false, providerRequests: 0, paidRequestsAuthorized: 0 };
  const bytes = Buffer.from(JSON.stringify(sortJSON(payload)));
  return { algorithm: 'ECDSA-SHA256', payloadBase64: bytes.toString('base64'), signatureBase64: signBytes('sha256', bytes, phoneKey).toString('base64') };
}
// Certificate public key is cached from synthetic fixture; no production key material is used.
const phonePublicKey = (await import('node:crypto')).X509Certificate ? new (await import('node:crypto')).X509Certificate(phoneDER).publicKey : null;
function awaitlessPhonePublicKey() { return phonePublicKey; }
const snapshots = { publicId, installationScope: trusted.phoneInstallationScope, signedPermission: { synthetic: 'permission' },
  signedAcquisition: { synthetic: 'acquisition' }, signedAccess: { synthetic: 'access' } };

test('disabled route fails closed without touching challenge store', async () => {
  const h = createScorecardWatchV2Round18Issuer();
  const result = await call(h, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(result.status, 423);
});

test('missing or invalid signed cache permission is denied before challenge reservation', async () => {
  const h = makeHarness();
  const missing = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { publicId, installationScope: trusted.phoneInstallationScope,
    signedAcquisition: snapshots.signedAcquisition, signedAccess: snapshots.signedAccess, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(missing.status, 403); assert.equal(missing.body.reason, 'WATCH_V2_ROUND18_REQUEST_INVALID'); assert.equal(h.state.reserved, undefined);
  const actualResolver = createVerifiedScorecardWatchV2SourceResolver({ pinnedCA: ca,
    contextAdapters: { loadTrustedChallengeContext: async () => trusted, validateVerifiedScorecardSelection: () => null },
    validateSourceSnapshots: async () => ({}) });
  const realPathHarness = createScorecardWatchV2Round18Issuer({ enabled: true,
    contextAdapters: makeHarness().contextAdapters, resolveTrustedSource: actualResolver,
    sequenceStore: { reserve: async () => { throw Error('must not reserve'); }, finalize: async () => false, consume: async () => false },
    verifyDevice: async () => true, signingKeyProvider: async () => Buffer.from(caKey), now: () => now });
  const invalid = await call(realPathHarness, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { ...snapshots,
    signedPermission: { algorithm: 'ECDSA-SHA256', payloadBase64: Buffer.from('{}').toString('base64'), signatureBase64: Buffer.alloc(64).toString('base64') },
    holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(invalid.status, 403); assert.equal(invalid.body.reason, 'SIGNED_METADATA_INVALID');
});

test('synthetic route issues challenge, verifies phone proof, atomically consumes once and signs all 18 holes', async () => {
  const h = makeHarness();
  const challenge = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(challenge.status, 200, JSON.stringify(challenge.body)); assert.equal(h.state.finalized.payloadSHA256.length, 64);
  assert.equal(h.state.reserved.roundValidUntil, now + 2 * 3600000);
  const decodedChallenge = verifySignedMetadata(challenge.body.signedChallenge, ca);
  assert.equal(decodedChallenge.roundValidUntil, h.state.reserved.roundValidUntil);
  assert.equal(decodedChallenge.attributionEnvelopeSHA256, sourceVerified.attributionEnvelopeSHA256);
  assert.equal(decodedChallenge.attributionSourceEvidenceSHA256, sourceVerified.attributionSourceEvidenceSHA256);
  const phoneProof = createPhoneProof(challenge.body.signedChallenge);
  const authorized = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE, { ...snapshots, signedChallenge: challenge.body.signedChallenge, phoneProof });
  assert.equal(authorized.status, 200, JSON.stringify(authorized.body)); assert.equal(h.state.consumeCalls, 1);
  const decoded = validateScorecardWatchV2Round18Permission(verifySignedMetadata(authorized.body.signedPermission, ca), now);
  assert.equal(decoded.holes.length, 18); assert.deepEqual(decoded.assetReferences, []);
  assert.equal(decoded.roundValidUntil, sourceVerified.effectiveRoundValidUntil);
  assert.equal(decoded.attributionEnvelopeSHA256, sourceVerified.attributionEnvelopeSHA256);
  assert.equal(decoded.attributionSourceEvidenceSHA256, sourceVerified.attributionSourceEvidenceSHA256);
  assert.ok(decoded.expiresAt > decoded.challengeExpiresAt, 'proof challenge expiry must not truncate the round permission');
});

test('missing or mismatched signed attribution provenance and expired access deadline fail before reservation', async () => {
  const missing = makeHarness();
  source.verifiedSnapshots.permission.attribution = undefined;
  const deniedMissing = await call(missing.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE,
    { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(deniedMissing.status, 403);
  assert.equal(deniedMissing.body.reason, 'WATCH_V2_ROUND18_ATTRIBUTION_MISSING');
  assert.equal(missing.state.reserved, undefined);
  source.verifiedSnapshots.permission.attribution = attribution;

  const mismatch = makeHarness();
  const priorEnvelopeHash = source.verifiedSource.attributionEnvelopeSHA256;
  source.verifiedSource.attributionEnvelopeSHA256 = '0'.repeat(64);
  const deniedMismatch = await call(mismatch.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE,
    { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(deniedMismatch.status, 403);
  assert.equal(deniedMismatch.body.reason, 'WATCH_V2_ROUND18_ATTRIBUTION_PROVENANCE_INVALID');
  assert.equal(mismatch.state.reserved, undefined);
  source.verifiedSource.attributionEnvelopeSHA256 = priorEnvelopeHash;

  const stale = makeHarness();
  const priorMaximum = source.verifiedSource.maximumAccessValidUntil;
  source.verifiedSource.maximumAccessValidUntil = now;
  const deniedStale = await call(stale.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE,
    { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  assert.equal(deniedStale.status, 403);
  assert.equal(deniedStale.body.reason, 'WATCH_V2_EFFECTIVE_ROUND_DEADLINE_INVALID');
  assert.equal(stale.state.reserved, undefined);
  source.verifiedSource.maximumAccessValidUntil = priorMaximum;
});

test('tampered phone proof, replay and stale round context do not issue permission', async () => {
  const h = makeHarness();
  const challenge = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  const proof = createPhoneProof(challenge.body.signedChallenge), tampered = { ...proof, signatureBase64: Buffer.alloc(64).toString('base64') };
  const bad = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE, { ...snapshots, signedChallenge: challenge.body.signedChallenge, phoneProof: tampered });
  assert.equal(bad.status, 403); assert.equal(h.state.consumeCalls, 0);
  const valid = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE, { ...snapshots, signedChallenge: challenge.body.signedChallenge, phoneProof: proof });
  assert.equal(valid.status, 200);
  const replay = await call(h.handler, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE, { ...snapshots, signedChallenge: challenge.body.signedChallenge, phoneProof: proof });
  assert.equal(replay.status, 403);
  const stale = makeHarness();
  const staleChallenge = await call(stale.handler, SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, { ...snapshots, holesSnapshotSHA256: scorecardWatchV2Round18SnapshotSHA256(holes) });
  stale.setStale();
  const staleProof = createPhoneProof(staleChallenge.body.signedChallenge);
  const staleResult = await call(stale.handler, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE, { ...snapshots, signedChallenge: staleChallenge.body.signedChallenge, phoneProof: staleProof });
  assert.equal(staleResult.status, 403); assert.equal(stale.state.consumeCalls, 0);
});
