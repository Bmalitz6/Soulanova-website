import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CANDIDATE_SERVICE_READINESS_SCHEMA,DEVELOPMENT_PROJECT,createCandidateServiceDescriptor,createCandidateServiceDescriptorFromReview,deriveReviewedCandidateMetadata,validateCandidateServiceReadiness} from './candidate-service-readiness.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
function fixture(){
 const featureManifest=Buffer.from(JSON.stringify({buildNumber:97,sourceCommit:'a'.repeat(40),nativeIntegrationCommit:'e'.repeat(40),
  app:{bundleId:'com.soulanova.wellness',build:'97'},watch:{bundleId:'com.soulanova.wellness.watchkitapp',build:'97'},
  reviewedNativeMetadata:{nativeIntegrationCommit:'e'.repeat(40),associationSourceSHA256:'f'.repeat(64),membershipRule:'declared-course-tee-18-by-hole-id-v1'}}));
 const reviewPayload={sourceTree:{sourceCommit:'a'.repeat(40),gitTree:'b'.repeat(40)},archive:{archiveTreeSHA256:'c'.repeat(64),featureManifestSHA256:sha(featureManifest),hermesSHA256:'1'.repeat(64),appBuild:97,watchBuild:97,appBundleId:'com.soulanova.wellness',watchBundleId:'com.soulanova.wellness.watchkitapp',teamIdentifier:'3TYC2X852W'}};
 const reviewSignature={fixture:true};
 const verifyReview=(bytes,envelope)=>{assert.deepEqual(JSON.parse(bytes.toString('utf8')),reviewPayload);assert.deepEqual(envelope,reviewSignature);return {valid:true,payload:reviewPayload};};
 const {candidate}=deriveReviewedCandidateMetadata({reviewPayload,reviewSignature,featureManifestBytes:featureManifest,verifyReview});
 const pins={'complete-course-policy.mjs':'2'.repeat(64),'serve-device-course-cache-access.mjs':'3'.repeat(64),'scorecard-watch-direct-v3-runtime.mjs':'4'.repeat(64)};
 const descriptor={schemaVersion:CANDIDATE_SERVICE_READINESS_SCHEMA,environment:'development',projectRef:DEVELOPMENT_PROJECT,candidate:{...candidate},
  issuedAt:1000,expiresAt:301000,sourcePins:pins,sourcePinSetSHA256:sha(Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(pins).sort().map(key=>[key,pins[key]]))))),
  featureManifest:featureManifest.toString('base64'),reviewPayload:Buffer.from(JSON.stringify(reviewPayload)).toString('base64'),reviewSignature,
  runtimeConfigPaths:{courseAcquisition:'/trusted/course.json',cacheAccess:'/trusted/cache.json',watchDelivery:'/trusted/watch.json'},
  runtimeConfigSHA256:{courseAcquisition:'0'.repeat(64),cacheAccess:'5'.repeat(64),watchDelivery:'6'.repeat(64)},
  routes:{courseAcquisition:true,cacheAccess:true,directWatchV3:true},
  requestPolicy:Object.fromEntries(['memberAuthentication','activeEnrollment','entitlement','coursePermission','deviceBinding','watchRecipientBinding','expiry','replayProtection'].map(key=>[key,'enforced-per-request']))};
 const cacheRuntime={observed:true,configSHA256:descriptor.runtimeConfigSHA256.cacheAccess,handlerPrepared:true,function:'soulgolf-course-cache-access',projectRef:DEVELOPMENT_PROJECT,jwtVerified:true,registrationContractSHA256:'7'.repeat(64),replacementContractSHA256:'8'.repeat(64)};
 const watchRuntime={observed:true,configSHA256:descriptor.runtimeConfigSHA256.watchDelivery,handlerPrepared:true,developmentRouteConfigured:true,recipientBindingStatus:'enforced-per-request'};
 const descriptorSHA256=sha(Buffer.from(JSON.stringify(descriptor)));
 const activeService={observed:true,activeState:'active',configUnchangedSinceStart:true,startedAt:1000,configSHA256:'9'.repeat(64),watchedConfigHashesMatch:true};
 return {candidate,descriptor,pins,cacheRuntime,watchRuntime,verifyReview,featureManifest,reviewPayload,reviewSignature,descriptorSHA256,observedDescriptorSHA256:descriptorSHA256,activeService};
}

