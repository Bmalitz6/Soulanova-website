import test from 'node:test';
import assert from 'node:assert/strict';
import { createCacheReplacementTransaction } from '../soulgolf/courseCache/replacementTransaction.mjs';

const signed = Object.freeze({ algorithm: 'ECDSA-SHA256', payloadBase64: 'cGF5bG9hZA==', signatureBase64: 'c2lnbmF0dXJl' });
const digest = c => c.repeat(64);
const candidate = Object.freeze({ schemaVersion: 'soulgolf.course-device-cache-record.v1', fetchedAt: 1_800_000_000_000,
  expiresAt: 1_831_536_000_000, providerUpdateSequence: 8, normalizedSHA256: digest('a') });
const context = overrides => {
  const calls = [], state = { active: overrides?.mode === 'register' ? null : 'old', staged: null, pending: null, activated: false, discarded: false, commitFailuresRemaining: overrides?.commitTransportFailure ? 1 : 0 };
  const host = { memberId: 'member-owner', currentMember: () => 'member-owner', ownerAllowed: () => true,
    foreground: () => true, verifyMember: async () => {}, accessToken: async () => 'synthetic-token', publishableKey: 'synthetic-publishable-key' };
  const native = {
    async deviceCacheReplacementStage(input) { calls.push(['stage', input]); state.staged = '11111111-2222-4333-8444-555555555555'; const registration = overrides?.mode === 'register'; state.pending = { status: 'candidate-readback-verified', phase: 'staged', stageId: state.staged, transactionMode: registration ? 'register' : 'replace', installationScope: 'synthetic-install', expectedBindingRevision: registration ? 0 : 4, idempotencyKey: 'AAAAAAAAAAAAAAAAAAAAAA', candidateReadback: candidate, signedPermission: signed, signedAcquisition: signed, signedAccess: signed }; return state.pending; },
    async deviceCacheReplacementSignProof() { calls.push(['proof']); return { challengeId: 'challenge_abcdefghijklmnopqrstuvwxyz', deviceProof: signed }; },
    async deviceCacheReplacementRecordProof(input) { calls.push(['record-proof']); Object.assign(state.pending, { phase: 'proof-ready', challengeId: input.challengeId, signedChallenge: input.signedChallenge, deviceProof: input.deviceProof }); },
    async deviceCacheReplacementMarkCommitAttempted() { calls.push(['commit-attempted']); state.pending.phase = 'commit-uncertain'; },
    async deviceCacheReplacementPending() { calls.push(['pending']); return state.pending; },
    async deviceCacheReplacementV2Readback(input) { calls.push(['readback', input]); return overrides?.readback ?? {
      status: 'verified', bindingRevision: overrides?.mode === 'register' ? 1 : 5, normalizedSHA256: candidate.normalizedSHA256,
      sourcePermissionSHA256: digest('b'), sourceAcquisitionSHA256: digest('c'), providerUpdateSequence: 8,
    }; },
    async deviceCacheReplacementActivate() { calls.push(['activate']); state.active = 'new'; state.staged = null; state.pending = null; state.activated = true; return true; },
    async deviceCacheReplacementDiscard() { calls.push(['discard']); state.staged = null; state.pending = null; state.discarded = true; },
  };
  const fetchImpl = async (_url, request) => {
    const body = JSON.parse(request.body); calls.push(['request', body]);
    const registration = overrides?.mode === 'register';
    const isChallenge = body.action.endsWith('-challenge');
    if (!isChallenge && state.commitFailuresRemaining > 0) { state.commitFailuresRemaining--; throw Error('synthetic-connection-lost-after-send'); }
    if (overrides?.httpStatus) return { status: overrides.httpStatus, headers: { get: () => 'no-store' }, json: async () => ({}) };
    return { status: 200, headers: { get: () => 'private, no-store, max-age=0' }, json: async () => isChallenge ? {
      schemaVersion: `soulgolf.device-course-cache-binding-${registration ? 'register' : 'update'}.challenge-response.v1`, signedChallenge: signed, providerRequests: 0,
    } : {
      schemaVersion: `soulgolf.device-course-cache-binding-${registration ? 'register' : 'update'}.commit-response.v1`, result: registration ? 'registered' : 'committed', bindingRevision: registration ? 1 : 5,
      sourcePermissionSHA256: digest('b'), sourceAcquisitionSHA256: digest('c'), normalizedSHA256: candidate.normalizedSHA256,
      fetchedAt: candidate.fetchedAt, expiresAt: candidate.expiresAt, providerUpdateSequence: candidate.providerUpdateSequence,
      providerRequests: 0, coursePayloadReturned: false,
    } };
  };
  const transaction = createCacheReplacementTransaction({ native, host, fetchImpl, enabled: true,
    environment: 'development-owner-field-test', projectRef: 'rhkaerduobytsmezllpe', ownerMemberId: 'member-owner',
    publishableKey: 'synthetic-publishable-key', now: () => 1_800_000_000_001 });
  return { transaction, calls, state, native, host, fetchImpl };
};

