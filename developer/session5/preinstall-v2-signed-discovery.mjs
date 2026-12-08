import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEVELOPMENT_ORIGIN, DEVELOPMENT_PROJECT, DISCOVERY_RUNTIME_FILES, V2_DISCOVERY_READINESS_SCHEMA,
  evaluatePreinstallIntegration, reviewedDiscoveryRuntimePins, verifiedCandidateManifest, verifySignedCandidateArtifacts,
} from '../../mobile-app/tools/preinstall-integration-gate.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const roundFunction = 'soulgolf-round-sync';
const cacheFunction = 'soulgolf-course-cache-access';
const reviewedRoundSync = {
  version: 21,
  files: {
    'soulgolf-round-sync/index.ts': '43ec32e7df51f7b0734432ef223c35a0e88a4ea0749e140f8a4b553b8b5ac458',
    '_shared/soulgolf-round-sync.mjs': '97ac159739ef6cd41eea43a9acbce6e92ebd03bf5f3849e2470394cddaffde5e',
    '_shared/soulfuel-entitlement.mjs': '8622dd8ea01d0f0ab1da489545d7b79e5ae0d2545d4a7d89e97f497b3f8d88e1',
  },
};

function readFunctions(directory) {
  const rows = JSON.parse(execFileSync('supabase', ['functions','list',`--remote=${DEVELOPMENT_PROJECT}`,'--output','json','--workdir',directory],
    { encoding: 'utf8', timeout: 25_000, stdio: ['ignore','pipe','ignore'] }));
  return Object.fromEntries(rows.filter(row => [cacheFunction,roundFunction].includes(row.slug)).map(row =>
    [row.slug,{status:row.status,verifyJWT:row.verify_jwt,version:row.version}]));
}

async function observeFunctions() {
  const directory = await mkdtemp(join(tmpdir(),'soulgolf-round-sync-readback-'));
  try {
    const before = readFunctions(directory);
    if (before[roundFunction]?.version !== reviewedRoundSync.version) throw new Error('DEVELOPMENT_ROUND_SYNC_VERSION_UNREVIEWED');
    execFileSync('supabase',['functions','download',roundFunction,'--use-api',`--remote=${DEVELOPMENT_PROJECT}`,'--workdir',directory],
      {timeout:25_000,stdio:'ignore'});
    for (const [path,digest] of Object.entries(reviewedRoundSync.files)) {
      if (sha256(await readFile(join(directory,'supabase/functions',path))) !== digest) throw new Error('DEVELOPMENT_ROUND_SYNC_SOURCE_MISMATCH');
    }
    const after = readFunctions(directory);
    if ([cacheFunction,roundFunction].some(slug => JSON.stringify(before[slug]) !== JSON.stringify(after[slug]))) {
      throw new Error('DEVELOPMENT_FUNCTION_CHANGED_DURING_OBSERVATION');
    }
    return after;
  } finally {
    // This directory was created solely for this local source readback.
    await rm(directory,{recursive:true,force:true});
  }
}

