import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { createSoulGolfWatchDirectV3Issuer, SOULGOLF_WATCH_DIRECT_V3 } from './soulgolf-watch-direct-v3-core.mjs';

function validateVerifiedWatchDirectV3Source({trustedContext:c,permission,acquisition,access,now=Date.now()}={}){
  const bad=()=>{throw Object.assign(new Error('WATCH_V3_SOURCE_SNAPSHOT_MISMATCH'),{code:'WATCH_V3_SOURCE_SNAPSHOT_MISMATCH'});};
  if(!c||c.coursePayloadAvailable!==false||permission?.schemaVersion!=='soulgolf.device-course-cache-permission.v1'||
    permission.sourceClass!=='STRACKA_INTERNAL'||permission.endpoint!=='/courses/getCourseGroupDetail'||permission.publicId!==c.publicId||
    permission.memberScope!==c.memberScope||permission.installationScope!==c.phoneInstallationScope||permission.devicePersistence!==true||
    permission.serverPersistence!==false||permission.maximumRetentionMs!==365*24*60*60*1000||
    permission.signedEnvelopeSHA256!==c.sourcePermissionSHA256||
    acquisition?.schemaVersion!=='soulgolf.course-device-cache-acquisition.v1'||acquisition.publicId!==c.publicId||
    acquisition.permissionSHA256!==c.sourcePermissionSHA256||acquisition.normalizedSHA256!==c.sourceNormalizedSHA256||
    acquisition.fetchedAt!==c.sourceFetchedAt||acquisition.expiresAt!==c.sourceExpiresAt||
    access?.schemaVersion!=='soulgolf.course-cache-access.v2'||access.decision!=='allow'||access.purge!==false||
    access.publicId!==c.publicId||access.memberScope!==c.memberScope||access.installationScope!==c.phoneInstallationScope||
    access.providerStatusActive!==true||access.accountActive!==true||access.memberActive!==true||access.deviceActive!==true||
    access.memberEntitlementRevision!==c.entitlementRevision||access.providerUpdateSequence!==c.providerUpdateSequence||
    !Number.isSafeInteger(access.validUntil)||access.validUntil<=now||c.sourceExpiresAt<=now)bad();
  return {cryptographicallyVerified:true,publicId:c.publicId,memberScope:c.memberScope,installationScope:c.phoneInstallationScope,
    providerId:'STRACKA_GI',sourcePermissionSHA256:c.sourcePermissionSHA256,sourceAcquisitionSHA256:acquisition.signedEnvelopeSHA256,
    sourceNormalizedSHA256:c.sourceNormalizedSHA256,sourceFetchedAt:c.sourceFetchedAt,sourceExpiresAt:c.sourceExpiresAt,
    sourceAccessValidUntil:access.validUntil,sourceAccessSchemaVersion:access.schemaVersion,
    sourceAccessSHA256:access.signedEnvelopeSHA256,sourceAccessSignerKeyId:access.signerKeyId,
    providerUpdateSequence:c.providerUpdateSequence,maximumAccessValidUntil:Math.min(access.validUntil,c.sourceExpiresAt,c.entitlementAccessUntil,
      Date.parse(c.phoneEnrollmentExpiresAt),Date.parse(c.phoneCertificateExpiresAt),c.pairValidUntil,c.roundValidUntil)};
}

const NOW = Date.parse('2026-11-25T16:00:00.000Z');
const MEMBER = '71b11ff0-98a1-4150-8635-af480f17a307';
const INSTALL = 'owner-iphone';
const WATCH = 'watch-11111111-1111-4111-8111-111111111111';
const sha = value => createHash('sha256').update(value).digest('hex');
const pointFrom = key => key.export({ format: 'der', type: 'spki' }).subarray(-65);
const base64 = value => Buffer.from(value).toString('base64');
const sortedJSON = value => Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))));
const envelope = payload => ({ algorithm: 'ECDSA-SHA256', payloadBase64: base64(Buffer.from(JSON.stringify(payload))), signatureBase64: base64(Buffer.from('synthetic-envelope-signature')) });