test('static candidate service readiness does not require a customer enrollment or course grant',()=>{
 const f=fixture();
 const result=validateCandidateServiceReadiness({...f,currentSourcePins:f.pins,now:2000,
  // An absent member profile and absent course-specific permission are the
  // ordinary new-member state. Static service readiness must remain independent.
  memberProfile:null,coursePermission:null});
 assert.equal(result.result.go,true);assert.equal(result.memberEnrollmentReady,false);assert.equal(result.courseGrantReady,false);
 assert.equal(result.requestAuthorizationEvaluated,false);assert.equal(result.sideEffects.providerRequests,0);assert.equal(result.sideEffects.authorizationAttempts,0);assert.equal(result.sideEffects.permissionsIssued,0);
 assert.equal(result.result.go,true);assert.equal(result.activeService.configUnchangedSinceStart,true);
 assert.equal(result.handlers.watchDelivery.recipientBindingStatus,'enforced-per-request');assert.equal(result.handlers.cacheAccess.jwtVerified,true);
});

test('candidate descriptor is bound to detached source review, candidate, source pins and three runtime configs',()=>{
 const f=fixture();
 const built=createCandidateServiceDescriptor({candidate:f.candidate,reviewPayload:Buffer.from(f.descriptor.reviewPayload,'base64'),reviewSignature:f.descriptor.reviewSignature,
  sourcePins:f.pins,runtimeConfigPaths:f.descriptor.runtimeConfigPaths,runtimeConfigSHA256:f.descriptor.runtimeConfigSHA256,
  featureManifestBytes:f.featureManifest,routes:f.descriptor.routes,requestPolicy:f.descriptor.requestPolicy,issuedAt:1000,expiresAt:2000,verifyReview:f.verifyReview});
 assert.equal(built.descriptor.schemaVersion,CANDIDATE_SERVICE_READINESS_SCHEMA);assert.equal(built.descriptor.candidate.buildNumber,97);
 assert.equal(built.descriptor.candidate.manifestSHA256,sha(f.featureManifest));assert.equal(built.descriptor.featureManifest,f.featureManifest.toString('base64'));
 assert.equal(built.descriptor.sourcePinSetSHA256,sha(Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(f.pins).sort().map(key=>[key,f.pins[key]]))))));
 assert.equal(built.descriptor.runtimeConfigSHA256.watchDelivery,'6'.repeat(64));assert.equal(sha(built.bytes),built.descriptorSHA256);
 assert.throws(()=>createCandidateServiceDescriptor({candidate:f.candidate,reviewPayload:Buffer.from(f.descriptor.reviewPayload,'base64'),reviewSignature:f.descriptor.reviewSignature,sourcePins:{},featureManifestBytes:f.featureManifest,runtimeConfigPaths:f.descriptor.runtimeConfigPaths,
  runtimeConfigSHA256:f.descriptor.runtimeConfigSHA256,routes:f.descriptor.routes,requestPolicy:f.descriptor.requestPolicy,issuedAt:1000,expiresAt:2000,verifyReview:f.verifyReview}),/SOURCE_PINS/);
});

test('dynamic candidate metadata is derived from signed review and exact feature-manifest bytes',()=>{
 const f=fixture();const c=f.candidate;
 assert.equal(c.manifestSHA256,sha(f.featureManifest));assert.equal(c.archiveSHA256,f.reviewPayload.archive.archiveTreeSHA256);
 assert.equal(c.sourceCommit,f.reviewPayload.sourceTree.sourceCommit);assert.equal(c.membershipRule,'declared-course-tee-18-by-hole-id-v1');
 assert.throws(()=>deriveReviewedCandidateMetadata({reviewPayload:f.reviewPayload,reviewSignature:f.reviewSignature,
  featureManifestBytes:Buffer.from(f.featureManifest.toString().replace('"buildNumber":97','"buildNumber":98')),verifyReview:f.verifyReview}),/FEATURE_MANIFEST_HASH_MISMATCH/);
 const tampered=Buffer.from(JSON.stringify({...JSON.parse(f.featureManifest),nativeIntegrationCommit:'9'.repeat(40)}));
 assert.throws(()=>deriveReviewedCandidateMetadata({reviewPayload:f.reviewPayload,reviewSignature:f.reviewSignature,featureManifestBytes:tampered,verifyReview:f.verifyReview}),/FEATURE_MANIFEST_HASH_MISMATCH/);
});

