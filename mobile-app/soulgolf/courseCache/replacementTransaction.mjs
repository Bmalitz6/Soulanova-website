const PROJECT = 'rhkaerduobytsmezllpe';
const COURSE = '2XS4FGGP';
const SCHEMA = 'soulgolf.device-course-cache-binding-update.v1';
const REGISTER_SCHEMA = 'soulgolf.device-course-cache-binding-register.v1';
const FUNCTION = `https://${PROJECT}.supabase.co/functions/v1/soulgolf-course-cache-access`;
const HASH = /^[a-f0-9]{64}$/;
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === [...keys].sort().join(',');

function validCandidate(value) {
  return exact(value, ['schemaVersion', 'fetchedAt', 'expiresAt', 'providerUpdateSequence', 'normalizedSHA256']) &&
    value.schemaVersion === 'soulgolf.course-device-cache-record.v1' &&
    Number.isSafeInteger(value.fetchedAt) && value.fetchedAt >= 0 &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > value.fetchedAt &&
    value.expiresAt - value.fetchedAt === 31_536_000_000 &&
    Number.isSafeInteger(value.providerUpdateSequence) && value.providerUpdateSequence >= 0 &&
    HASH.test(value.normalizedSHA256);
}

function validSigned(value) {
  return exact(value, ['algorithm', 'payloadBase64', 'signatureBase64']) && value.algorithm === 'ECDSA-SHA256' &&
    typeof value.payloadBase64 === 'string' && value.payloadBase64.length > 0 && value.payloadBase64.length <= 65536 &&
    typeof value.signatureBase64 === 'string' && value.signatureBase64.length > 0 && value.signatureBase64.length <= 1024;
}

function validCommit(value, candidate) {
  const keys = ['schemaVersion', 'result', 'bindingRevision', 'sourcePermissionSHA256', 'sourceAcquisitionSHA256',
    'normalizedSHA256', 'fetchedAt', 'expiresAt', 'providerUpdateSequence', 'providerRequests', 'coursePayloadReturned'];
  return exact(value, keys) && value.schemaVersion === 'soulgolf.device-course-cache-binding-update.commit-response.v1' &&
    value.result === 'committed' && Number.isSafeInteger(value.bindingRevision) && value.bindingRevision >= 2 &&
    HASH.test(value.sourcePermissionSHA256) && HASH.test(value.sourceAcquisitionSHA256) &&
    value.normalizedSHA256 === candidate.normalizedSHA256 && value.fetchedAt === candidate.fetchedAt &&
    value.expiresAt === candidate.expiresAt && value.providerUpdateSequence === candidate.providerUpdateSequence &&
    value.providerRequests === 0 && value.coursePayloadReturned === false;
}

function validRegistrationCommit(value, candidate) {
  const keys = ['schemaVersion', 'result', 'bindingRevision', 'sourcePermissionSHA256', 'sourceAcquisitionSHA256',
    'normalizedSHA256', 'fetchedAt', 'expiresAt', 'providerUpdateSequence', 'providerRequests', 'coursePayloadReturned'];
  return exact(value, keys) && value.schemaVersion === 'soulgolf.device-course-cache-binding-register.commit-response.v1' &&
    value.result === 'registered' && value.bindingRevision === 1 && HASH.test(value.sourcePermissionSHA256) &&
    HASH.test(value.sourceAcquisitionSHA256) && value.normalizedSHA256 === candidate.normalizedSHA256 &&
    value.fetchedAt === candidate.fetchedAt && value.expiresAt === candidate.expiresAt &&
    value.providerUpdateSequence === candidate.providerUpdateSequence && value.providerRequests === 0 &&
    value.coursePayloadReturned === false;
}

function stageIsValid(staged) {
  const registration = staged?.transactionMode === 'register';
  return ['register', 'replace'].includes(staged?.transactionMode) &&
    UUID.test(staged.stageId ?? '') && INSTALL.test(staged.installationScope ?? '') &&
    Number.isSafeInteger(staged.expectedBindingRevision) &&
    (registration ? staged.expectedBindingRevision === 0 : staged.expectedBindingRevision >= 1) &&
    typeof staged.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{22,128}$/.test(staged.idempotencyKey) &&
    validCandidate(staged.candidateReadback) && validSigned(staged.signedPermission) &&
    validSigned(staged.signedAcquisition) && validSigned(staged.signedAccess);
}