async function readService() {
  const probe = fileURLToPath(new URL('./observe-v2-development.py',import.meta.url));
  const snapshot = () => JSON.parse(execFileSync('python3',['-B',probe,...DISCOVERY_RUNTIME_FILES],
    {encoding:'utf8',timeout:25_000,stdio:['ignore','pipe','inherit']}));
  const before = snapshot();
  const health = await fetch(`${DEVELOPMENT_ORIGIN}/health`,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000)});
  if (!health.ok) throw new Error('DEVELOPMENT_HEALTH_UNAVAILABLE');
  const state = await health.json();
  const after = snapshot();
  const config = after.files['/var/lib/soulgolf-dev/synthetic.json'];
  return {
    environment:'development',projectRef:DEVELOPMENT_PROJECT,origin:DEVELOPMENT_ORIGIN,status:state.status,
    serviceActive:after.state==='active',healthHTTP:health.status,serviceStartedAt:new Date(after.startedAt*1000).toISOString(),
    gatewayConfigSHA256:config.sha256,
    configUnchangedSinceStart:JSON.stringify(before)===JSON.stringify(after) &&
      Object.values(after.files).every(file=>file.updatedAt<after.startedAt+1),
    providerCallsEnabled:state.providerCallsEnabled,
    handlers:{
      courseDiscoveryV2:state.memberCourseHandlerReadiness?.courseDiscoveryV2,
      memberCourseAcquisitionV2:state.memberCourseHandlerReadiness?.memberCourseAcquisitionV2,
      requestTimeAcquisition:state.memberCourseHandlerReadiness?.requestTimeAcquisition,
      courseStatus:state.memberCourseHandlerReadiness?.courseStatus,cacheAccess:state.memberCourseHandlerReadiness?.cacheAccess,
      fairwayMapperGeometry:state.fairwayMapperGeometryMounted,watchAuthorizationV3:state.memberCourseHandlerReadiness?.watchAuthorization,
    },
    deployedSourceSHA256:Object.fromEntries(DISCOVERY_RUNTIME_FILES.map(path=>[path,after.files[`/opt/soulgolf-dev/${path}`].sha256])),
  };
}

