import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalSourcePinSetSHA256, evaluateCandidateServiceReadiness, evaluatePreinstallIntegration, CACHE_ACCESS_FUNCTION,
  CACHE_REGISTRATION_SHA256, CACHE_REPLACEMENT_SHA256, DEVELOPMENT_ORIGIN, DEVELOPMENT_PROJECT,
  READINESS_SCHEMA, verifiedCandidateManifest } from './preinstall-integration-gate.mjs';

const sha = x => x.repeat(64);
const candidate = () => ({
  buildNumber: 97, sourceCommit: 'a'.repeat(40), sourceTreeID: 'b'.repeat(40), archiveSHA256: sha('c'), manifestSHA256: sha('d'),
  iphoneBundleId: 'com.soulanova.wellness', iphoneBuildNumber:97,
  watchBundleId: 'com.soulanova.wellness.watchkitapp', watchBuildNumber:97, nativeIntegrationCommit:'a'.repeat(40),
  associationSourceSHA256: sha('e'), membershipRule: 'provider-hole-id-and-tee-card-association-v1', nativeReviewSHA256: sha('f'),
  nativeReviewEvidence: { payloadSHA256:sha('7'), signerKeyId:'soulanova-development-native-review-v1',
    signerCertificateSHA256:'d1e61dfcb9852dffea837f5841e1de8d6b9f7b246890d6518bcfa8343c46a884' },
});
const readiness = (c, now = 2_000_000) => {
  const bound = Object.fromEntries(Object.entries(c).filter(([key]) => key !== 'nativeReviewEvidence'));
  const pins = { 'complete-course-delivery.mjs': sha('1'), 'scorecard-watch-direct-v3-runtime.mjs': sha('2') };
  return {
    schemaVersion: READINESS_SCHEMA, environment: 'development', projectRef: DEVELOPMENT_PROJECT,
    observedAt: now - 1000, validUntil: now + 60_000, candidate: bound,
    backend: {
      origin: DEVELOPMENT_ORIGIN,
      activeService: { observed:true, configUnchangedSinceStart:true, startedAt:now-120_000, configSHA256:sha('4') },
      descriptor: { present: true, signatureValid: true, descriptorSHA256: sha('3'), schemaVersion: 'soulgolf.complete-course-server.v2',
        activationState: 'development-enabled', nativeIntegrationCommit: c.nativeIntegrationCommit, nativeReviewSHA256: c.nativeReviewSHA256,
        associationSourceSHA256: c.associationSourceSHA256, membershipRule: c.membershipRule,
        sourcePinSetSHA256: canonicalSourcePinSetSHA256(pins), sourcePins: pins, sourcePinsMatch: true, expiresAt: now + 100_000 },
      cacheAccess: { present: true, configSignatureValid: true, handlerPrepared: true, function: CACHE_ACCESS_FUNCTION,
        projectRef: DEVELOPMENT_PROJECT, registrationContractSHA256: CACHE_REGISTRATION_SHA256,
        replacementContractSHA256: CACHE_REPLACEMENT_SHA256, jwtVerified: true },
      watchDelivery: { configPresent: true, handlerPrepared: true, developmentRouteConfigured: true,
        routeEnabled: false, ownerApproved: false, recipientBindingStatus: 'not-yet-round-bound' },
    },
    routeReadiness: { courseAcquisition: true, cacheAccess: true, directWatchV3: true },
    routeFlags: { courseAcquisition:false, cacheAccess:false, directWatchV3:false },
    checks: { candidateMatchesDescriptor: true, serviceConfigFresh: true, activeProcessObserved: true },
    sideEffects: { networkRequests: 0, credentialsRead: true, providerRequests: 0, creditsSpent: 0, authorizationAttempts: 0, permissionsIssued: 0,
      descriptorMutated: false, routesActivated: false, listenerStarted: false, filesystemWrites: 0, secretValuesEmitted: false },
    result: { candidateMatchesDescriptor: true, cacheAccessReady: true, watchServiceReady: true, go: true, blockers: [] },
  };
};