function challengeRequest(staged) {
  if (staged.transactionMode === 'register') return {
    action: 'binding-register-challenge', schemaVersion: REGISTER_SCHEMA,
    installationScope: staged.installationScope, publicId: COURSE, idempotencyKey: staged.idempotencyKey,
    signedPermission: staged.signedPermission, signedAcquisition: staged.signedAcquisition,
    candidateReadback: staged.candidateReadback,
  };
  return {
    action: 'binding-update-challenge', schemaVersion: SCHEMA,
    installationScope: staged.installationScope, publicId: COURSE,
    expectedBindingRevision: staged.expectedBindingRevision, idempotencyKey: staged.idempotencyKey,
    signedPermission: staged.signedPermission, signedAcquisition: staged.signedAcquisition,
    signedAccess: staged.signedAccess, candidateReadback: staged.candidateReadback,
  };
}

function commitRequest(staged, challengeId, deviceProof) {
  if (staged.transactionMode === 'register') return {
    action: 'binding-register-commit', schemaVersion: REGISTER_SCHEMA,
    installationScope: staged.installationScope, publicId: COURSE, challengeId,
    signedPermission: staged.signedPermission, signedAcquisition: staged.signedAcquisition, deviceProof,
  };
  return {
    action: 'binding-update-commit', schemaVersion: SCHEMA,
    installationScope: staged.installationScope, publicId: COURSE, challengeId,
    signedPermission: staged.signedPermission, signedAcquisition: staged.signedAcquisition,
    signedAccess: staged.signedAccess, deviceProof,
  };
}

function challengeResponseValid(response, mode) {
  const registration = mode === 'register';
  return exact(response, ['schemaVersion', 'signedChallenge', 'providerRequests']) &&
    response.schemaVersion === (registration
      ? 'soulgolf.device-course-cache-binding-register.challenge-response.v1'
      : 'soulgolf.device-course-cache-binding-update.challenge-response.v1') &&
    response.providerRequests === 0 && validSigned(response.signedChallenge);
}

/**
 * Fail-closed metadata replacement coordinator. Native adapters own encrypted staging,
 * full candidate readback, Secure Enclave proof signing, signed V2 readback, and activation.
 * This module transports only signed envelopes and fixed-size metadata; it never sends course rows.
 */