test('replacement runs candidate readback → signed challenge → metadata CAS → V2 readback → activation', async () => {
  const f = context();
  const result = await f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"synthetic":"course rows stay local"}' });
  assert.equal(result.status, 'activated');
  assert.equal(result.bindingRevision, 5);
  assert.equal(f.state.active, 'new');
  assert.equal(f.calls.filter(([name]) => name === 'request').length, 2);
  assert.equal(f.calls.filter(([name]) => name === 'proof').length, 1);
  assert.equal(f.calls.filter(([name]) => name === 'readback').length, 1);
  assert.equal(f.calls.filter(([name]) => name === 'activate').length, 1);
  const requestBodies = f.calls.filter(([name]) => name === 'request').map(([, body]) => JSON.stringify(body));
  assert.ok(requestBodies.every(body => !body.includes('synthetic":"course rows stay local')));
  assert.ok(requestBodies.every(body => !body.includes('normalizedJSON')));
});

test('failed challenge keeps prior active cache and discards only staged candidate', async () => {
  const f = context({ httpStatus: 403 });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"course":"local"}' }));
  assert.equal(f.state.active, 'old');
  assert.equal(f.state.discarded, true);
  assert.equal(f.calls.some(([name]) => name === 'activate'), false);
});

test('post-commit V2 mismatch retains encrypted candidate for forward recovery', async () => {
  const f = context({ readback: { status: 'mismatch' } });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"course":"local"}' }),
    /CACHE_REPLACEMENT_COMMITTED_RECOVERY_REQUIRED/);
  assert.equal(f.state.active, 'old');
  assert.equal(f.state.staged, '11111111-2222-4333-8444-555555555555');
  assert.equal(f.state.discarded, false);
  assert.equal(f.calls.some(([name]) => name === 'activate'), false);
});

test('ambiguous commit transport failure retains the encrypted candidate for idempotent recovery', async () => {
  const f = context({ commitTransportFailure: true });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"course":"local"}' }),
    /CACHE_REPLACEMENT_COMMITTED_RECOVERY_REQUIRED/);
  assert.equal(f.state.active, 'old');
  assert.equal(f.state.staged, '11111111-2222-4333-8444-555555555555');
  assert.equal(f.state.discarded, false);
  assert.equal(f.calls.some(([name]) => name === 'activate'), false);
});

test('closed owner-field gate performs no staging or network request', async () => {
  const f = context();
  const closed = createCacheReplacementTransaction({ native: f.native, host: f.host, fetchImpl: f.fetchImpl,
    enabled: false, environment: 'production', projectRef: 'rhkaerduobytsmezllpe', ownerMemberId: 'member-owner' });
  await assert.rejects(() => closed.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{}' }), /OWNER_FIELD_GATE_CLOSED/);
  assert.equal(f.calls.length, 0);
});

test('challenge has exact candidate metadata and no course payload', async () => {
  const f = context();
  await f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"privateCourseRows":true}' });
  const challenge = f.calls.find(([name, body]) => name === 'request' && body.action === 'binding-update-challenge')[1];
  assert.deepEqual(challenge.candidateReadback, candidate);
  assert.equal(Object.hasOwn(challenge, 'normalizedJSON'), false);
  assert.equal(Object.hasOwn(challenge, 'courseRows'), false);
});