const serviceReadiness = (c, now=2_000_000) => {
  const pins={'complete-course-delivery.mjs':sha('1'),'scorecard-watch-direct-v3-runtime.mjs':sha('2')};
  const evidence={buildNumber:c.buildNumber,sourceCommit:c.sourceCommit,sourceTreeID:c.sourceTreeID,archiveSHA256:c.archiveSHA256,
    manifestSHA256:c.manifestSHA256,nativeIntegrationCommit:c.nativeIntegrationCommit,associationSourceSHA256:c.associationSourceSHA256,
    membershipRule:c.membershipRule,nativeReviewSHA256:c.nativeReviewSHA256};
  return { serviceReadiness:{
    schemaVersion:'soulgolf.development.candidate-service-readiness.v1',environment:'development',projectRef:DEVELOPMENT_PROJECT,
    observedAt:now-1000,validUntil:now+60_000,candidate:evidence,
    descriptor:{present:true,descriptorSHA256:sha('3'),sourcePins:pins,sourcePinSetSHA256:canonicalSourcePinSetSHA256(pins),
      review:{signatureValid:true,signerKeyId:c.nativeReviewEvidence.signerKeyId,
        signerCertificateSHA256:c.nativeReviewEvidence.signerCertificateSHA256,payloadSHA256:c.nativeReviewEvidence.payloadSHA256}},
    runtimeConfigSHA256:{cacheAccess:sha('4'),watchDelivery:sha('5')},
    activeService:{observed:true,activeState:'active',configUnchangedSinceStart:true,startedAt:now-120_000,configSHA256:sha('6'),watchedConfigHashesMatch:true},
    routes:{courseAcquisition:true,cacheAccess:true,directWatchV3:true},
    handlers:{courseAcquisition:{prepared:true,route:'/course-once'},
      cacheAccess:{prepared:true,function:CACHE_ACCESS_FUNCTION,projectRef:DEVELOPMENT_PROJECT,jwtVerified:true,
        registrationContractSHA256:CACHE_REGISTRATION_SHA256,replacementContractSHA256:CACHE_REPLACEMENT_SHA256},
      watchDelivery:{prepared:true,developmentRouteConfigured:true,recipientBindingStatus:'enforced-per-request-by-verified-v3-handler'}},
    requestPolicy:Object.fromEntries(['memberAuthentication','activeEnrollment','entitlement','coursePermission','deviceBinding',
      'watchRecipientBinding','expiry','replayProtection'].map(k=>[k,'enforced-per-request'])),
    memberEnrollmentReady:false,courseGrantReady:false,requestAuthorizationEvaluated:false,
    sideEffects:{providerRequests:0,creditsSpent:0,authorizationAttempts:0,permissionsIssued:0,configWrites:0},
    result:{go:true,blockers:[]},
  }};
};

test('matching signed-candidate identity and ready Development runtime yields GO without route activation', () => {
  const c = candidate();
  assert.deepEqual(evaluatePreinstallIntegration({ candidate: c, readiness: readiness(c), now: 2_000_000 }), { go: true, blockers: [] });
});

test('candidate service readiness permits first installation before member enrollment or course grant', () => {
  const c=candidate(), r=serviceReadiness(c);
  assert.deepEqual(evaluateCandidateServiceReadiness({candidate:c,readiness:r,now:2_000_000}),{go:true,blockers:[]});
  assert.deepEqual(evaluatePreinstallIntegration({candidate:c,readiness:r,now:2_000_000}),{go:true,blockers:[]});
});

test('candidate service readiness keeps profile, course permission, source pins and handler checks explicit', () => {
  const c=candidate(), r=serviceReadiness(c);
  r.serviceReadiness.memberEnrollmentReady=true;
  assert.ok(evaluateCandidateServiceReadiness({candidate:c,readiness:r,now:2_000_000}).blockers.includes('PREINSTALL_MUST_NOT_ASSERT_MEMBER_AUTHORIZATION'));
  r.serviceReadiness.memberEnrollmentReady=false;
  r.serviceReadiness.handlers.cacheAccess.jwtVerified=false;
  r.serviceReadiness.descriptor.sourcePins['complete-course-delivery.mjs']=sha('9');
  const result=evaluateCandidateServiceReadiness({candidate:c,readiness:r,now:2_000_000});
  assert.ok(result.blockers.includes('SERVICE_HANDLERS_NOT_READY_OR_CONTRACT_MISMATCH'));
  assert.ok(result.blockers.includes('SERVICE_SOURCE_PINS_INVALID'));
});