export function createCacheReplacementTransaction({
  native,
  host,
  fetchImpl = globalThis.fetch,
  enabled = false,
  environment = 'production',
  projectRef,
  ownerMemberId,
  publishableKey,
  now = Date.now,
}) {
  const assertOwner = async () => {
    if (!enabled || environment !== 'development-owner-field-test' || projectRef !== PROJECT ||
        !ownerMemberId || host.memberId !== ownerMemberId || host.currentMember() !== ownerMemberId ||
        !host.ownerAllowed() || !host.foreground()) throw Error('OWNER_FIELD_GATE_CLOSED');
    await host.verifyMember();
    if (host.currentMember() !== ownerMemberId || !host.ownerAllowed() || !host.foreground()) throw Error('MEMBER_CONTEXT_CHANGED');
    const accessToken = await host.accessToken();
    if (typeof accessToken !== 'string' || accessToken.length === 0 || accessToken.length > 16384 || /[\r\n]/.test(accessToken)) throw Error('AUTH_REQUIRED');
    return accessToken;
  };
  const post = async (token, body) => {
    if (typeof fetchImpl !== 'function') throw Error('NETWORK_UNAVAILABLE');
    const response = await fetchImpl(FUNCTION, {
      method: 'POST', redirect: 'error', cache: 'no-store',
          headers: { authorization: `Bearer ${token}`, apikey: publishableKey, 'content-type': 'application/json', 'cache-control': 'no-store' },
      body: JSON.stringify(body),
    });
    if (response.status !== 200 || (response.headers?.get?.('cache-control') ?? '').toLowerCase().includes('no-store') !== true) {
      throw Error(`CACHE_BINDING_HTTP_${response.status}`);
    }
    const value = await response.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('CACHE_BINDING_RESPONSE_INVALID');
    return value;
  };

  return {
    async replace({ signedPermission, signedAcquisition, signedAccess, normalizedJSON }) {
      if (!validSigned(signedPermission) || !validSigned(signedAcquisition) || !validSigned(signedAccess) ||
          typeof normalizedJSON !== 'string' || normalizedJSON.length === 0 || new TextEncoder().encode(normalizedJSON).length > 16_777_216) {
        throw Error('CACHE_REPLACEMENT_INPUT_INVALID');
      }
      const startedAt = now();
      const accessToken = await assertOwner();
      let staged = null;
      // A timed-out commit POST is ambiguous: the server may have consumed it.
      // Keep the candidate for forward recovery once commit has been sent.
      let commitAttempted = false;
      try {
        // Native validates source signatures, binds member/install/course, encrypts to a
        // separate candidate file, then reads the entire file back before returning metadata.
        staged = await native.deviceCacheReplacementStage({
          developmentProjectRef: PROJECT,
          memberId: ownerMemberId, publicId: COURSE, signedPermission, signedAcquisition,
          signedAccess, normalizedJSON,
        });
        if (!staged || staged.status !== 'candidate-readback-verified' || !stageIsValid(staged)) throw Error('CANDIDATE_STAGE_INVALID');
        if (now() < startedAt || now() >= staged.candidateReadback.expiresAt) throw Error('CANDIDATE_EXPIRED');
        const challenge = await post(accessToken, challengeRequest(staged));
        if (!challengeResponseValid(challenge, staged.transactionMode)) throw Error('CHALLENGE_RESPONSE_INVALID');
        const signedProof = await native.deviceCacheReplacementSignProof({
          developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId, signedChallenge: challenge.signedChallenge,
        });
        if (!signedProof || !validSigned(signedProof.deviceProof) ||
            typeof signedProof.challengeId !== 'string' || !/^[A-Za-z0-9_-]{24,120}$/.test(signedProof.challengeId)) throw Error('DEVICE_PROOF_INVALID');
        await native.deviceCacheReplacementRecordProof({ developmentProjectRef: PROJECT, memberId: ownerMemberId,
          stageId: staged.stageId, challengeId: signedProof.challengeId, signedChallenge: challenge.signedChallenge, deviceProof: signedProof.deviceProof });
        await native.deviceCacheReplacementMarkCommitAttempted({ developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId });
        commitAttempted = true;
        const result = await post(accessToken, commitRequest(staged, signedProof.challengeId, signedProof.deviceProof));
        const commitValid = staged.transactionMode === 'register'
          ? validRegistrationCommit(result, staged.candidateReadback)
          : validCommit(result, staged.candidateReadback) && result.bindingRevision === staged.expectedBindingRevision + 1;
        if (!commitValid) throw Error('COMMIT_RESPONSE_INVALID');
        // The signed V2 readback must agree with the CAS receipt before the staged
        // ciphertext replaces the old cache. No server rollback is attempted.
        const readback = await native.deviceCacheReplacementV2Readback({
          memberId: ownerMemberId, developmentProjectRef: PROJECT, accessToken, publishableKey, stageId: staged.stageId,
          publicId: COURSE, expectedBindingRevision: result.bindingRevision,
          expectedNormalizedSHA256: result.normalizedSHA256, expectedSourcePermissionSHA256: result.sourcePermissionSHA256,
          expectedSourceAcquisitionSHA256: result.sourceAcquisitionSHA256,
          expectedProviderUpdateSequence: result.providerUpdateSequence,
        });
        if (!readback || readback.status !== 'verified' || readback.bindingRevision !== result.bindingRevision ||
            readback.normalizedSHA256 !== result.normalizedSHA256 || readback.sourcePermissionSHA256 !== result.sourcePermissionSHA256 ||
            readback.sourceAcquisitionSHA256 !== result.sourceAcquisitionSHA256 ||
            readback.providerUpdateSequence !== result.providerUpdateSequence) throw Error('SERVER_READBACK_MISMATCH');
        const activated = await native.deviceCacheReplacementActivate({
          developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId, serverReadback: readback,
        });
        if (activated !== true) throw Error('CANDIDATE_ACTIVATION_FAILED');
        return { status: 'activated', bindingRevision: result.bindingRevision,
          normalizedSHA256: result.normalizedSHA256, providerRequests: 0 };
      } catch (error) {
        if (staged?.stageId && !commitAttempted) await native.deviceCacheReplacementDiscard({ developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId }).catch(() => {});
        // After server CAS, keep the encrypted candidate and transaction journal for
        // forward recovery. Never restore server metadata to an older provider sequence.
        if (commitAttempted) throw Object.assign(Error('CACHE_REPLACEMENT_COMMITTED_RECOVERY_REQUIRED'), { cause: error, stageId: staged?.stageId });
        throw error;
      }
    },
    /** Resume a locally journaled replacement after interruption without another provider request. */
    async recover() {
      const accessToken = await assertOwner();
      const pending = await native.deviceCacheReplacementPending({ developmentProjectRef: PROJECT, memberId: ownerMemberId });
      if (pending == null) return { status: 'no-pending-replacement' };
      const staged = pending;
      if (!stageIsValid(staged) || !['staged', 'proof-ready', 'commit-uncertain'].includes(staged.phase)) throw Error('RECOVERY_JOURNAL_INVALID');
      let challengeId = staged.challengeId;
      let deviceProof = staged.deviceProof;
      if (!challengeId || !validSigned(deviceProof)) {
        const challenge = await post(accessToken, challengeRequest(staged));
        if (!challengeResponseValid(challenge, staged.transactionMode)) throw Error('RECOVERY_CHALLENGE_INVALID');
        const signedProof = await native.deviceCacheReplacementSignProof({
          developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId, signedChallenge: challenge.signedChallenge,
        });
        if (!signedProof || !validSigned(signedProof.deviceProof) || typeof signedProof.challengeId !== 'string' ||
            !/^[A-Za-z0-9_-]{24,120}$/.test(signedProof.challengeId)) throw Error('RECOVERY_PROOF_INVALID');
        challengeId = signedProof.challengeId;
        deviceProof = signedProof.deviceProof;
        await native.deviceCacheReplacementRecordProof({ developmentProjectRef: PROJECT, memberId: ownerMemberId,
          stageId: staged.stageId, challengeId, signedChallenge: challenge.signedChallenge, deviceProof });
      }
      if (staged.phase !== 'commit-uncertain') {
        await native.deviceCacheReplacementMarkCommitAttempted({ developmentProjectRef: PROJECT, memberId: ownerMemberId, stageId: staged.stageId });
      }
      try {
        const result = await post(accessToken, commitRequest(staged, challengeId, deviceProof));
        const commitValid = staged.transactionMode === 'register'
          ? validRegistrationCommit(result, staged.candidateReadback)
          : validCommit(result, staged.candidateReadback) && result.bindingRevision === staged.expectedBindingRevision + 1;
        if (!commitValid) throw Error('RECOVERY_COMMIT_UNCONFIRMED');
        const readback = await native.deviceCacheReplacementV2Readback({
          memberId: ownerMemberId, developmentProjectRef: PROJECT, accessToken, publishableKey,
          stageId: staged.stageId, publicId: COURSE, expectedBindingRevision: result.bindingRevision,
          expectedNormalizedSHA256: result.normalizedSHA256, expectedSourcePermissionSHA256: result.sourcePermissionSHA256,
          expectedSourceAcquisitionSHA256: result.sourceAcquisitionSHA256, expectedProviderUpdateSequence: result.providerUpdateSequence,
        });
        if (!readback || readback.status !== 'verified' || readback.bindingRevision !== result.bindingRevision ||
            readback.normalizedSHA256 !== result.normalizedSHA256 || readback.sourcePermissionSHA256 !== result.sourcePermissionSHA256 ||
            readback.sourceAcquisitionSHA256 !== result.sourceAcquisitionSHA256 || readback.providerUpdateSequence !== result.providerUpdateSequence) {
          throw Error('RECOVERY_SERVER_READBACK_MISMATCH');
        }
        if (await native.deviceCacheReplacementActivate({ developmentProjectRef: PROJECT, memberId: ownerMemberId,
          stageId: staged.stageId, serverReadback: readback }) !== true) throw Error('RECOVERY_ACTIVATION_FAILED');
        return { status: 'activated', bindingRevision: result.bindingRevision, normalizedSHA256: result.normalizedSHA256, providerRequests: 0 };
      } catch (error) {
        throw Object.assign(Error('CACHE_REPLACEMENT_FORWARD_RECOVERY_REQUIRED'), { cause: error, stageId: staged.stageId });
      }
    },
  };
}