async function main([archivePath,featureManifestPath,reviewPayloadPath,reviewSignaturePath,candidatePath,outputPath]) {
  if (!outputPath) throw new Error('Usage: node developer/session5/preinstall-v2-signed-discovery.mjs <archive> <feature manifest> <review payload> <review signature> <verified candidate> <readiness output>');
  const candidate = await verifySignedCandidateArtifacts({archivePath,featureManifestPath,reviewPayloadPath,reviewSignaturePath});
  if (!(await readFile(candidatePath)).equals(verifiedCandidateManifest(candidate))) throw new Error('VERIFIED_CANDIDATE_PACKAGE_MISMATCH');
  const featureBytes = await readFile(featureManifestPath);
  const manifest = JSON.parse(featureBytes);
  const review = JSON.parse(await readFile(reviewPayloadPath));
  const featureManifestSHA256 = sha256(featureBytes);
  const nativeReviewSignatureSHA256 = sha256(await readFile(reviewSignaturePath));
  const discoveryRuntimePins = reviewedDiscoveryRuntimePins(review);
  if (manifest.courseAcquisitionRuntime?.route !== 'POST /v2/course-once' ||
      manifest.automaticWatchDelivery?.providerReceiptGrantEnforcedByNativeReceiver !== true ||
      manifest.automaticWatchDelivery?.licensedDataQueueOrWatchPersistence !== false ||
      !manifest.automaticWatchDelivery?.iPhoneHermesMarkersVerified?.includes('memberCourseV2Acquire') ||
      review.reviewStatus !== 'PASS_STATIC_REVIEW_WITH_LIMITS' || !discoveryRuntimePins) throw new Error('DISCOVERY_CANDIDATE_CONTRACT_UNVERIFIED');
  const [service,functions] = await Promise.all([readService(),observeFunctions()]);
  const observedAt=Date.now();
  // These are static properties of the reviewed and hash-matched handlers,
  // the verified native archive, and the round-sync source read back above.
  const readiness = {
    schemaVersion: V2_DISCOVERY_READINESS_SCHEMA,environment:'development',observedAt,validUntil:observedAt+300_000,
    candidate:{
      appBuildNumber:candidate.iphoneBuildNumber,appBundleId:candidate.iphoneBundleId,watchBuildNumber:candidate.watchBuildNumber,
      watchBundleId:candidate.watchBundleId,archiveTreeSHA256:candidate.archiveSHA256,associationSourceSHA256:candidate.associationSourceSHA256,
      buildNumber:candidate.buildNumber,candidatePackageSHA256:candidate.manifestSHA256,featureManifestSHA256,membershipRule:candidate.membershipRule,
      nativeIntegrationCommit:candidate.nativeIntegrationCommit,nativeReviewPayloadSHA256:candidate.nativeReviewEvidence.payloadSHA256,
      nativeReviewSignatureSHA256,sourceCommit:candidate.sourceCommit,sourceTreeID:candidate.sourceTreeID,
    },
    service:{...service,functions},
    review:{valid:true,reviewStatus:review.reviewStatus,authorizesAcquisition:false,authorizesProviderSpend:false,authorizesWatchTransfer:false,
      signerKeyId:candidate.nativeReviewEvidence.signerKeyId,payloadSHA256:candidate.nativeReviewEvidence.payloadSHA256},
    installationReadiness:{status:'GO',candidateBound:true,detachedReviewSignatureVerified:true,signedArchiveAndManifestVerified:true,
      developmentV2ServiceContractReady:true,physicalFeatureAcceptanceEstablished:false,providerCallsEnabled:false,
      routesChanged:false,runtimeAuthorizationEvaluated:false},
    v2Contract:{method:'POST',path:'/v2/course-once',bodyKeys:['discoveryReceipt','publicId','requestId'],
      bearerSupabaseJWTRequired:true,memberUUIDDerivedFromJWT:true,activeEntitlementCheckedPerRequest:true,oneUseRequestLedger:true,
      discoveryReceiptRequired:true,discoverySignatureVerified:true,discoveryBoundToMemberAndSelectedPublicId:true,discoveryExpiryEnforced:true,
      entitlementRecheckedBeforeDispatch:true,maximumProviderDetailRequests:1,noAutomaticRetry:true,serverCourseBodyPersistence:false,
      serverClientBuildCommitCheck:false,buildCommitSentByClient:false,responseIncludesSignedSourceReceipt:true},
    sourceReceipt:{schemaVersion:'soulgolf.course-source-receipt.v1',signatureCheckedAgainstAuthenticatedTLSLeaf:true,
      expiryBound:true,memberPublicIdRequestIdAndBodyHashBound:true,requiredDirectWatchMode:'paired-device-direct-volatile',
      watchPersistenceFalse:true,serverPersistenceFalse:true,noAITransferTrue:true},
    cache:{storage:'encrypted iOS AES-GCM cache with device-only Keychain key',memberScoped:true,courseScoped:true,
      completeFileProtection:true,excludedFromBackup:true,sourceReceiptAndBodyHashReverifiedOnOpen:true,associatedData:'memberId + publicId',
      serverStoresOnlyAcquisitionMetadataAndHashes:true},
    watch:{v2Path:'native direct paired WCSession',v3WatchRouteRequired:false,receiptReopenedAndRevalidatedBeforeSend:true,
      pairedWatchChallengeRequired:true,pairedWatchReachabilityObserved:false,sendAckObserved:false,physicalAcceptanceObserved:false},
    roundSync:{path:roundFunction,authentication:'Bearer JWT',memberScoped:true,expectedRevisionCAS:true,
      fields:['strokes','putts','fairway','bunkerShots','penalties']},
    actions:{courseRoutesActivated:false,watchRoutesActivated:false,creditsSpent:0,providerRequestMade:false,memberAuthRequestMade:false,
      permissionsIssued:0,productionChanged:false,serviceConfigChanged:false,secretValuesEmitted:false},
    requestTimePolicy:{providerCallsEnabled:service.providerCallsEnabled,runtimeAuthorizationEvaluated:false},
    result:{candidateStaticReviewValid:true,v2ServiceContractAvailable:true,providerDispatchReady:false,fullCustomerWorkflowReady:false,
      memberEntitlementVerified:false,currentMemberCacheHitVerified:false,directWatchPhysicalReady:false,
      blockers:['NO_LIVE_MEMBER_ACQUISITION_OR_PHYSICAL_WATCH_TEST']},
  };
  const result = evaluatePreinstallIntegration({candidate,readiness,featureManifestSHA256,nativeReviewSignatureSHA256,discoveryRuntimePins});
  if (!result.go) throw new Error(result.blockers.join(', '));
  await writeFile(outputPath,JSON.stringify(readiness)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({status:'GO',candidate:candidate.sourceCommit,outputPath,validUntil:readiness.validUntil}));
}

main(process.argv.slice(2)).catch(error=>{ console.error(error.message); process.exitCode=1; });