test('candidate handoff JSON is deterministic and carries identity fields without copied hashes', () => {
  const c = candidate();
  const bytes = verifiedCandidateManifest(c);
  const parsed = JSON.parse(bytes.toString('utf8'));
  assert.equal(parsed.sourceTreeID, c.sourceTreeID);
  assert.equal(parsed.archiveSHA256, c.archiveSHA256);
  assert.equal(parsed.app.build, c.iphoneBuildNumber);
  assert.equal(parsed.watch.build, c.watchBuildNumber);
  assert.equal(parsed.nativeIntegrationCommit, c.nativeIntegrationCommit);
  assert.equal('manifestSHA256' in parsed, false);
  assert.deepEqual(verifiedCandidateManifest(c), bytes);
});

test('stale descriptor identity and changed source pins fail closed', () => {
  const c = candidate(), r = readiness(c);
  r.backend.descriptor.nativeIntegrationCommit = '9'.repeat(40);
  r.backend.descriptor.sourcePins['complete-course-delivery.mjs'] = sha('9');
  assert.equal(evaluatePreinstallIntegration({ candidate: c, readiness: r, now: 2_000_000 }).go, false);
  const blockers = evaluatePreinstallIntegration({ candidate: c, readiness: r, now: 2_000_000 }).blockers;
  assert.ok(blockers.includes('BACKEND_DESCRIPTOR_CANDIDATE_MISMATCH'));
  assert.ok(blockers.includes('BACKEND_SOURCE_PINS_MISMATCH'));
});

test('missing cache configuration or Watch delivery handler blocks installation', () => {
  const c = candidate(), r = readiness(c);
  r.backend.cacheAccess.configSignatureValid = false;
  r.backend.watchDelivery.handlerPrepared = false;
  const { blockers } = evaluatePreinstallIntegration({ candidate: c, readiness: r, now: 2_000_000 });
  assert.ok(blockers.includes('CACHE_ACCESS_NOT_READY_OR_CONTRACT_MISMATCH'));
  assert.ok(blockers.includes('WATCH_DELIVERY_SERVICE_NOT_READY'));
});

test('provider activity, credit use or Development route activation is forbidden during the gate', () => {
  const c = candidate(), r = readiness(c);
  r.sideEffects.creditsSpent = 1;
  r.sideEffects.routesActivated = true;
  const { blockers } = evaluatePreinstallIntegration({ candidate: c, readiness: r, now: 2_000_000 });
  assert.ok(blockers.includes('READINESS_CHECK_HAD_SIDE_EFFECTS'));
});

test('legacy route flags do not bypass the per-request Watch authorization handler', () => {
  const c = candidate(), r = readiness(c);
  assert.equal(r.backend.watchDelivery.handlerPrepared, true);
  r.backend.watchDelivery.routeEnabled = true;
  r.backend.watchDelivery.ownerApproved = true;
  r.backend.watchDelivery.recipientBindingStatus = 'enforced-per-request-by-verified-v3-handler';
  assert.equal(evaluatePreinstallIntegration({ candidate:c, readiness:r, now:2_000_000 }).go, true);
  r.backend.watchDelivery.recipientBindingStatus = 'unverified';
  assert.ok(evaluatePreinstallIntegration({ candidate:c, readiness:r, now:2_000_000 }).blockers.includes('WATCH_DELIVERY_SERVICE_NOT_READY'));
});

test('expired readiness evidence and old Build 97 receipt format fail closed', () => {
  const c = candidate(), r = readiness(c);
  assert.ok(evaluatePreinstallIntegration({ candidate: c, readiness: r, now: 2_100_000 }).blockers.includes('BACKEND_READINESS_STALE_OR_INVALID'));
  const old = { acquisitionReady:false, cacheAccessReady:false, watchV3Ready:false, descriptorReady:false };
  assert.ok(evaluatePreinstallIntegration({ candidate: c, readiness: old, now: 2_000_000 }).blockers.includes('BACKEND_READINESS_SCHEMA_OR_ENVIRONMENT_INVALID'));
});
