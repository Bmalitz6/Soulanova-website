import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalSourcePinSetSHA256, evaluateCandidateServiceReadiness, evaluatePreinstallIntegration, CACHE_ACCESS_FUNCTION,
  CACHE_REGISTRATION_SHA256, CACHE_REPLACEMENT_SHA256, DEVELOPMENT_ORIGIN, DEVELOPMENT_PROJECT,
  READINESS_SCHEMA, V2_READINESS_SCHEMA, V2_DISCOVERY_READINESS_SCHEMA, DISCOVERY_RUNTIME_FILES, verifiedCandidateManifest } from './preinstall-integration-gate.mjs';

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

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const v2Readiness = (c, now = 2_000_000, featureManifestSHA256 = sha('8'), signatureSHA256 = sha('9')) => {
  c.manifestSHA256 = digest(verifiedCandidateManifest(c));
  return {
    schemaVersion: V2_READINESS_SCHEMA, observedAt: now - 1000, validUntil: now + 60_000, environment:'development',
    candidate:{archiveTreeSHA256:c.archiveSHA256,associationSourceSHA256:c.associationSourceSHA256,buildNumber:c.buildNumber,
      candidatePackageSHA256:c.manifestSHA256,featureManifestSHA256,membershipRule:c.membershipRule,
      nativeIntegrationCommit:c.nativeIntegrationCommit,nativeReviewPayloadSHA256:c.nativeReviewEvidence.payloadSHA256,
      nativeReviewSignatureSHA256:signatureSHA256,sourceCommit:c.sourceCommit,sourceTreeID:c.sourceTreeID},
    review:{valid:true,reviewStatus:'PASS_STATIC_REVIEW_WITH_LIMITS',authorizesAcquisition:false,authorizesProviderSpend:false,
      authorizesWatchTransfer:false,signerKeyId:c.nativeReviewEvidence.signerKeyId,payloadSHA256:c.nativeReviewEvidence.payloadSHA256},
    service:{environment:'development',projectRef:DEVELOPMENT_PROJECT,origin:DEVELOPMENT_ORIGIN,status:'running',serviceActive:true,
      healthHTTP:200,gatewayConfigSHA256:sha('4'),serviceStartedAt:new Date(now-120_000).toISOString(),providerCallsEnabled:false,
      handlers:{memberCourseAcquisitionV2:true,requestTimeAcquisition:true,courseStatus:true,cacheAccess:true,watchAuthorizationV3:false}},
    requestTimePolicy:{candidateBoundToBuild107:false,enabled:true,maximumRequests:1,maximumCredits:3,noRetry:true,
      ownerApprovalActive:true,providerCallsEnabled:false,ownerApprovalBuild:100},
    v2Contract:{method:'POST',path:'/v2/course-once',bearerSupabaseJWTRequired:true,memberUUIDDerivedFromJWT:true,
      activeEntitlementCheckedPerRequest:true,serverHeldSignedCoursePolicyRequired:true,signedSourcePermissionVerified:true,
      oneUseRequestLedger:true,bodyKeys:['publicId','requestId'],serverCourseBodyPersistence:false,
      serverClientBuildCommitCheck:false,buildCommitSentByClient:false,responseIncludesSignedSourceReceipt:true},
    sourceReceipt:{schemaVersion:'soulgolf.course-source-receipt.v1',signatureCheckedAgainstAuthenticatedTLSLeaf:true,
      expiryBound:true,memberPublicIdRequestIdAndBodyHashBound:true,requiredDirectWatchMode:'paired-device-direct-volatile',
      watchPersistenceFalse:true,serverPersistenceFalse:true,noAITransferTrue:true},
    cache:{storage:'encrypted iOS AES-GCM cache with device-only Keychain key',memberScoped:true,courseScoped:true,
      completeFileProtection:true,excludedFromBackup:true,sourceReceiptAndBodyHashReverifiedOnOpen:true,
      associatedData:'memberId + publicId',serverStoresOnlyAcquisitionMetadataAndHashes:true,currentMemberCacheReadbackObserved:false},
    watch:{v2Path:'native direct paired WCSession',v3WatchRouteRequired:false,receiptReopenedAndRevalidatedBeforeSend:true,
      pairedWatchChallengeRequired:true,pairedWatchReachabilityObserved:false,sendAckObserved:false,physicalAcceptanceObserved:false},
    roundSync:{path:'soulgolf-round-sync',authentication:'Bearer JWT',memberScoped:true,expectedRevisionCAS:true,
      fields:['strokes','putts','puttFeet','teeClubId','fairway','bunkerShots','penalties'],serverReadyRevisionObserved:false},
    actions:{courseRoutesActivated:false,watchRoutesActivated:false,creditsSpent:0,providerRequestMade:false,memberAuthRequestMade:false,
      permissionsIssued:0,productionChanged:false,serviceConfigChanged:false,secretValuesEmitted:false},
    result:{candidateStaticReviewValid:true,v2ServiceContractAvailable:true,providerDispatchReady:false,fullCustomerWorkflowReady:false,
      memberEntitlementVerified:false,currentMemberCacheHitVerified:false,directWatchPhysicalReady:false,
      blockers:['PROVIDER_CALLS_DISABLED','NO_MEMBER_AUTH_OR_ENTITLEMENT_CHECK_PERFORMED','NO_CURRENT_MEMBER_CACHE_READBACK_OR_WATCH_ACK']},
  };
};

