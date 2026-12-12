import {createHash} from 'node:crypto';
import {canonicalDetachedReviewJSON,verifyDevelopmentNativeReview} from './detached-source-review-v1.mjs';

export const CANDIDATE_SERVICE_READINESS_SCHEMA='soulgolf.development.candidate-service-readiness.v3';
export const DEVELOPMENT_PROJECT='rhkaerduobytsmezllpe';
const SHA=/^[a-f0-9]{64}$/;
const COMMIT=/^[a-f0-9]{40}$/;
const hash=value=>createHash('sha256').update(value).digest('hex');
const exactKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());
const sortedPins=pins=>Object.fromEntries(Object.keys(pins??{}).sort().map(name=>[name,pins[name]]));
const CANDIDATE_KEYS=['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256','nativeIntegrationCommit','associationSourceSHA256','membershipRule','nativeReviewSHA256'];

/** Derive candidate identity only from the pinned signed review and the exact
 * feature-manifest bytes named by that review. This keeps package-file hashes
 * (which are not the signed manifest hash) out of the candidate identity. */
export function deriveReviewedCandidateMetadata({reviewPayload,reviewSignature,featureManifestBytes,
  verifyReview=verifyDevelopmentNativeReview}={}){
  const reviewBytes=Buffer.isBuffer(reviewPayload)?reviewPayload:canonicalDetachedReviewJSON(reviewPayload);
  if(!Buffer.isBuffer(featureManifestBytes)||featureManifestBytes.length<1||featureManifestBytes.length>2_000_000)
    throw Error('CANDIDATE_SERVICE_FEATURE_MANIFEST_BYTES_REQUIRED');
  const verified=verifyReview(reviewBytes,reviewSignature),review=verified.payload;
  if(!verified.valid)throw Error('CANDIDATE_SERVICE_REVIEW_SIGNATURE_INVALID');
  if(hash(featureManifestBytes)!==review.archive.featureManifestSHA256)
    throw Error('CANDIDATE_SERVICE_FEATURE_MANIFEST_HASH_MISMATCH');
  let manifest;
  try{manifest=JSON.parse(featureManifestBytes.toString('utf8'));}catch{throw Error('CANDIDATE_SERVICE_FEATURE_MANIFEST_INVALID');}
  const meta=manifest?.reviewedNativeMetadata;
  if(!Number.isSafeInteger(manifest?.buildNumber)||manifest.buildNumber!==review.archive.appBuild||
     manifest.buildNumber!==review.archive.watchBuild||manifest.sourceCommit!==review.sourceTree.sourceCommit||
     manifest.nativeIntegrationCommit!==meta?.nativeIntegrationCommit||
     typeof meta?.nativeIntegrationCommit!=='string'||!COMMIT.test(meta.nativeIntegrationCommit)||
     typeof meta?.associationSourceSHA256!=='string'||!SHA.test(meta.associationSourceSHA256)||
     typeof meta?.membershipRule!=='string'||meta.membershipRule.length<3||
     manifest.app?.bundleId!==review.archive.appBundleId||manifest.watch?.bundleId!==review.archive.watchBundleId||
     Number(manifest.app?.build)!==review.archive.appBuild||Number(manifest.watch?.build)!==review.archive.watchBuild)
    throw Error('CANDIDATE_SERVICE_FEATURE_MANIFEST_BINDING_INVALID');
  const nativeReviewSHA256=hash(Buffer.from(JSON.stringify(meta),'utf8'));
  return Object.freeze({candidate:Object.freeze({buildNumber:review.archive.appBuild,
    sourceCommit:review.sourceTree.sourceCommit,sourceTreeID:review.sourceTree.gitTree,
    archiveSHA256:review.archive.archiveTreeSHA256,manifestSHA256:review.archive.featureManifestSHA256,
    nativeIntegrationCommit:meta.nativeIntegrationCommit,associationSourceSHA256:meta.associationSourceSHA256,
    membershipRule:meta.membershipRule,nativeReviewSHA256}),featureManifestSHA256:hash(featureManifestBytes),
    featureManifestBytes:Buffer.from(featureManifestBytes),reviewPayloadBytes:Buffer.from(reviewBytes),review});
}