function fixture({ publicId = '2XS4FGGP', mutateContext = context => context, mutateSource = source => source, consumeResult = true } = {}) {
  const phone = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const signer = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const point = pointFrom(phone.publicKey), phonePublicKeyX963Base64 = base64(point);
  const expires = NOW + 100_000;
  const fetched = NOW - 1000;
  const context = {
    memberScope: MEMBER, phoneInstallationScope: INSTALL, publicId,
    coursePayloadAvailable: false, phoneCertificateSHA256: 'a'.repeat(64),
    phonePublicKeyX963Base64, phonePublicKeyX963SHA256: sha(point),
    phoneEnrollmentExpiresAt: new Date(expires).toISOString(), phoneCertificateExpiresAt: new Date(expires).toISOString(),
    watchInstallationScope: WATCH, pairingBindingSHA256: 'b'.repeat(64), pairGeneration: 1, pairRevision: 2, pairActive: true,
    pairValidUntil: expires, entitlementKey: 'soulanova_all_access', entitlementActive: true,
    entitlementRevision: 4, entitlementAccessUntil: expires, providerUpdateRevision: 3, providerActive: true,
    roundId: 'round-18-unique', roundRevision: 7, roundValidUntil: expires,
    roundActive: true, selectedCourseId: publicId, selectedTeeId: 'blue-tee',
    sourcePermissionSHA256: 'c'.repeat(64), sourceNormalizedSHA256: 'd'.repeat(64),
    sourceFetchedAt: fetched, sourceExpiresAt: fetched + 365 * 24 * 60 * 60 * 1000,
    providerUpdateSequence: 9,
  };
  const source = {
    cryptographicallyVerified: true, providerId: 'STRACKA_GI', publicId, memberScope: MEMBER,
    installationScope: INSTALL, sourcePermissionSHA256: 'c'.repeat(64), sourceAcquisitionSHA256: 'e'.repeat(64),
    sourceNormalizedSHA256: 'd'.repeat(64), sourceFetchedAt: fetched,
    sourceExpiresAt: fetched + 365 * 24 * 60 * 60 * 1000, sourceAccessValidUntil: expires,
    sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',sourceAccessSHA256:'f'.repeat(64),
    sourceAccessSignerKeyId:'1'.repeat(64),providerUpdateSequence: 9,
    maximumAccessValidUntil: expires,
  };
  let sequence = 0, consumeCalls = 0, reserveCalls = 0, finalizeCalls = 0, signCalls = 0, consumed = false;
  let finalizedBinding = null, consumedBinding = null;
  const contextReader = async () => mutateContext({ ...context });
  const issuer = createSoulGolfWatchDirectV3Issuer({
    enabled: true,
    now: () => NOW,
    random: length => new Uint8Array(length).fill(11),
    verifyMember: async token => token === 'test-bearer' ? { id: MEMBER, is_anonymous: false } : null,
    loadTrustedContext: contextReader,
    verifySourceEnvelopes: async input => {
      assert.equal(input.memberScope, MEMBER);
      assert.equal('holes' in input, false);
      return mutateSource({ ...source });
    },
    sequenceStore: {
      async reserve(record) {
        reserveCalls++;
        assert.equal(record.memberId, MEMBER);
        assert.equal('memberScope' in record, false);
        assert.equal('holes' in record, false);
        assert.deepEqual(Object.keys(record).sort(), [
          'sourceAccessSHA256','sourceAccessSchemaVersion','sourceAccessSignerKeyId','challengeId','courseId','entitlementAccessUntil','entitlementRevision','expiresAt',
          'holesSnapshotSHA256','issuedAt','memberId','nonceSHA256','pairGeneration','pairRevision',
          'pairingBindingSHA256','phoneCertificateSHA256','phoneInstallationScope','providerUpdateRevision',
          'providerUpdateSequence','publicId','roundId','roundRevision','roundValidUntil','sourceAccessValidUntil',
          'sourceAcquisitionSHA256','sourceExpiresAt','sourceFetchedAt','sourceNormalizedSHA256',
          'sourcePermissionSHA256','teeId','watchInstallationScope',
        ].sort());
        return ++sequence;
      },
      async finalize(record) {
        finalizeCalls++;
        finalizedBinding = Object.fromEntries(['sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId'].map(key=>[key,record[key]]));
        assert.deepEqual(finalizedBinding,{sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,
          sourceAccessSHA256:source.sourceAccessSHA256,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId});
        return true;
      },
      async consume(record) {
        consumeCalls++;
        consumedBinding = Object.fromEntries(['sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId'].map(key=>[key,record[key]]));
        assert.deepEqual(consumedBinding,{sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,
          sourceAccessSHA256:source.sourceAccessSHA256,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId});
        if (!consumeResult || consumed) return false; consumed = true; return true;
      },
    },
    signMetadata: async payload => {
      signCalls++;
      const bytes = Buffer.from(JSON.stringify(payload));
      return { algorithm: 'ECDSA-SHA256', payloadBase64: base64(bytes), signatureBase64: base64(sign('sha256', bytes, signer.privateKey)) };
    },
    verifyChallenge: async signed => {
      const payload = Buffer.from(signed.payloadBase64, 'base64');
      if (signed.algorithm !== 'ECDSA-SHA256' || !verify('sha256', payload, signer.publicKey, Buffer.from(signed.signatureBase64, 'base64'))) throw Error('invalid');
      return JSON.parse(payload.toString('utf8'));
    },
  });
  const sourceEnvelopes = {
    signedPermission: envelope({ schemaVersion: 'soulgolf.device-course-cache-permission.v1', publicId }),
    signedAcquisition: envelope({ schemaVersion: 'soulgolf.course-device-cache-acquisition.v1', publicId }),
    signedAccess: envelope({ schemaVersion: 'soulgolf.course-cache-access.v2', publicId }),
  };
  const base = { schemaVersion: 'soulgolf.scorecard-watch.authorization-request.v3', installationScope: INSTALL,
    publicId, ...sourceEnvelopes };
  const call = async body => issuer(new Request('https://example.test/session5/scorecard-watch-direct-v3', {
    method: 'POST', headers: { authorization: 'Bearer test-bearer', 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  const challengeRequest = { ...base, action: 'challenge', courseId: publicId, teeId: 'blue-tee',
    roundId: 'round-18-unique', roundRevision: 7, holesSnapshotSHA256: '9'.repeat(64) };
  const proofFor = signedChallenge => {
    const challenge = JSON.parse(Buffer.from(signedChallenge.payloadBase64, 'base64').toString('utf8'));
    const proof = {
      schemaVersion: SOULGOLF_WATCH_DIRECT_V3.proofSchema,
      canonicalization: 'sorted-keys-utf8-v1', purpose: SOULGOLF_WATCH_DIRECT_V3.authSchema,
      challengeId: challenge.challengeId, challengeNonceSHA256: sha(Buffer.from(challenge.nonceBase64, 'base64')),
      challengePayloadSHA256: sha(Buffer.from(signedChallenge.payloadBase64, 'base64')),
      memberScope: MEMBER, phoneInstallationScope: INSTALL, phoneCertificateSHA256: context.phoneCertificateSHA256,
      watchInstallationScope: WATCH, pairingBindingSHA256: context.pairingBindingSHA256,
      pairGeneration: 1, pairRevision: 2, roundId: context.roundId, roundRevision: 7,
      sequence: challenge.sequence, providerPublicId: challenge.providerPublicId, courseId: challenge.courseId, teeId: 'blue-tee', holeCount: 18,
      holesSnapshotSHA256: challenge.holesSnapshotSHA256,
      sourcePermissionSHA256: source.sourcePermissionSHA256, sourceAcquisitionSHA256: source.sourceAcquisitionSHA256,
      sourceNormalizedSHA256: source.sourceNormalizedSHA256, sourceFetchedAt: source.sourceFetchedAt,
      sourceExpiresAt: source.sourceExpiresAt, sourceAccessValidUntil: source.sourceAccessValidUntil,
      providerId: source.providerId, sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,
      sourceAccessSHA256:source.sourceAccessSHA256,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId,
      entitlementRevision: 4, providerUpdateRevision: 3, pairValidUntil: expires, roundValidUntil: expires,
      entitlementAccessUntil: expires, issuedAt: challenge.issuedAt, expiresAt: challenge.expiresAt,
      watchPersistence: false, serverCourseDataPersistence: false, providerRequests: 0, paidRequestsAuthorized: 0,
    };
    const payload = sortedJSON(proof);
    return { proof, envelope: { algorithm: 'ECDSA-SHA256', payloadBase64: base64(payload), signatureBase64: base64(sign('sha256', payload, phone.privateKey)) } };
  };
  return { issuer, call, base, challengeRequest, proofFor, context, source, signer, phone,
    counts: () => ({ reserveCalls, finalizeCalls, consumeCalls, signCalls }),
    sourceAccessBindings:()=>({finalizedBinding,consumedBinding}) };
}

test('V3 challenge and authorization sign metadata only and bind an enrolled phone digest proof', async () => {
  const f = fixture();
  const challengeResponse = await f.call(f.challengeRequest);
  assert.equal(challengeResponse.status, 200, JSON.stringify(await challengeResponse.clone().json()));
  const challengeBody = await challengeResponse.json();
  const challengePayload = JSON.parse(Buffer.from(challengeBody.signedChallenge.payloadBase64, 'base64').toString('utf8'));
  assert.equal(challengePayload.schemaVersion, 'soulgolf.scorecard-watch.authorization-challenge.v3');
  assert.equal(challengePayload.holesSnapshotSHA256, f.challengeRequest.holesSnapshotSHA256);
  assert.equal('holes' in challengePayload, false);
  const { envelope: phoneProof } = f.proofFor(challengeBody.signedChallenge);
  const authorize = { ...f.base, action: 'authorize', signedChallenge: challengeBody.signedChallenge, phoneProof };
  const response = await f.call(authorize);
  assert.equal(response.status, 200);
  const body = await response.json();
  const authorization = JSON.parse(Buffer.from(body.signedAuthorization.payloadBase64, 'base64').toString('utf8'));
  assert.deepEqual(Object.keys(authorization).sort(), [...SOULGOLF_WATCH_DIRECT_V3.authorizationKeys].sort());
  assert.equal(authorization.schemaVersion, 'soulgolf.scorecard-watch.authorization.v3');
  assert.equal(authorization.dataTransferMode, 'paired-phone-direct-volatile');
  assert.equal(authorization.watchPersistence, false);
  assert.equal(authorization.serverCourseDataPersistence, false);
  assert.equal(authorization.pairRevision, 2);
  assert.equal(authorization.roundRevision, 7);
  assert.equal(authorization.sequence, 1);
  assert.ok(authorization.expiresAt > challengePayload.expiresAt, 'the 60-second challenge deadline must not truncate the valid cache authorization');
  assert.deepEqual(body.context, Object.fromEntries(['memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope',
    'pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','courseId','teeId','holesSnapshotSHA256',
    'sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil',
    'providerId','sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId','entitlementRevision','providerUpdateRevision','pairValidUntil','roundValidUntil',
    'entitlementAccessUntil','issuedAt','expiresAt'].map(key=>[key,authorization[key]])));
  assert.equal(body.providerRequests, 0);
  assert.equal(JSON.stringify(body).includes('scorecardDistance'), false);
  assert.deepEqual(f.counts(), { reserveCalls: 1, finalizeCalls: 1, consumeCalls: 1, signCalls: 2 });
  assert.deepEqual(f.sourceAccessBindings().finalizedBinding,f.sourceAccessBindings().consumedBinding);
});

test('V3 accepts an unrelated course only when signed source, trusted round, and selected course agree', async () => {
  const f = fixture({ publicId: 'COURSE-UNRELATED-91' });
  const response = await f.call(f.challengeRequest);
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const signed = (await response.json()).signedChallenge;
  const challenge = JSON.parse(Buffer.from(signed.payloadBase64, 'base64').toString('utf8'));
  assert.equal(challenge.providerPublicId, 'COURSE-UNRELATED-91');
  const mismatched = fixture({ publicId: 'COURSE-UNRELATED-91', mutateContext: value => ({ ...value, publicId: 'OTHER-COURSE-92' }) });
  const denied = await mismatched.call(mismatched.challengeRequest);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, 'WATCH_V3_TRUSTED_COURSE_MISMATCH');
});

test('V3 fails closed without verified source provenance or with expired cache', async () => {
  const missing = fixture({ mutateSource: source => ({ ...source, sourceAccessSHA256: null }) });
  assert.equal((await missing.call(missing.challengeRequest)).status, 403);
  assert.equal(missing.counts().reserveCalls, 0);
  const expired = fixture({ mutateSource: source => ({ ...source, sourceExpiresAt: NOW - 1, maximumAccessValidUntil: NOW - 1 }) });
  assert.equal((await expired.call(expired.challengeRequest)).status, 403);
  assert.equal(expired.counts().reserveCalls, 0);
});

test('V3 denies stale pairing/round context between challenge and authorization', async () => {
  let changed = false;
  const f = fixture({ mutateContext: context => changed ? { ...context, watchInstallationScope: 'watch-22222222-2222-4222-8222-222222222222' } : context });
  const response = await f.call(f.challengeRequest);
  const challenge = (await response.json()).signedChallenge;
  changed = true;
  const { envelope: phoneProof } = f.proofFor(challenge);
  const result = await f.call({ ...f.base, action: 'authorize', signedChallenge: challenge, phoneProof });
  assert.equal(result.status, 403);
  assert.equal(f.counts().consumeCalls, 0);
});

test('V3 rejects stale round revision, wrong phone installation, and inactive membership before sequence reservation', async () => {
  let changed = false;
  const staleRound = fixture({ mutateContext: context => changed ? { ...context, roundRevision: context.roundRevision + 1 } : context });
  const challengeResponse = await staleRound.call(staleRound.challengeRequest);
  const challenge = (await challengeResponse.json()).signedChallenge;
  changed = true;
  const { envelope: proof } = staleRound.proofFor(challenge);
  const stale = await staleRound.call({ ...staleRound.base, action: 'authorize', signedChallenge: challenge, phoneProof: proof });
  assert.equal(stale.status, 403);
  assert.equal(staleRound.counts().consumeCalls, 0);

  const wrongPhone = fixture();
  const wrongInstallation = { ...wrongPhone.challengeRequest, installationScope: 'other-phone' };
  assert.equal((await wrongPhone.call(wrongInstallation)).status, 403);
  assert.equal(wrongPhone.counts().reserveCalls, 0);

  const noEntitlement = fixture({ mutateContext: context => ({ ...context, entitlementActive: false }) });
  assert.equal((await noEntitlement.call(noEntitlement.challengeRequest)).status, 403);
  assert.equal(noEntitlement.counts().reserveCalls, 0);
});

test('V3 requires atomic one-time sequence consumption and denies replay', async () => {
  const f = fixture({ consumeResult: false });
  const challenge = (await (await f.call(f.challengeRequest)).json()).signedChallenge;
  const { envelope: phoneProof } = f.proofFor(challenge);
  const result = await f.call({ ...f.base, action: 'authorize', signedChallenge: challenge, phoneProof });
  assert.equal(result.status, 403);
  assert.equal(f.counts().consumeCalls, 1);
  assert.equal(f.counts().signCalls, 1); // challenge only; no authorization token signed
});

test('V3 returns one authorization and rejects the same signed phone proof on replay', async () => {
  const f = fixture();
  const challenge = (await (await f.call(f.challengeRequest)).json()).signedChallenge;
  const { envelope: phoneProof } = f.proofFor(challenge);
  const request = { ...f.base, action: 'authorize', signedChallenge: challenge, phoneProof };
  assert.equal((await f.call(request)).status, 200);
  const replay = await f.call(request);
  assert.equal(replay.status, 403);
  assert.equal((await replay.json()).error, 'WATCH_V3_CHALLENGE_REPLAY_OR_STALE');
  assert.equal(f.counts().consumeCalls, 2);
  assert.equal(f.counts().signCalls, 2);
});

test('V3 exact request schema rejects any licensed course rows at the issuer boundary', async () => {
  const f = fixture();
  const response = await f.call({ ...f.challengeRequest, holes: [{ number: 1, par: 4 }] });
  assert.equal(response.status, 403);
  assert.equal(f.counts().reserveCalls, 0);
  const envelopeWithRows = envelope({ schemaVersion: 'soulgolf.device-course-cache-permission.v1',
    publicId: '2XS4FGGP', holes: [{ number: 1, par: 4 }] });
  const nestedPayload = await f.call({ ...f.challengeRequest, signedPermission: envelopeWithRows });
  assert.equal(nestedPayload.status, 403);
  assert.equal((await nestedPayload.json()).error, 'WATCH_V3_SOURCE_ENVELOPE_NOT_METADATA_ONLY');
  assert.equal(f.counts().reserveCalls, 0);
});

test('V3 core binds the original V2 access schema/digest without requiring visible attribution', () => {
  const context = {
    coursePayloadAvailable: false, publicId: '2XS4FGGP', memberScope: MEMBER,
    phoneInstallationScope: INSTALL, sourcePermissionSHA256: 'c'.repeat(64),
    sourceNormalizedSHA256: 'd'.repeat(64), sourceFetchedAt: NOW - 1000,
    sourceExpiresAt: NOW - 1000 + 365 * 24 * 60 * 60 * 1000,
    entitlementAccessUntil: NOW + 100_000, phoneEnrollmentExpiresAt: new Date(NOW + 100_000).toISOString(),
    phoneCertificateExpiresAt: new Date(NOW + 100_000).toISOString(), pairValidUntil: NOW + 100_000,
    roundValidUntil: NOW + 100_000, entitlementRevision: 4, providerUpdateSequence: 9, providerActive: true,
  };
  const permission = { schemaVersion: 'soulgolf.device-course-cache-permission.v1', sourceClass: 'STRACKA_INTERNAL',
    endpoint: '/courses/getCourseGroupDetail', publicId: context.publicId, memberScope: MEMBER,
    installationScope: INSTALL, devicePersistence: true, serverPersistence: false,
    maximumRetentionMs: 365 * 24 * 60 * 60 * 1000, signedEnvelopeSHA256: 'c'.repeat(64),
    sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',sourceAccessSHA256:'f'.repeat(64),
    sourceAccessSignerKeyId:'1'.repeat(64) };
  const acquisition = { schemaVersion: 'soulgolf.course-device-cache-acquisition.v1', publicId: context.publicId,
    permissionSHA256: 'c'.repeat(64), normalizedSHA256: 'd'.repeat(64), signedEnvelopeSHA256: 'e'.repeat(64),
    fetchedAt: context.sourceFetchedAt, expiresAt: context.sourceExpiresAt };
  const access = { schemaVersion: 'soulgolf.course-cache-access.v2', publicId: context.publicId,
    memberScope: MEMBER, installationScope: INSTALL, decision:'allow',purge:false,
    providerStatusActive:true,accountActive:true,memberActive:true,deviceActive:true,
    memberEntitlementRevision:4,decisionSequence:4,providerUpdateSequence:9,validUntil:NOW+90_000,
    signedEnvelopeSHA256:'f'.repeat(64),signerKeyId:'1'.repeat(64) };
  const verified = validateVerifiedWatchDirectV3Source({ trustedContext: context, permission, acquisition, access, now: NOW });
  assert.equal(verified.cryptographicallyVerified, true);
  assert.equal(verified.providerId, 'STRACKA_GI');
  assert.equal(verified.sourceAccessSchemaVersion,'soulgolf.course-cache-access.v2');
  assert.equal(verified.sourceAccessSHA256,'f'.repeat(64));
  assert.equal('holes' in verified, false);
  assert.equal('geometry' in verified, false);
  assert.throws(() => validateVerifiedWatchDirectV3Source({ trustedContext: context,
    permission: { ...permission, sourceClass:'UNVERIFIED' }, acquisition, access, now: NOW }),
  { code: 'WATCH_V3_SOURCE_SNAPSHOT_MISMATCH' });
});

test('V3 rejects invalid enrolled-phone signature and member/course/device mismatches before authorization signing', async () => {
  const f = fixture();
  const challenge = (await (await f.call(f.challengeRequest)).json()).signedChallenge;
  const { envelope: phoneProof } = f.proofFor(challenge);
  const invalidProof = { ...phoneProof, signatureBase64: base64(Buffer.from('invalid-signature')) };
  const denied = await f.call({ ...f.base, action: 'authorize', signedChallenge: challenge, phoneProof: invalidProof });
  assert.equal(denied.status, 403);
  assert.equal(f.counts().signCalls, 1);
  const g = fixture();
  const challenge2 = (await (await g.call(g.challengeRequest)).json()).signedChallenge;
  const { proof } = g.proofFor(challenge2);
  const mismatched = { ...proof, watchInstallationScope: 'watch-22222222-2222-4222-8222-222222222222' };
  const bytes = sortedJSON(mismatched);
  const badEnvelope = { algorithm: 'ECDSA-SHA256', payloadBase64: base64(bytes), signatureBase64: base64(sign('sha256', bytes, g.phone.privateKey)) };
  const wrongWatch = await g.call({ ...g.base, action: 'authorize', signedChallenge: challenge2, phoneProof: badEnvelope });
  assert.equal(wrongWatch.status, 403);
  assert.equal(g.counts().signCalls, 1);
  const h = fixture({ publicId: 'COURSE-UNRELATED-91' });
  const challenge3 = (await (await h.call(h.challengeRequest)).json()).signedChallenge;
  const { proof: genericProof } = h.proofFor(challenge3);
  const wrongProviderCourse = { ...genericProof, providerPublicId: 'OTHER-COURSE-92' };
  const genericBytes = sortedJSON(wrongProviderCourse);
  const wrongProviderCourseEnvelope = { algorithm: 'ECDSA-SHA256', payloadBase64: base64(genericBytes),
    signatureBase64: base64(sign('sha256', genericBytes, h.phone.privateKey)) };
  const wrongSource = await h.call({ ...h.base, action: 'authorize', signedChallenge: challenge3, phoneProof: wrongProviderCourseEnvelope });
  assert.equal(wrongSource.status, 403);
  assert.equal(h.counts().signCalls, 1);
});