test('ambiguous committed CAS recovers using the stored proof without a new challenge or provider request', async () => {
  const f = context({ commitTransportFailure: true });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"synthetic":"course rows stay local"}' }),
    /CACHE_REPLACEMENT_COMMITTED_RECOVERY_REQUIRED/);
  assert.equal(f.state.pending.phase, 'commit-uncertain');
  const result = await f.transaction.recover();
  assert.equal(result.status, 'activated');
  assert.equal(f.state.active, 'new');
  assert.equal(f.state.pending, null);
  assert.equal(f.calls.filter(([name, body]) => name === 'request' && body.action === 'binding-update-challenge').length, 1);
  assert.equal(f.calls.filter(([name, body]) => name === 'request' && body.action === 'binding-update-commit').length, 2);
  assert.equal(f.calls.filter(([name]) => name === 'proof').length, 1);
  assert.equal(f.calls.some(([name, body]) => name === 'request' && JSON.stringify(body).includes('synthetic":"course rows stay local')), false);
});

test('first acquisition registers a new member binding at revision 1 without sending a prior V2 binding or course rows', async () => {
  const f = context({ mode: 'register' });
  const result = await f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"synthetic":"18 verified fixture holes remain local"}' });
  assert.equal(result.status, 'activated');
  assert.equal(result.bindingRevision, 1);
  assert.equal(f.state.active, 'new');
  const requests = f.calls.filter(([name]) => name === 'request').map(([, body]) => body);
  assert.deepEqual(requests.map(body => body.action), ['binding-register-challenge', 'binding-register-commit']);
  for (const body of requests) {
    assert.equal(body.schemaVersion, 'soulgolf.device-course-cache-binding-register.v1');
    assert.equal(Object.hasOwn(body, 'signedAccess'), false);
    assert.equal(Object.hasOwn(body, 'normalizedJSON'), false);
    assert.equal(Object.hasOwn(body, 'courseRows'), false);
  }
  assert.deepEqual(requests[0].candidateReadback, candidate);
  assert.equal(requests[0].expectedBindingRevision, undefined);
  assert.equal(f.calls.filter(([name]) => name === 'readback').length, 1);
  assert.equal(f.calls.find(([name]) => name === 'readback')[1].expectedBindingRevision, 1);
  assert.equal(f.calls.filter(([name]) => name === 'activate').length, 1);
});

test('registration commit ambiguity is retained for idempotent forward recovery', async () => {
  const f = context({ mode: 'register', commitTransportFailure: true });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"synthetic":true}' }),
    /CACHE_REPLACEMENT_COMMITTED_RECOVERY_REQUIRED/);
  assert.equal(f.state.active, null);
  assert.equal(f.state.pending.transactionMode, 'register');
  const result = await f.transaction.recover();
  assert.equal(result.status, 'activated');
  assert.equal(result.bindingRevision, 1);
  assert.equal(f.state.active, 'new');
  assert.equal(f.state.pending, null);
  assert.equal(f.calls.filter(([name, body]) => name === 'request' && body.action === 'binding-register-challenge').length, 1);
  assert.equal(f.calls.filter(([name, body]) => name === 'request' && body.action === 'binding-register-commit').length, 2);
});

test('registration challenge rejection discards only the staged candidate and leaves an empty cache unbound', async () => {
  const f = context({ mode: 'register', httpStatus: 409 });
  await assert.rejects(() => f.transaction.replace({ signedPermission: signed, signedAcquisition: signed, signedAccess: signed, normalizedJSON: '{"synthetic":true}' }), /CACHE_BINDING_HTTP_409/);
  assert.equal(f.state.active, null);
  assert.equal(f.state.discarded, true);
  assert.equal(f.calls.some(([name]) => name === 'activate'), false);
});