test('descriptor provisioning derives candidate fields without hand-authored build metadata',()=>{
 const f=fixture();const built=createCandidateServiceDescriptorFromReview({reviewPayload:Buffer.from(f.descriptor.reviewPayload,'base64'),
  reviewSignature:f.reviewSignature,featureManifestBytes:f.featureManifest,sourcePins:f.pins,
  runtimeConfigPaths:f.descriptor.runtimeConfigPaths,runtimeConfigSHA256:f.descriptor.runtimeConfigSHA256,
  routes:f.descriptor.routes,requestPolicy:f.descriptor.requestPolicy,issuedAt:1000,expiresAt:2000,verifyReview:f.verifyReview});
 assert.deepEqual(built.descriptor.candidate,f.candidate);
 assert.equal(built.descriptor.featureManifest, f.featureManifest.toString('base64'));
});

test('candidate mismatch, stale static descriptor, source-pin drift or missing runtime config fail closed',()=>{
 const f=fixture();
 assert.ok(validateCandidateServiceReadiness({...f,candidate:{...f.candidate,buildNumber:98},currentSourcePins:f.pins,now:2000}).result.blockers.includes('CANDIDATE_SERVICE_IDENTITY_MISMATCH'));
 assert.ok(validateCandidateServiceReadiness({...f,currentSourcePins:f.pins,now:301000}).result.blockers.includes('CANDIDATE_SERVICE_DESCRIPTOR_EXPIRED_OR_UNBOUNDED'));
 assert.ok(validateCandidateServiceReadiness({...f,currentSourcePins:{...f.pins,'serve-device-course-cache-access.mjs':'9'.repeat(64)},now:2000}).result.blockers.includes('CANDIDATE_SERVICE_SOURCE_PINS_MISMATCH'));
 assert.ok(validateCandidateServiceReadiness({...f,currentSourcePins:f.pins,cacheRuntime:{...f.cacheRuntime,configSHA256:'0'.repeat(64)},now:2000}).result.blockers.includes('CANDIDATE_SERVICE_RUNTIME_CONFIG_UNVERIFIED'));
});

test('iPhone acquisition readiness is independent of Watch route and recipient authorization',()=>{
 const f=fixture();const descriptor=structuredClone(f.descriptor);
 descriptor.routes.directWatchV3=false;
 delete descriptor.runtimeConfigPaths.watchDelivery;delete descriptor.runtimeConfigSHA256.watchDelivery;
 delete descriptor.requestPolicy.watchRecipientBinding;
 const descriptorSHA256=sha(Buffer.from(JSON.stringify(descriptor)));
 const result=validateCandidateServiceReadiness({...f,descriptor,descriptorSHA256,observedDescriptorSHA256:descriptorSHA256,
  watchRuntime:null,currentSourcePins:f.pins,now:2000});
 assert.equal(result.result.go,true);assert.deepEqual(result.result.blockers,[]);
 assert.equal(result.watchReadiness.enabled,false);assert.equal(result.watchReadiness.ready,false);
 assert.deepEqual(result.watchReadiness.blockers,['WATCH_ROUTE_NOT_REQUESTED']);
});

test('unprepared handlers, failed recipient binding and weakened request policy are not preinstall ready',()=>{
 const f=fixture();
 assert.ok(validateCandidateServiceReadiness({...f,currentSourcePins:f.pins,watchRuntime:{...f.watchRuntime,recipientBindingStatus:'not-verified'},now:2000}).watchReadiness.blockers.includes('WATCH_HANDLER_UNPREPARED'));
 const descriptor={...f.descriptor,requestPolicy:{...f.descriptor.requestPolicy,coursePermission:'skipped'}};
 assert.ok(validateCandidateServiceReadiness({...f,descriptor,currentSourcePins:f.pins,now:2000}).result.blockers.includes('CANDIDATE_SERVICE_REQUEST_POLICY_NOT_FAIL_CLOSED'));
});