export function createCandidateServiceDescriptor({candidate,reviewPayload,reviewSignature,sourcePins,runtimeConfigPaths,runtimeConfigSHA256,
  featureManifestBytes,routes,requestPolicy,issuedAt,expiresAt,verifyReview=verifyDevelopmentNativeReview}={}){
  const exactCandidate=Object.fromEntries(CANDIDATE_KEYS.map(key=>[key,candidate?.[key]]));
  const pbytes=Buffer.isBuffer(reviewPayload)?reviewPayload:canonicalDetachedReviewJSON(reviewPayload);
  const verified=verifyReview(pbytes,reviewSignature),p=verified.payload;
  const derived=deriveReviewedCandidateMetadata({reviewPayload:pbytes,reviewSignature,featureManifestBytes,verifyReview});
  if(!verified.valid||!exactKeys(candidate,CANDIDATE_KEYS)||p.sourceTree.sourceCommit!==candidate.sourceCommit||
     p.sourceTree.gitTree!==candidate.sourceTreeID||p.archive.archiveTreeSHA256!==candidate.archiveSHA256||
     p.archive.featureManifestSHA256!==candidate.manifestSHA256||
     CANDIDATE_KEYS.some(key=>derived.candidate[key]!==candidate[key])||
     p.archive.appBuild!==candidate.buildNumber||p.archive.watchBuild!==candidate.buildNumber||
     p.archive.appBundleId!=='com.soulanova.wellness'||p.archive.watchBundleId!=='com.soulanova.wellness.watchkitapp')
    throw Error('CANDIDATE_SERVICE_REVIEW_BINDING_INVALID');
  if(!exactKeys(routes,['courseAcquisition','cacheAccess','directWatchV3'])||routes.courseAcquisition!==true||routes.cacheAccess!==true||typeof routes.directWatchV3!=='boolean')
    throw Error('CANDIDATE_SERVICE_ROUTE_CONTRACTS_INVALID');
  const runtimeKeys=routes.directWatchV3?['courseAcquisition','cacheAccess','watchDelivery']:['courseAcquisition','cacheAccess'];
  if(!exactKeys(runtimeConfigPaths,runtimeKeys)||
     !exactKeys(runtimeConfigSHA256,runtimeKeys)||
     Object.values(runtimeConfigPaths).some(path=>typeof path!=='string'||!path.startsWith('/'))||
     Object.values(runtimeConfigSHA256).some(value=>!SHA.test(value??'')))throw Error('CANDIDATE_SERVICE_RUNTIME_CONFIG_BINDING_INVALID');
  const pinMap=sortedPins(sourcePins);
  if(!Object.keys(pinMap).length||Object.values(pinMap).some(value=>!SHA.test(value??'')))throw Error('CANDIDATE_SERVICE_SOURCE_PINS_INVALID');
  if(!Number.isSafeInteger(issuedAt)||!Number.isSafeInteger(expiresAt)||issuedAt>expiresAt||expiresAt-issuedAt>10*60*1000)
    throw Error('CANDIDATE_SERVICE_DESCRIPTOR_LIFETIME_INVALID');
  const descriptor={schemaVersion:CANDIDATE_SERVICE_READINESS_SCHEMA,environment:'development',projectRef:DEVELOPMENT_PROJECT,
    candidate:exactCandidate,featureManifest:Buffer.from(featureManifestBytes).toString('base64'),issuedAt,expiresAt,sourcePins:pinMap,
    sourcePinSetSHA256:hash(Buffer.from(JSON.stringify(pinMap))),reviewPayload:pbytes.toString('base64'),reviewSignature,
    runtimeConfigPaths,runtimeConfigSHA256,routes,requestPolicy};
  return {descriptor,bytes:canonicalDetachedReviewJSON(descriptor),descriptorSHA256:hash(canonicalDetachedReviewJSON(descriptor))};
}