const v2InstallationReceipt = (c, now=2_000_000, featureHash=sha('8'), signatureHash=sha('9')) => {
  const r=v2Readiness(c,now,featureHash,signatureHash);
  r.candidate={...r.candidate,appBuildNumber:c.iphoneBuildNumber,appBundleId:c.iphoneBundleId,
    watchBuildNumber:c.watchBuildNumber,watchBundleId:c.watchBundleId};
  r.installationReadiness={candidateBound:true,detachedReviewSignatureVerified:true,developmentV2ServiceContractReady:true,
    physicalFeatureAcceptanceEstablished:false,providerCallsEnabled:false,routesChanged:false,runtimeAuthorizationEvaluated:false,
    signedArchiveAndManifestVerified:true,status:'GO'};
  r.requestTimePolicy={candidateBoundToBuild108:false,currentDescriptorReadback:false,previouslyObservedPolicyBuild:100,
    providerCallsEnabled:false,runtimeAuthorizationEvaluated:false};
  return r;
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

test('V2 readiness permits signed Build107 installation without treating runtime grants as installed-build prerequisites', () => {
  const c=candidate(), featureHash=sha('8'), signatureHash=sha('9'), r=v2Readiness(c,2_000_000,featureHash,signatureHash);
  assert.deepEqual(evaluatePreinstallIntegration({candidate:c,readiness:r,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}),{go:true,blockers:[]});
  assert.equal(r.result.fullCustomerWorkflowReady,false);
  assert.equal(r.requestTimePolicy.providerCallsEnabled,false);
  assert.equal(r.watch.v3WatchRouteRequired,false);
});

test('V2 readiness rejects candidate mismatch, a weakened per-request contract, or any gate side effect', () => {
  const c=candidate(), featureHash=sha('8'), signatureHash=sha('9');
  const wrongCandidate=v2Readiness(c,2_000_000,featureHash,signatureHash);
  wrongCandidate.candidate.sourceCommit='9'.repeat(40);
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:wrongCandidate,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_READINESS_CANDIDATE_MISMATCH'));
  const weakPolicy=v2Readiness(c,2_000_000,featureHash,signatureHash);
  weakPolicy.v2Contract.activeEntitlementCheckedPerRequest=false;
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:weakPolicy,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_REQUEST_CONTRACT_MISMATCH'));
  const sideEffect=v2Readiness(c,2_000_000,featureHash,signatureHash);
  sideEffect.actions.providerRequestMade=true;
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:sideEffect,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_READINESS_SIDE_EFFECTS_DETECTED'));
});

test('installation-only V2 GO is candidate-bound and does not require runtime authorization or provider enablement', () => {
  const c=candidate(), featureHash=sha('8'), signatureHash=sha('9'), r=v2InstallationReceipt(c,2_000_000,featureHash,signatureHash);
  assert.deepEqual(evaluatePreinstallIntegration({candidate:c,readiness:r,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}),{go:true,blockers:[]});
  assert.equal(r.installationReadiness.runtimeAuthorizationEvaluated,false);
  assert.equal(r.installationReadiness.providerCallsEnabled,false);
  r.candidate.archiveTreeSHA256=sha('6');
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:r,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_READINESS_CANDIDATE_MISMATCH'));
});

test('installation-only V2 receipt rejects an overbroad GO or provider side effect', () => {
  const c=candidate(), featureHash=sha('8'), signatureHash=sha('9');
  const routeChange=v2InstallationReceipt(c,2_000_000,featureHash,signatureHash);
  routeChange.installationReadiness.routesChanged=true;
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:routeChange,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_INSTALLATION_GO_INVALID_OR_OVERBROAD'));
  const providerCall=v2InstallationReceipt(c,2_000_000,featureHash,signatureHash);
  providerCall.actions.providerRequestMade=true;
  assert.ok(evaluatePreinstallIntegration({candidate:c,readiness:providerCall,now:2_000_000,
    featureManifestSHA256:featureHash,nativeReviewSignatureSHA256:signatureHash}).blockers.includes('V2_READINESS_SIDE_EFFECTS_DETECTED'));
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


test('signed-discovery readiness requires the three-field contract and matches live source to signed review pins', () => {
  const c=candidate(), now=2_000_000, featureManifestSHA256=sha('8'), nativeReviewSignatureSHA256=sha('9');
  const legacy=v2InstallationReceipt(c,now), r=structuredClone(legacy);
  const pins=Object.fromEntries(DISCOVERY_RUNTIME_FILES.map(path=>[path,digest(path)]));
  const evaluate=receipt=>evaluatePreinstallIntegration({candidate:c,readiness:receipt,now,featureManifestSHA256,
    nativeReviewSignatureSHA256,discoveryRuntimePins:pins});
  r.schemaVersion=V2_DISCOVERY_READINESS_SCHEMA;
  r.service.deployedSourceSHA256={...pins};
  r.service.configUnchangedSinceStart=true;
  r.service.handlers.courseDiscoveryV2=r.service.handlers.fairwayMapperGeometry=true;
  r.service.functions=Object.fromEntries(['soulgolf-course-cache-access','soulgolf-round-sync'].map(slug=>
    [slug,{status:'ACTIVE',verifyJWT:true,version:20}]));
  Object.assign(r.v2Contract,{bodyKeys:['discoveryReceipt','publicId','requestId'],discoveryReceiptRequired:true,
    discoverySignatureVerified:true,discoveryBoundToMemberAndSelectedPublicId:true,discoveryExpiryEnforced:true,
    entitlementRecheckedBeforeDispatch:true,maximumProviderDetailRequests:1,noAutomaticRetry:true});
  assert.equal(evaluate(r).go,true);
  assert.ok(evaluate(legacy).blockers.includes('V2_SIGNED_DISCOVERY_EVIDENCE_REQUIRED'));
  for (const field of ['discoveryReceiptRequired','discoverySignatureVerified','discoveryBoundToMemberAndSelectedPublicId','discoveryExpiryEnforced']) {
    const changed=structuredClone(r);changed.v2Contract[field]=false;
    assert.ok(evaluate(changed).blockers.includes('V2_REQUEST_CONTRACT_MISMATCH'));
  }
  for (const [mutate,blocker] of [
    [x=>x.v2Contract.bodyKeys.pop(),'V2_REQUEST_CONTRACT_MISMATCH'],
    [x=>x.service.deployedSourceSHA256[DISCOVERY_RUNTIME_FILES[0]]=sha('0'),'V2_DISCOVERY_RUNTIME_SOURCE_MISMATCH'],
    [x=>x.service.functions['soulgolf-round-sync'].verifyJWT=false,'V2_SIGNED_DISCOVERY_SERVICE_NOT_READY'],
    [x=>x.candidate.archiveTreeSHA256=sha('0'),'V2_READINESS_CANDIDATE_MISMATCH'],
    [x=>x.actions.providerRequestMade=true,'V2_READINESS_SIDE_EFFECTS_DETECTED'],
  ]) {
    const changed=structuredClone(r);mutate(changed);
    assert.ok(evaluate(changed).blockers.includes(blocker));
  }
});