/** Build readiness directly from the signed candidate artifacts. Callers do
 * not hand-author a build number, manifest digest, association hash or
 * membership rule; all are derived from the pinned review and manifest. */
export function createCandidateServiceDescriptorFromReview({reviewPayload,reviewSignature,featureManifestBytes,
  sourcePins,runtimeConfigPaths,runtimeConfigSHA256,routes,requestPolicy,issuedAt,expiresAt,
  verifyReview=verifyDevelopmentNativeReview}={}){
  const {candidate}=deriveReviewedCandidateMetadata({reviewPayload,reviewSignature,featureManifestBytes,verifyReview});
  return createCandidateServiceDescriptor({candidate,reviewPayload,reviewSignature,featureManifestBytes,sourcePins,
    runtimeConfigPaths,runtimeConfigSHA256,routes,requestPolicy,issuedAt,expiresAt,verifyReview});
}

/**
 * Validate candidate-bound Development service preparation without requiring
 * a particular member's device enrollment or a course-specific permission.
 * This is deliberately only a deployment/pre-install check. It does not grant
 * any request authority: every handler must keep its normal member, device,
 * entitlement, source-permission, recipient, expiry and replay checks.
 *
 * `reviewSignatureValid` must come from verification of the separately pinned
 * detached source-review signature; it is not inferred from candidate fields.
 * `observed` handler/config facts must come from the read-only host observer.
 */
export function validateCandidateServiceReadiness({candidate,descriptor,currentSourcePins,
  verifyReview=verifyDevelopmentNativeReview,descriptorSHA256,observedDescriptorSHA256,activeService,cacheRuntime,watchRuntime,now=Date.now()}={}){
  const blockers=[],watchBlockers=[];
  const requiredDescriptorKeys=['schemaVersion','environment','projectRef','candidate','issuedAt','expiresAt',
  'featureManifest','sourcePins','sourcePinSetSHA256','reviewPayload','reviewSignature','runtimeConfigPaths','runtimeConfigSHA256','routes','requestPolicy'];
  if(!exactKeys(descriptor,requiredDescriptorKeys)||descriptor.schemaVersion!==CANDIDATE_SERVICE_READINESS_SCHEMA||
     descriptor.environment!=='development'||descriptor.projectRef!==DEVELOPMENT_PROJECT)blockers.push('CANDIDATE_SERVICE_DESCRIPTOR_INVALID');
  if(!Number.isSafeInteger(descriptor?.issuedAt)||!Number.isSafeInteger(descriptor?.expiresAt)||
     descriptor.issuedAt>now||descriptor.expiresAt<=now||descriptor.expiresAt-descriptor.issuedAt>10*60*1000)
    blockers.push('CANDIDATE_SERVICE_DESCRIPTOR_EXPIRED_OR_UNBOUNDED');
  if(!SHA.test(descriptorSHA256??'')||descriptorSHA256!==observedDescriptorSHA256)
    blockers.push('CANDIDATE_SERVICE_DESCRIPTOR_HASH_MISMATCH');
  if(activeService?.observed!==true||activeService?.activeState!=='active'||activeService?.configUnchangedSinceStart!==true||
     activeService?.watchedConfigHashesMatch!==true||!Number.isSafeInteger(activeService?.startedAt)||activeService.startedAt>now||
     !SHA.test(activeService?.configSHA256??''))
    blockers.push('CANDIDATE_SERVICE_ACTIVE_PROCESS_OR_CONFIG_UNVERIFIED');

  const candidateKeys=['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256','nativeIntegrationCommit',
    'associationSourceSHA256','membershipRule','nativeReviewSHA256'];
  if(!exactKeys(descriptor?.candidate,candidateKeys)||!candidate||candidateKeys.some(key=>descriptor.candidate[key]!==candidate[key]))
    blockers.push('CANDIDATE_SERVICE_IDENTITY_MISMATCH');
  if(!COMMIT.test(candidate?.sourceCommit??'')||!COMMIT.test(candidate?.sourceTreeID??'')||
     !COMMIT.test(candidate?.nativeIntegrationCommit??'')||!['archiveSHA256','manifestSHA256','associationSourceSHA256','nativeReviewSHA256'].every(key=>SHA.test(candidate?.[key]??''))||
     typeof candidate?.membershipRule!=='string'||candidate.membershipRule.length<3)
    blockers.push('CANDIDATE_SERVICE_IDENTITY_INVALID');

  const pins=sortedPins(descriptor?.sourcePins);
  if(!descriptor?.sourcePins||Array.isArray(descriptor.sourcePins)||Object.keys(pins).length===0||
     Object.values(pins).some(value=>!SHA.test(value??''))||
     JSON.stringify(pins)!==JSON.stringify(sortedPins(currentSourcePins))||
     descriptor.sourcePinSetSHA256!==hash(Buffer.from(JSON.stringify(pins))))
    blockers.push('CANDIDATE_SERVICE_SOURCE_PINS_MISMATCH');
  let verifiedReview=null;
  try{
    const bytes=Buffer.from(descriptor.reviewPayload,'base64');
    if(!bytes.length||bytes.toString('base64')!==descriptor.reviewPayload)throw Error();
    verifiedReview=verifyReview(bytes,descriptor.reviewSignature);
    const p=verifiedReview.payload;
    const manifestBytes=Buffer.from(descriptor.featureManifest??'','base64');
    if(!manifestBytes.length||manifestBytes.toString('base64')!==descriptor.featureManifest)throw Error();
    const derived=deriveReviewedCandidateMetadata({reviewPayload:bytes,reviewSignature:descriptor.reviewSignature,featureManifestBytes:manifestBytes,verifyReview});
    if(!verifiedReview.valid||p.sourceTree.sourceCommit!==candidate.sourceCommit||p.sourceTree.gitTree!==candidate.sourceTreeID||
       p.archive.archiveTreeSHA256!==candidate.archiveSHA256||p.archive.appBuild!==candidate.buildNumber||
       p.archive.featureManifestSHA256!==candidate.manifestSHA256||CANDIDATE_KEYS.some(key=>derived.candidate[key]!==candidate[key])||
       p.archive.watchBuild!==candidate.buildNumber||p.archive.appBundleId!=='com.soulanova.wellness'||
       p.archive.watchBundleId!=='com.soulanova.wellness.watchkitapp')throw Error();
  }catch{blockers.push('CANDIDATE_SERVICE_STATIC_REVIEW_UNVERIFIED');}
  const routes=descriptor?.routes;
  const watchEnabled=routes?.directWatchV3===true;
  const runtimeKeys=watchEnabled?['courseAcquisition','cacheAccess','watchDelivery']:['courseAcquisition','cacheAccess'];
  const cfg=descriptor?.runtimeConfigSHA256;
  const paths=descriptor?.runtimeConfigPaths;
  if(!exactKeys(paths,runtimeKeys)||
     Object.values(paths).some(path=>typeof path!=='string'||!path.startsWith('/'))||
     !exactKeys(cfg,runtimeKeys)||Object.values(cfg).some(value=>!SHA.test(value??''))||
     !SHA.test(descriptorSHA256??'')||descriptorSHA256!==observedDescriptorSHA256||
     cacheRuntime?.configSHA256!==cfg.cacheAccess||cacheRuntime?.observed!==true)
    blockers.push('CANDIDATE_SERVICE_RUNTIME_CONFIG_UNVERIFIED');

  if(!exactKeys(routes,['courseAcquisition','cacheAccess','directWatchV3'])||
     routes.courseAcquisition!==true||routes.cacheAccess!==true||typeof routes.directWatchV3!=='boolean')
    blockers.push('CANDIDATE_SERVICE_ROUTE_CONTRACTS_UNPREPARED');
  if(cacheRuntime?.handlerPrepared!==true||cacheRuntime?.function!=='soulgolf-course-cache-access'||
     cacheRuntime?.projectRef!==DEVELOPMENT_PROJECT||cacheRuntime?.jwtVerified!==true||
     !SHA.test(cacheRuntime?.registrationContractSHA256??'')||!SHA.test(cacheRuntime?.replacementContractSHA256??''))
    blockers.push('CANDIDATE_SERVICE_CACHE_ACCESS_UNPREPARED');
  if(!watchEnabled)watchBlockers.push('WATCH_ROUTE_NOT_REQUESTED');
  else{
    if(!runtimeKeys.includes('watchDelivery')||watchRuntime?.configSHA256!==cfg?.watchDelivery||watchRuntime?.observed!==true)
      watchBlockers.push('WATCH_RUNTIME_CONFIG_UNVERIFIED');
    if(watchRuntime?.handlerPrepared!==true||watchRuntime?.developmentRouteConfigured!==true||
       watchRuntime?.recipientBindingStatus!=='enforced-per-request')watchBlockers.push('WATCH_HANDLER_UNPREPARED');
  }

  const policy=descriptor?.requestPolicy;
  const policyKeys=['memberAuthentication','activeEnrollment','entitlement','coursePermission','deviceBinding','expiry','replayProtection',...(watchEnabled?['watchRecipientBinding']:[])];
  if(!exactKeys(policy,policyKeys)||policyKeys.some(key=>policy[key]!=='enforced-per-request'))
    blockers.push('CANDIDATE_SERVICE_REQUEST_POLICY_NOT_FAIL_CLOSED');

  const unique=[...new Set(blockers)];
  return Object.freeze({schemaVersion:CANDIDATE_SERVICE_READINESS_SCHEMA,environment:'development',projectRef:DEVELOPMENT_PROJECT,
    observedAt:now,validUntil:descriptor?.expiresAt??null,candidate:{...candidate},descriptorSHA256:descriptorSHA256??null,
    sourcePins:pins,sourcePinSetSHA256:descriptor?.sourcePinSetSHA256??null,
    review:{signatureValid:!!verifiedReview&&!unique.includes('CANDIDATE_SERVICE_STATIC_REVIEW_UNVERIFIED'),
      signerKeyId:descriptor?.reviewSignature?.signerKeyId??null,signerCertificateSHA256:descriptor?.reviewSignature?.signerCertificateSHA256??null,
      payloadSHA256:descriptor?.reviewSignature?.payloadSHA256??null},
    runtimeConfigSHA256:descriptor?.runtimeConfigSHA256??null,
    activeService:{observed:activeService?.observed===true,activeState:activeService?.activeState??null,
      configUnchangedSinceStart:activeService?.configUnchangedSinceStart===true,startedAt:activeService?.startedAt??null,
      configSHA256:activeService?.configSHA256??null,watchedConfigHashesMatch:activeService?.watchedConfigHashesMatch===true},
    routes:descriptor?.routes??null,
    handlers:{courseAcquisition:{prepared:descriptor?.routes?.courseAcquisition===true,route:'/course-once'},
      cacheAccess:{prepared:cacheRuntime?.handlerPrepared===true,function:cacheRuntime?.function??null,projectRef:cacheRuntime?.projectRef??null,
        jwtVerified:cacheRuntime?.jwtVerified===true,registrationContractSHA256:cacheRuntime?.registrationContractSHA256??null,
        replacementContractSHA256:cacheRuntime?.replacementContractSHA256??null},
      watchDelivery:{enabled:watchEnabled,prepared:watchRuntime?.handlerPrepared===true,developmentRouteConfigured:watchRuntime?.developmentRouteConfigured===true,
        recipientBindingStatus:watchRuntime?.recipientBindingStatus??'not-verified'}},
    requestPolicy:descriptor?.requestPolicy??null,
    memberEnrollmentReady:false,courseGrantReady:false,requestAuthorizationEvaluated:false,
    sideEffects:{providerRequests:0,creditsSpent:0,authorizationAttempts:0,permissionsIssued:0,configWrites:0},
    watchReadiness:{enabled:watchEnabled,ready:watchEnabled&&watchBlockers.length===0,blockers:[...new Set(watchBlockers)]},
    result:{go:unique.length===0,blockers:unique}});
}
