// Owner-operated replacement mode for the existing8449 TLS channel. Never a Metro server.
// Import/--prepare-review/--check do not authenticate or request any course.
import {createServer} from 'node:https';import {mkdir,lstat,open,readFile} from 'node:fs/promises';import {X509Certificate} from 'node:crypto';import {join,dirname} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
import {privateRead,privateIPv4} from './issue-synthetic-device.mjs';import {signedMetadata,verifySignedMetadata,DEVELOPMENT_V2_AUTHORITY_DIRECTORY} from './development-enrollment-v2.mjs';import {deviceEnrollmentCurrent} from './device-revocation-v2.mjs';import {createOwnerMemberBinding,createSupabaseVerifier} from './owner-member-binding.mjs';import {loadDevelopmentPublicKey} from './serve-synthetic-phone.mjs';
import {prepareCompleteCourseReview,verifyCompleteCourseReview,courseHostGrant,sha256} from './complete-course-policy.mjs';import {createCompleteCourseHandler,MOBILE_COURSE_ONCE_ROUTE} from './complete-course-delivery.mjs';
import {prepareDeviceCacheAccessRuntime,createDeviceCacheAccessRuntimeHandler} from './serve-device-course-cache-access.mjs';
import {verifyDeviceCachePermission} from './course-device-cache-authority.mjs';import {prepareDeviceCacheAcquisition,prepareDeviceCacheAcquisitionTLSLeafV2,validateTLSLeafAcquisitionSigner} from './course-device-cache-acquisition.mjs';
import {issueFreshCourseCachePermission,FRESH_COURSE_CACHE_PERMISSION_ISSUER} from './issue-fresh-course-cache-permission.mjs';
import {issueRequestTimeCoursePermission,REQUEST_TIME_COURSE_PERMISSION_SCHEMA} from './request-time-course-permission.mjs';
import {createDevelopmentMemberGolfRouter,validateDevelopmentMemberGolfRuntime} from './development-member-golf-router.mjs';
import {prepareScorecardWatchDirectV3Route,preflightScorecardWatchDirectV3Route} from './scorecard-watch-direct-v3-runtime.mjs';
import {createStonyDetailServerAdapter,protectedProviderFileReader,stonyServerPermissionFailures} from './stony-detail-server-adapter.mjs';
import {prepareRequestTimeCompleteCourseScope,createRequestTimeCompleteCoursePolicyHandler} from './request-time-complete-course-scope.mjs';
import {deriveRequestTimeNativeReview} from './request-time-complete-course-scope.mjs';
const base=dirname(fileURLToPath(import.meta.url));export const COMPLETE_SELECTION_DIRECTORY=join(base,'private','stony-complete-course-v1');
const STABLE_GOLF_ORIGIN='https://golf-dev.soulanova.com';
const dynamicCachePermissionConfigured=config=>config?.cachePermissionIssuance?.schemaVersion===FRESH_COURSE_CACHE_PERMISSION_ISSUER&&
 config.cachePermissionIssuance.enabled===true&&config.cachePermissionIssuance.watchTransfer===false&&
 config.cachePermissionIssuance.serverPersistence===false&&config.cachePermissionIssuance.deviceBackup===false&&
 JSON.stringify(Object.keys(config.cachePermissionIssuance).sort())===JSON.stringify(['schemaVersion','enabled','watchTransfer','serverPersistence','deviceBackup'].sort());
export function registerFreshCachePermission({registerCachePermission,signedPermission,caDER,coursePolicy,
 coursePolicySHA256,activeEnrollment,now=Date.now()}={}){
 if(typeof registerCachePermission!=='function'||!Buffer.isBuffer(caDER)||!coursePolicy||!activeEnrollment)
  throw Error('REQUEST_TIME_INITIAL_CACHE_PERMISSION_REGISTRY_REQUIRED');
 const permission=verifyDeviceCachePermission(signedPermission,caDER);
 if(permission.publicId!==coursePolicy.publicId||permission.memberScope!==activeEnrollment.memberScope||
    permission.installationScope!==activeEnrollment.installationScope||permission.acquisitionPolicySHA256!==coursePolicySHA256||
    permission.associationSourceSHA256!==coursePolicy.review?.associationSourceSHA256||
    permission.nativeIntegrationCommit!==coursePolicy.review?.nativeIntegrationCommit||permission.watchTransfer!==false||
    permission.requestNotBefore>now||permission.requestNotAfter<=now||activeEnrollment.validUntil<=now||
    !/^[a-f0-9]{64}$/.test(activeEnrollment.clientCertificateSHA256??''))
  throw Error('REQUEST_TIME_CACHE_PERMISSION_BINDING_INVALID');
 const digest=registerCachePermission({publicId:permission.publicId,signedPermission,
  clientCertificateSHA256:activeEnrollment.clientCertificateSHA256,coursePolicySHA256,
  associationSourceSHA256:permission.associationSourceSHA256,nativeIntegrationCommit:permission.nativeIntegrationCommit});
 if(digest!==sha256(Buffer.from(signedPermission.payloadBase64,'base64')))
  throw Error('REQUEST_TIME_CACHE_PERMISSION_REGISTRATION_FAILED');
 return digest;
}
const REQUEST_TIME_COURSE_PERMISSION_CONFIG=Object.freeze({schemaVersion:REQUEST_TIME_COURSE_PERMISSION_SCHEMA,enabled:true,
 maximumLifetimeMs:300000,maximumRequests:1,maximumCredits:3,requiresCurrentEnrollment:true,requiresCurrentMembership:true,
 requiresSignedCoursePolicy:true,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:false});
const hasRequestTimeCoursePermissionConfig=value=>!!value&&JSON.stringify(Object.keys(value).sort())===JSON.stringify(Object.keys(REQUEST_TIME_COURSE_PERMISSION_CONFIG).sort())&&
 Object.entries(REQUEST_TIME_COURSE_PERMISSION_CONFIG).every(([key,expected])=>value[key]===expected);
// Session 4's signed cache-binding CAS contract is an exact, versioned interface.
// A syntactically valid SHA-256 supplied by config is not evidence that the
// client and Development metadata service implement the same protocol.
export const SESSION4_CACHE_BINDING_CAS={
 route:'/functions/v1/soulgolf-course-cache-access',
 schemaVersion:'soulgolf.device-course-cache-binding-update.v1',
 contractSHA256:'820cc1707200c91476e262bfd99f8beef307b88c99e96a50fce55ebc547282e7',
 migrationSHA256:'f660e23f684cd1be19fe14461627aa1843b475febdc9547c431531798bdd385d',
 actions:Object.freeze(['binding-update-challenge','binding-update-commit']),
};
export const SESSION4_CACHE_BINDING_REGISTRATION={
 route:'/functions/v1/soulgolf-course-cache-access',
 schemaVersion:'soulgolf.device-course-cache-binding-register.v1',
 contractSHA256:'ab6dbcaaf35ac63c62aa5c0ae2868e9fcf230bf68cbba130427bf572d6b86947',
 migrationSHA256:'9d8e26d7d5ae950c924fd5b8e359bea135b24796a66f12f8f090bc277d7bb3e3',
 actions:Object.freeze(['binding-register-challenge','binding-register-commit']),
};
export const SESSION4_CACHE_BINDING_DEPLOYMENT={
 projectRef:'rhkaerduobytsmezllpe',sourceCommit:'0f06be71d0c0d4826abdf909fae4b1713376e751',
 receiptSchema:'soulgolf.device-course-cache-binding-hosted-postflight.v2',
 receiptPath:'session4-cache-binding-hosted-postflight.json',
 sourceManifestSHA256:'459026f75c76bb175fd51df52ce0803994ddde59ceb1321a230dbedbc226e8f0',
};
// Current hosted v18 evidence is identified by its authenticated Supabase
// bundle and downloaded entrypoint hashes. The platform does not expose a Git
// commit for this deployment; the receipt makes that limitation explicit.
export const SESSION4_CACHE_BINDING_DEPLOYMENT_V18={
 projectRef:'rhkaerduobytsmezllpe',version:18,
 receiptSchema:'soulgolf.device-course-cache-binding-hosted-postflight.v3',
 receiptPath:'session4-cache-binding-hosted-postflight-v3.json',
 bundleSHA256:'27d4f1443e9095e5184e9d84ddf7cd41909ee0e9c925a0bf62d65b285fa0629c',
 entrypointSHA256:'15aa90be200c47963495763e68f71e182178e660206fe8847a839122a1f21a77',
};
const SESSION4_DEPLOYMENT_RECEIPT_KEYS=['schemaVersion','environment','projectRef','route','registrationSchemaVersion','registrationContractSHA256','registrationMigrationSHA256','replacementSchemaVersion','replacementContractSHA256','replacementMigrationSHA256','registrationMigrationApplied','replacementMigrationApplied','registrationPostflightPass','replacementPostflightPass','edgeHandlerDeployed','edgeHandlerSourceCommit','edgeHandlerPreviousVersion','edgeHandlerVersion','edgeHandlerStatus','edgeHandlerSourceManifestSHA256','preDeploymentBackupArchiveSHA256','jwtVerified','atomicChallengeConsume','atomicCreateOnlyRegistration','atomicBindingCAS','serviceRoleOnly','coursePayloadStored','phase1EvidenceOrigin','phase2EvidenceOrigin','ownerReportSHA256','attestedAt'].sort();
export const SESSION4_OWNER_POSTFLIGHT_REPORT_SCHEMA='soulgolf.device-course-cache-binding-owner-reported-postflight.v1';
export function prepareSession4CacheBindingDeploymentReceipt({ownerReport,ownerReportBytes,caDER,caPrivateKey,now=Date.now()}={}){
 const exactKeys=['schemaVersion','projectRef','evidenceSource','transcribedAt','phase1','phase2'].sort();
 if(!ownerReport||JSON.stringify(Object.keys(ownerReport).sort())!==JSON.stringify(exactKeys)||ownerReport.schemaVersion!==SESSION4_OWNER_POSTFLIGHT_REPORT_SCHEMA||ownerReport.projectRef!==SESSION4_CACHE_BINDING_DEPLOYMENT.projectRef||ownerReport.evidenceSource!=='owner-reported-terminal-results'||!Number.isSafeInteger(ownerReport.transcribedAt)||ownerReport.transcribedAt>now||!Buffer.isBuffer(ownerReportBytes)||JSON.stringify(JSON.parse(ownerReportBytes.toString('utf8')))!==JSON.stringify(ownerReport))throw Error('SESSION4_OWNER_POSTFLIGHT_REPORT_INVALID');
 const p1=ownerReport.phase1,p2=ownerReport.phase2;
 if(!p1||JSON.stringify(Object.keys(p1).sort())!==JSON.stringify(['casMigrationPostflight','registrationMigrationPostflight','finalCASPostflight','featureFlagsChanged','functionDeployed'].sort())||p1.casMigrationPostflight!=='PASS'||p1.registrationMigrationPostflight!=='PASS'||p1.finalCASPostflight!=='PASS'||p1.featureFlagsChanged!==false||p1.functionDeployed!==false)throw Error('SESSION4_PHASE1_OWNER_REPORT_INVALID');
 if(!p2||JSON.stringify(Object.keys(p2).sort())!==JSON.stringify(['functionName','previousVersion','version','status','jwtVerified','sourceCommit','backupArchiveSHA256','featureFlagsChanged','otherFunctionsDeployed'].sort())||p2.functionName!=='soulgolf-course-cache-access'||p2.previousVersion!==12||p2.version!==13||p2.status!=='ACTIVE'||p2.jwtVerified!==true||p2.sourceCommit!==SESSION4_CACHE_BINDING_DEPLOYMENT.sourceCommit||p2.backupArchiveSHA256!=='3150480f572179b841f76aed65a87eacb925075b2f2a65ff936f8d68b757312f'||p2.featureFlagsChanged!==false||p2.otherFunctionsDeployed!==false)throw Error('SESSION4_PHASE2_OWNER_REPORT_INVALID');
 const payload={schemaVersion:SESSION4_CACHE_BINDING_DEPLOYMENT.receiptSchema,environment:'development',projectRef:SESSION4_CACHE_BINDING_DEPLOYMENT.projectRef,route:SESSION4_CACHE_BINDING_REGISTRATION.route,registrationSchemaVersion:SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion,registrationContractSHA256:SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256,registrationMigrationSHA256:SESSION4_CACHE_BINDING_REGISTRATION.migrationSHA256,replacementSchemaVersion:SESSION4_CACHE_BINDING_CAS.schemaVersion,replacementContractSHA256:SESSION4_CACHE_BINDING_CAS.contractSHA256,replacementMigrationSHA256:SESSION4_CACHE_BINDING_CAS.migrationSHA256,registrationMigrationApplied:true,replacementMigrationApplied:true,registrationPostflightPass:true,replacementPostflightPass:true,edgeHandlerDeployed:true,edgeHandlerSourceCommit:p2.sourceCommit,edgeHandlerPreviousVersion:p2.previousVersion,edgeHandlerVersion:p2.version,edgeHandlerStatus:p2.status,edgeHandlerSourceManifestSHA256:SESSION4_CACHE_BINDING_DEPLOYMENT.sourceManifestSHA256,preDeploymentBackupArchiveSHA256:p2.backupArchiveSHA256,jwtVerified:p2.jwtVerified,atomicChallengeConsume:true,atomicCreateOnlyRegistration:true,atomicBindingCAS:true,serviceRoleOnly:true,coursePayloadStored:false,phase1EvidenceOrigin:'owner-reported',phase2EvidenceOrigin:'owner-reported-owner-terminal-postflight',ownerReportSHA256:sha256(ownerReportBytes),attestedAt:now};
 const envelope=signedMetadata(payload,caPrivateKey);verifySession4CacheBindingDeploymentReceipt(envelope,{caDER,now});return envelope;
}
export function verifySession4CacheBindingDeploymentReceipt(envelope,{caDER,now=Date.now()}={}){
 const r=verifySignedMetadata(envelope,caDER,8192);
 if(JSON.stringify(Object.keys(r).sort())!==JSON.stringify(SESSION4_DEPLOYMENT_RECEIPT_KEYS)||r.schemaVersion!==SESSION4_CACHE_BINDING_DEPLOYMENT.receiptSchema||r.environment!=='development'||r.projectRef!==SESSION4_CACHE_BINDING_DEPLOYMENT.projectRef||r.route!==SESSION4_CACHE_BINDING_REGISTRATION.route||r.registrationSchemaVersion!==SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion||r.registrationContractSHA256!==SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256||r.registrationMigrationSHA256!==SESSION4_CACHE_BINDING_REGISTRATION.migrationSHA256||r.replacementSchemaVersion!==SESSION4_CACHE_BINDING_CAS.schemaVersion||r.replacementContractSHA256!==SESSION4_CACHE_BINDING_CAS.contractSHA256||r.replacementMigrationSHA256!==SESSION4_CACHE_BINDING_CAS.migrationSHA256||r.registrationMigrationApplied!==true||r.replacementMigrationApplied!==true||r.registrationPostflightPass!==true||r.replacementPostflightPass!==true||r.edgeHandlerDeployed!==true||r.edgeHandlerSourceCommit!==SESSION4_CACHE_BINDING_DEPLOYMENT.sourceCommit||!Number.isSafeInteger(r.edgeHandlerPreviousVersion)||r.edgeHandlerPreviousVersion<1||!Number.isSafeInteger(r.edgeHandlerVersion)||r.edgeHandlerVersion<=r.edgeHandlerPreviousVersion||r.edgeHandlerStatus!=='ACTIVE'||r.edgeHandlerSourceManifestSHA256!==SESSION4_CACHE_BINDING_DEPLOYMENT.sourceManifestSHA256||!/^[a-f0-9]{64}$/.test(r.preDeploymentBackupArchiveSHA256??'')||r.phase1EvidenceOrigin!=='owner-reported'||r.phase2EvidenceOrigin!=='owner-reported-owner-terminal-postflight'||!/^[a-f0-9]{64}$/.test(r.ownerReportSHA256??'')||r.jwtVerified!==true||r.atomicChallengeConsume!==true||r.atomicCreateOnlyRegistration!==true||r.atomicBindingCAS!==true||r.serviceRoleOnly!==true||r.coursePayloadStored!==false||!Number.isSafeInteger(r.attestedAt)||r.attestedAt>now)throw Error('SESSION4_CACHE_BINDING_SIGNED_POSTFLIGHT_INVALID');
 return r;
}
const SESSION4_V18_RECEIPT_KEYS=['schemaVersion','environment','projectRef','route','registrationSchemaVersion','registrationContractSHA256','registrationMigrationSHA256','replacementSchemaVersion','replacementContractSHA256','replacementMigrationSHA256','registrationMigrationApplied','replacementMigrationApplied','registrationPostflightPass','registrationPostflightPassedChecks','registrationPostflightTotalChecks','replacementPostflightPass','replacementPostflightPassedChecks','replacementPostflightTotalChecks','edgeHandlerDeployed','edgeHandlerPreviousVersion','edgeHandlerPreviousVersionVerified','edgeHandlerVersion','edgeHandlerStatus','edgeHandlerBundleSHA256','edgeHandlerEntrypointSHA256','sourceCommit','sourceCommitVerified','sourceEvidenceOrigin','preDeploymentBackupArchiveSHA256','rollbackEvidenceAvailable','jwtVerified','atomicChallengeConsume','atomicCreateOnlyRegistration','atomicBindingCAS','serviceRoleOnly','coursePayloadStored','phase1EvidenceOrigin','phase2EvidenceOrigin','attestedAt'].sort();
const SHA256=/^[a-f0-9]{64}$/;
export function prepareSession4CacheBindingV18DeploymentReceipt({postflightReport,caDER,caPrivateKey,now=Date.now()}={}){
 const keys=['projectRef','registrationPassedChecks','registrationTotalChecks','replacementPassedChecks','replacementTotalChecks','previousVersion','previousVersionVerified','status','backupArchiveSHA256','rollbackEvidenceAvailable','jwtVerified','attestedAt'];
 if(!postflightReport||JSON.stringify(Object.keys(postflightReport).sort())!==JSON.stringify(keys.sort())||postflightReport.projectRef!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.projectRef||postflightReport.registrationPassedChecks!==35||postflightReport.registrationTotalChecks!==35||postflightReport.replacementPassedChecks!==19||postflightReport.replacementTotalChecks!==19||typeof postflightReport.previousVersionVerified!=='boolean'||(postflightReport.previousVersionVerified?(!Number.isSafeInteger(postflightReport.previousVersion)||postflightReport.previousVersion<1||postflightReport.previousVersion>=SESSION4_CACHE_BINDING_DEPLOYMENT_V18.version):postflightReport.previousVersion!==null)||postflightReport.status!=='ACTIVE'||postflightReport.jwtVerified!==true||typeof postflightReport.rollbackEvidenceAvailable!=='boolean'||(postflightReport.rollbackEvidenceAvailable?!SHA256.test(postflightReport.backupArchiveSHA256??''):postflightReport.backupArchiveSHA256!==null)||!Number.isSafeInteger(postflightReport.attestedAt)||postflightReport.attestedAt>now)throw Error('SESSION4_V18_POSTFLIGHT_REPORT_INVALID');
 const payload={schemaVersion:SESSION4_CACHE_BINDING_DEPLOYMENT_V18.receiptSchema,environment:'development',projectRef:SESSION4_CACHE_BINDING_DEPLOYMENT_V18.projectRef,route:SESSION4_CACHE_BINDING_REGISTRATION.route,registrationSchemaVersion:SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion,registrationContractSHA256:SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256,registrationMigrationSHA256:SESSION4_CACHE_BINDING_REGISTRATION.migrationSHA256,replacementSchemaVersion:SESSION4_CACHE_BINDING_CAS.schemaVersion,replacementContractSHA256:SESSION4_CACHE_BINDING_CAS.contractSHA256,replacementMigrationSHA256:SESSION4_CACHE_BINDING_CAS.migrationSHA256,registrationMigrationApplied:true,replacementMigrationApplied:true,registrationPostflightPass:true,registrationPostflightPassedChecks:postflightReport.registrationPassedChecks,registrationPostflightTotalChecks:postflightReport.registrationTotalChecks,replacementPostflightPass:true,replacementPostflightPassedChecks:postflightReport.replacementPassedChecks,replacementPostflightTotalChecks:postflightReport.replacementTotalChecks,edgeHandlerDeployed:true,edgeHandlerPreviousVersion:postflightReport.previousVersion,edgeHandlerPreviousVersionVerified:postflightReport.previousVersionVerified,edgeHandlerVersion:SESSION4_CACHE_BINDING_DEPLOYMENT_V18.version,edgeHandlerStatus:postflightReport.status,edgeHandlerBundleSHA256:SESSION4_CACHE_BINDING_DEPLOYMENT_V18.bundleSHA256,edgeHandlerEntrypointSHA256:SESSION4_CACHE_BINDING_DEPLOYMENT_V18.entrypointSHA256,sourceCommit:null,sourceCommitVerified:false,sourceEvidenceOrigin:'authenticated-supabase-function-list-and-download',preDeploymentBackupArchiveSHA256:postflightReport.backupArchiveSHA256,rollbackEvidenceAvailable:postflightReport.rollbackEvidenceAvailable,jwtVerified:true,atomicChallengeConsume:true,atomicCreateOnlyRegistration:true,atomicBindingCAS:true,serviceRoleOnly:true,coursePayloadStored:false,phase1EvidenceOrigin:'previously-applied-migrations-current-read-only-postflight',phase2EvidenceOrigin:'owner-reported-authenticated-supabase-cli-read-only-postflight',attestedAt:postflightReport.attestedAt};
 const envelope=signedMetadata(payload,caPrivateKey);verifySession4CacheBindingV18DeploymentReceipt(envelope,{caDER,now});return envelope;
}
export function verifySession4CacheBindingV18DeploymentReceipt(envelope,{caDER,now=Date.now()}={}){
 const r=verifySignedMetadata(envelope,caDER,8192);
 if(JSON.stringify(Object.keys(r).sort())!==JSON.stringify(SESSION4_V18_RECEIPT_KEYS)||r.schemaVersion!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.receiptSchema||r.environment!=='development'||r.projectRef!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.projectRef||r.route!==SESSION4_CACHE_BINDING_REGISTRATION.route||r.registrationSchemaVersion!==SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion||r.registrationContractSHA256!==SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256||r.registrationMigrationSHA256!==SESSION4_CACHE_BINDING_REGISTRATION.migrationSHA256||r.replacementSchemaVersion!==SESSION4_CACHE_BINDING_CAS.schemaVersion||r.replacementContractSHA256!==SESSION4_CACHE_BINDING_CAS.contractSHA256||r.replacementMigrationSHA256!==SESSION4_CACHE_BINDING_CAS.migrationSHA256||r.registrationMigrationApplied!==true||r.replacementMigrationApplied!==true||r.registrationPostflightPass!==true||r.registrationPostflightPassedChecks!==35||r.registrationPostflightTotalChecks!==35||r.replacementPostflightPass!==true||r.replacementPostflightPassedChecks!==19||r.replacementPostflightTotalChecks!==19||r.edgeHandlerDeployed!==true||typeof r.edgeHandlerPreviousVersionVerified!=='boolean'||(r.edgeHandlerPreviousVersionVerified?(!Number.isSafeInteger(r.edgeHandlerPreviousVersion)||r.edgeHandlerPreviousVersion<1||r.edgeHandlerPreviousVersion>=SESSION4_CACHE_BINDING_DEPLOYMENT_V18.version):r.edgeHandlerPreviousVersion!==null)||r.edgeHandlerVersion!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.version||r.edgeHandlerStatus!=='ACTIVE'||r.edgeHandlerBundleSHA256!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.bundleSHA256||r.edgeHandlerEntrypointSHA256!==SESSION4_CACHE_BINDING_DEPLOYMENT_V18.entrypointSHA256||r.sourceCommit!==null||r.sourceCommitVerified!==false||r.sourceEvidenceOrigin!=='authenticated-supabase-function-list-and-download'||typeof r.rollbackEvidenceAvailable!=='boolean'||(r.rollbackEvidenceAvailable?!SHA256.test(r.preDeploymentBackupArchiveSHA256??''):r.preDeploymentBackupArchiveSHA256!==null)||r.phase1EvidenceOrigin!=='previously-applied-migrations-current-read-only-postflight'||r.phase2EvidenceOrigin!=='owner-reported-authenticated-supabase-cli-read-only-postflight'||r.jwtVerified!==true||r.atomicChallengeConsume!==true||r.atomicCreateOnlyRegistration!==true||r.atomicBindingCAS!==true||r.serviceRoleOnly!==true||r.coursePayloadStored!==false||!Number.isSafeInteger(r.attestedAt)||r.attestedAt>now)throw Error('SESSION4_CACHE_BINDING_V18_SIGNED_POSTFLIGHT_INVALID');
 return r;
}
const pinNames=['complete-course-policy.mjs','complete-course-discovery-bindings.mjs','complete-course-delivery.mjs','complete-course-wire-v1.d.ts','stony-detail-server-adapter.mjs','request-time-course-permission.mjs','request-time-complete-course-scope.mjs','serve-complete-course.mjs','development-member-golf-router.mjs','reviewed-course-registry.mjs','course-selection-policy.mjs','development-enrollment-v2.mjs','issue-synthetic-device.mjs','owner-member-binding.mjs','device-revocation-v2.mjs','serve-synthetic-phone.mjs','course-device-cache-authority.mjs','prepare-device-course-cache-permission.mjs','issue-fresh-course-cache-permission.mjs','course-device-cache-acquisition.mjs','complete-course-normalize.mjs','complete-course-association-v2.mjs','gps-response-representation.mjs','serve-device-course-cache-access.mjs','candidate-service-cache-access.mjs','course-device-cache-access.mjs','scorecard-watch-direct-v3-runtime.mjs','soulgolf-watch-direct-v3-core.mjs','watch-v2-cache-access-v3-compat.mjs','stable-development-watch-v3-adapters.mjs','derived-watch-permission.mjs','prepare-derived-watch-permission.mjs','derived-watch-issuer.mjs','prepare-derived-watch-issuer-runtime.mjs','active-enrollment-request-resolver.mjs'];
const sourcePinPaths=Object.freeze({'active-enrollment-request-resolver.mjs':join(base,'..','soulgolf-delivery','active-enrollment-request-resolver.mjs')});
export function completeCourseSourcePinPath(name){if(!pinNames.includes(name))throw Error('UNKNOWN_COMPLETE_COURSE_SOURCE_PIN');return sourcePinPaths[name]??join(base,name);}
export async function completeCourseSourcePins(){const pins={};for(const name of pinNames){const path=completeCourseSourcePinPath(name),s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o022))throw Error('TRUSTED_SOURCE_REQUIRED');pins[name]=sha256(await readFile(path));}return pins;}
async function save(path,value){const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(value,null,2)+'\n');await f.sync();}finally{await f.close();}}
async function enrolled(enrollmentDirectory,expectedOrigin){const original=JSON.parse(await privateRead(join(enrollmentDirectory,'device-provisioning-v2.candidate.json'))),ca=new X509Certificate(await privateRead(join(enrollmentDirectory,'ca.crt'))),profile=verifySignedMetadata(original.signedProfile,ca.raw,16384),stableProfilePayload=Buffer.from(original.signedProfile.payloadBase64,'base64');if(JSON.stringify(profile)!==JSON.stringify(original.profile)||sha256(ca.raw)!==sha256(Buffer.from(profile.caDERBase64,'base64')))throw Error('EXISTING_PROTECTED_ENROLLMENT_REQUIRED');if(expectedOrigin!==null&&profile.origin!==expectedOrigin)throw Error('EXISTING_PROTECTED_ENROLLMENT_REQUIRED');if(expectedOrigin===null){const prior=new URL(profile.origin);if(prior.protocol!=='https:'||!privateIPv4(prior.hostname)||prior.port!=='8449'||prior.username||prior.password||prior.search||prior.hash||prior.pathname!=='/')throw Error('SIGNED_OWNER_ENROLLMENT_ORIGIN_REQUIRED');}return {ca,profile,stableProfilePayload};}
export function completeCourseRuntimeDescriptor({profile,nativeReview,enrollmentDirectory,reviewDirectory,transportMode,serviceOrigin,stableServerCertificateFile=null,listenHost=null,sourcePins,signingKey,descriptorIssuedAt=Date.now(),descriptorExpiresAt=profile?.enrollmentExpiresAt}={}){
 const nativeInstalledCommit=nativeReview?.nativeIntegrationCommit;
 if(!commitLike(nativeInstalledCommit)||(profile?.nativeIntegrationCommit&&profile.nativeIntegrationCommit!==nativeInstalledCommit)||
    !/^[a-f0-9]{64}$/.test(nativeReview?.associationSourceSHA256??'')||typeof nativeReview?.membershipRule!=='string'||
    profile?.origin!==(transportMode==='stable-development-gateway'?STABLE_GOLF_ORIGIN:`https://${listenHost}:8449`)||
    typeof enrollmentDirectory!=='string'||!enrollmentDirectory.startsWith('/')||typeof reviewDirectory!=='string'||!reviewDirectory.startsWith('/')||
    serviceOrigin!==(transportMode==='stable-development-gateway'?STABLE_GOLF_ORIGIN:`https://${listenHost}:8449`)||
    (transportMode==='stable-development-gateway'&&(!stableServerCertificateFile||!stableServerCertificateFile.startsWith('/')))||
    !sourcePins||typeof sourcePins!=='object'||Array.isArray(sourcePins)||!Buffer.isBuffer(signingKey)||
    !Number.isSafeInteger(descriptorIssuedAt)||!Number.isSafeInteger(descriptorExpiresAt)||descriptorIssuedAt>descriptorExpiresAt||descriptorExpiresAt>profile.enrollmentExpiresAt)throw Error('COMPLETE_COURSE_RUNTIME_DESCRIPTOR_INPUT_INVALID');
 const payload={
  schemaVersion:'soulgolf.complete-course-server.v2',environment:'development',activationState:'development-enabled',
  nativeInstalledCommit,enrollmentDirectory,reviewDirectory,revocationAuthorityDirectory:DEVELOPMENT_V2_AUTHORITY_DIRECTORY,
  transportMode,profileOrigin:profile.origin,serviceOrigin,enrollmentId:profile.enrollmentId,memberScope:profile.memberScope,
  installationScope:profile.installationScope,clientCertificateSHA256:profile.clientCertificateSHA256,
  enrollmentExpiresAt:profile.enrollmentExpiresAt,descriptorIssuedAt,descriptorExpiresAt,
  releaseReviewedFiles:Object.keys(sourcePins).sort(),nativeReviewSHA256:sha256(Buffer.from(JSON.stringify(nativeReview))),
  associationSourceSHA256:nativeReview.associationSourceSHA256,membershipRule:nativeReview.membershipRule,
  watchTransfer:false,serverPersistence:false,devicePersistence:false,
  ...(transportMode==='stable-development-gateway'?{stableServerCertificateFile}:{listenHost,listenPort:8449}),
  nativeAcquisitionRoute:MOBILE_COURSE_ONCE_ROUTE,
  developmentMemberGolfRuntime:{schemaVersion:'soulgolf.development-member-golf-service.v3',environment:'development',serviceAvailable:true},
  metadataRegistrationRoute:SESSION4_CACHE_BINDING_REGISTRATION.route,
  metadataRegistrationSchemaVersion:SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion,
  metadataRegistrationContractSHA256:SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256,
  metadataRegistrationActions:[...SESSION4_CACHE_BINDING_REGISTRATION.actions],
  metadataReplacementRoute:SESSION4_CACHE_BINDING_CAS.route,
  metadataReplacementSchemaVersion:SESSION4_CACHE_BINDING_CAS.schemaVersion,
  metadataReplacementContractSHA256:SESSION4_CACHE_BINDING_CAS.contractSHA256,
  metadataReplacementActions:[...SESSION4_CACHE_BINDING_CAS.actions],
  metadataRegistrationDeploymentReceiptPath:join(enrollmentDirectory,SESSION4_CACHE_BINDING_DEPLOYMENT_V18.receiptPath),
  cachePermissionIssuance:{schemaVersion:FRESH_COURSE_CACHE_PERMISSION_ISSUER,enabled:true,
   watchTransfer:false,serverPersistence:false,deviceBackup:false},
  coursePermissionIssuance:{...REQUEST_TIME_COURSE_PERMISSION_CONFIG},
  sourcePins,
 };
 return {...payload,signedDescriptor:signedMetadata(payload,signingKey)};
}
/** Verify the generated runtime descriptor against the protected enrollment CA.
 * The descriptor is generated from the current signed profile/native review at
 * bootstrap time; editing a JSON file cannot silently change its release pins. */
export function verifyCompleteCourseRuntimeDescriptor(descriptor,{caDER,now=Date.now()}={}){
 if(!descriptor||!Buffer.isBuffer(caDER)||!descriptor.signedDescriptor)throw Error('COMPLETE_COURSE_RUNTIME_DESCRIPTOR_SIGNATURE_REQUIRED');
 const {signedDescriptor,...payload}=descriptor,verified=verifySignedMetadata(signedDescriptor,caDER,32768);
 if(JSON.stringify(verified)!==JSON.stringify(payload)||payload.schemaVersion!=='soulgolf.complete-course-server.v2'||
    payload.environment!=='development'||payload.activationState!=='development-enabled'||
    !commitLike(payload.nativeInstalledCommit)||!/^[a-f0-9]{64}$/.test(payload.nativeReviewSHA256??'')||
    !/^[a-f0-9]{64}$/.test(payload.associationSourceSHA256??'')||typeof payload.membershipRule!=='string'||
    payload.watchTransfer!==false||payload.serverPersistence!==false||payload.devicePersistence!==false||!Array.isArray(payload.releaseReviewedFiles)||
    payload.releaseReviewedFiles.length<1||payload.releaseReviewedFiles.some(x=>typeof x!=='string')||
    !Number.isSafeInteger(payload.descriptorIssuedAt)||!Number.isSafeInteger(payload.descriptorExpiresAt)||
    now<payload.descriptorIssuedAt||now>=payload.descriptorExpiresAt||
    payload.descriptorExpiresAt>payload.enrollmentExpiresAt)throw Error('COMPLETE_COURSE_RUNTIME_DESCRIPTOR_SIGNATURE_INVALID');
 if(!hasRequestTimeCoursePermissionConfig(payload.coursePermissionIssuance))throw Error('REQUEST_TIME_COURSE_PERMISSION_DESCRIPTOR_INVALID');
 return payload;
}
const commitLike=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
export async function prepareOwnerCompleteCourse({approvalPath,enrollmentDirectory,host,nativeReviewPath,transportMode='owner-local-mtls',stableServerCertificateFile=null}){
 const stable=transportMode==='stable-development-gateway';if((stable?host!=='golf-dev.soulanova.com':!privateIPv4(host))||!enrollmentDirectory?.startsWith('/'))throw Error('EXISTING_REVIEWED_ORIGIN_REQUIRED');
 const expectedOrigin=stable?null:'https://'+host+':8449';const serviceOrigin=stable?STABLE_GOLF_ORIGIN:expectedOrigin;const approval=JSON.parse(await privateRead(approvalPath)),nativeReview=JSON.parse(await privateRead(nativeReviewPath));if(approval.ownerApproved!==true||!/^[A-Za-z0-9_-]{1,150}$/.test(approval.sessionId??''))throw Error('FRESH_OWNER_SPENDING_APPROVAL_REQUIRED');
 const {ca,profile,stableProfilePayload}=await enrolled(enrollmentDirectory,expectedOrigin);if(!await deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,{enrollmentId:profile.enrollmentId,clientCertificateSHA256:profile.clientCertificateSHA256,memberScope:profile.memberScope,installationScope:profile.installationScope}))throw Error('INDEPENDENT_DEVICE_REVOKED_OR_UNKNOWN');
 if(stable){if(typeof stableServerCertificateFile!=='string'||!stableServerCertificateFile.startsWith('/'))throw Error('STABLE_TLS_CERTIFICATE_REQUIRED');const leaf=new X509Certificate(await readFile(stableServerCertificateFile));if(!leaf.checkHost('golf-dev.soulanova.com')||Date.parse(leaf.validTo)<=Date.now()||Date.parse(leaf.validFrom)>Date.now())throw Error('STABLE_TLS_HOST_CERTIFICATE_INVALID');}
 const dir=join(COMPLETE_SELECTION_DIRECTORY,approval.sessionId);await mkdir(COMPLETE_SELECTION_DIRECTORY,{recursive:true,mode:0o700});const parent=await lstat(COMPLETE_SELECTION_DIRECTORY);if(!parent.isDirectory()||parent.isSymbolicLink()||(parent.mode&0o077)||parent.uid!==process.getuid())throw Error('PRIVATE_REQUEST_DIRECTORY_REQUIRED');await mkdir(dir,{mode:0o700}); // Never reuse/overwrite a previous request directory.
 let key,packet,runtimeDescriptor;try{key=await privateRead(join(enrollmentDirectory,'ca.key'));packet=prepareCompleteCourseReview({profile,stableProfilePayload,caPrivateKey:key,approval,nativeReview});
  runtimeDescriptor=completeCourseRuntimeDescriptor({profile,nativeReview,enrollmentDirectory,reviewDirectory:dir,transportMode,
   serviceOrigin,...(stable?{stableServerCertificateFile}:{listenHost:host}),sourcePins:await completeCourseSourcePins(),signingKey:key,
   descriptorIssuedAt:Date.now(),descriptorExpiresAt:Math.min(profile.enrollmentExpiresAt,packet.policy.expiresAt)});
 }finally{key?.fill(0);}
 verifyCompleteCourseReview(packet,{profile,stableProfilePayload,caDER:ca.raw});await save(join(dir,'complete-course-review.json'),packet);
 // Generate the continuously mounted service contract used by the stable
 // Development gateway. Authorization stays per request; a first cache is
 // bootstrapped from this signed course policy and the authenticated current
 // enrollment, not from a Build-88-era cache permission file or route toggle.
 await save(join(dir,'server.development.json'),runtimeDescriptor);
 return {reviewPackagePath:join(dir,'complete-course-review.json'),runtimeConfigPath:join(dir,'server.development.json'),signedOneShotCapabilityCreated:true,manualReviewImportRequired:false,listenerStarted:false,networkRequests:0};
}
export async function completeCoursePreflight(config,{now=Date.now(),resolveActiveEnrollment=null}={}){
 const failures=[];if(config?.schemaVersion!=='soulgolf.complete-course-server.v2'||config.environment!==undefined&&config.environment!=='development')failures.push('DEVELOPMENT_RUNTIME_DESCRIPTOR_INVALID');
 let combinedRoutes=false;try{combinedRoutes=validateDevelopmentMemberGolfRuntime(config.developmentMemberGolfRuntime);}catch{failures.push('DEVELOPMENT_MEMBER_GOLF_RUNTIME_INVALID');}
 if(!combinedRoutes)failures.push('DEVELOPMENT_MEMBER_GOLF_RUNTIME_REQUIRED');
 // Acquisition, cache access and Watch authorization are independent request
 // handlers. A route-specific configuration failure must not invalidate the
 // signed one-shot acquisition review or disable sibling endpoints.
 if(config.nativeAcquisitionRoute!==MOBILE_COURSE_ONCE_ROUTE)failures.push('NATIVE_ACQUISITION_ROUTE_CONTRACT_UNCONFIRMED');
 if(!hasRequestTimeCoursePermissionConfig(config.coursePermissionIssuance))failures.push('REQUEST_TIME_COURSE_PERMISSION_ISSUER_REQUIRED');
 if(config.metadataRegistrationRoute!==SESSION4_CACHE_BINDING_REGISTRATION.route||config.metadataRegistrationSchemaVersion!==SESSION4_CACHE_BINDING_REGISTRATION.schemaVersion||config.metadataRegistrationContractSHA256!==SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256||JSON.stringify(config.metadataRegistrationActions)!==JSON.stringify(SESSION4_CACHE_BINDING_REGISTRATION.actions)||config.metadataReplacementRoute!==SESSION4_CACHE_BINDING_CAS.route||config.metadataReplacementSchemaVersion!==SESSION4_CACHE_BINDING_CAS.schemaVersion||config.metadataReplacementContractSHA256!==SESSION4_CACHE_BINDING_CAS.contractSHA256||JSON.stringify(config.metadataReplacementActions)!==JSON.stringify(SESSION4_CACHE_BINDING_CAS.actions))failures.push('SESSION4_EXACT_REGISTRATION_AND_REPLACEMENT_CONTRACT_REQUIRED');
 // Binding registration is a phone-side post-commit action against Session 4's
 // authenticated v17 edge function. It occurs only after source verification,
 // encrypted-cache commit and full candidate readback. Requiring Session 5 to
 // carry a second local deployment receipt here was stale (the receipt pinned
 // v13) and incorrectly made the paid acquisition depend on a post-acquisition
 // registration step. Keep the exact route/schema/hash/action contract above;
 // the deployed handler independently enforces JWT, device proof, entitlement,
 // source hashes and atomic create-only registration without receiving course
 // rows. No registration call or cache data is handled by this gateway.
 // A first acquisition must be able to create the first cache. A static cache
 // permission file is retained for legacy device-bound grants; new customer
 // runtime instead issues the phone-only permission after a successful,
 // already-authorized provider response, from the reviewed policy and current
 // enrollment. No prior cache record is consulted or required.
 const dynamicCachePermission=dynamicCachePermissionConfigured(config);
 if(!config.deviceCachePermissionPaths&&!dynamicCachePermission)failures.push('FRESH_COURSE_CACHE_PERMISSION_ISSUER_REQUIRED');
 if(dynamicCachePermission&&(!config.cacheAccessConfig||!Array.isArray(config.cacheAccessConfig.courses)||
    !config.cacheAccessConfig.courses.some(c=>COMPLETE_PUBLIC_IDS.includes(c.publicId)&&c.dynamicInitialPermission===true)))
  failures.push('FRESH_COURSE_CACHE_ACCESS_REGISTRY_REQUIRED');
 const stableTransport=config?.transportMode==='stable-development-gateway';
 if(stableTransport){if(config.stableOrigin!==STABLE_GOLF_ORIGIN||config.serviceOrigin!==STABLE_GOLF_ORIGIN||config.listenPort!==443||typeof config.stableServerCertificateFile!=='string'||!config.stableServerCertificateFile.startsWith('/'))failures.push('DEVELOPMENT_LITERAL_STABLE_ORIGIN_REQUIRED');}
 else if(config.transportMode!==undefined&&config.transportMode!=='owner-local-mtls'||!privateIPv4(config?.listenHost)||config.listenPort!==8449)failures.push('EXISTING_REVIEWED_LAN_8449');
 let review,profile,reviews=[];
 try{
  const directories=config.reviewDirectories??[config.reviewDirectory];
  if(config.revocationAuthorityDirectory!==DEVELOPMENT_V2_AUTHORITY_DIRECTORY||!Array.isArray(directories)||directories.length<1||directories.length>2||new Set(directories).size!==directories.length||directories.some(d=>typeof d!=='string'||!d.startsWith(COMPLETE_SELECTION_DIRECTORY+'/'))||!config.enrollmentDirectory?.startsWith('/'))throw Error('FIXED_PRIVATE_PATHS');
  let cacheAccessRuntime=null;const expectedOrigin=stableTransport?STABLE_GOLF_ORIGIN:'https://'+config.listenHost+':8449';const e=await enrolled(config.enrollmentDirectory,expectedOrigin);profile=e.profile;
  const signedDescriptor=verifyCompleteCourseRuntimeDescriptor(config,{caDER:e.ca.raw,now});
 if(signedDescriptor.nativeInstalledCommit!==config.nativeInstalledCommit||signedDescriptor.nativeReviewSHA256!==sha256(Buffer.from(JSON.stringify(reviews[0]?.policy?.review??{})))||
     signedDescriptor.associationSourceSHA256!==reviews[0]?.policy?.review?.associationSourceSHA256||signedDescriptor.membershipRule!==reviews[0]?.policy?.review?.membershipRule||
     signedDescriptor.enrollmentExpiresAt!==profile.enrollmentExpiresAt||
     signedDescriptor.enrollmentId!==profile.enrollmentId||signedDescriptor.memberScope!==profile.memberScope||
     signedDescriptor.installationScope!==profile.installationScope||signedDescriptor.clientCertificateSHA256!==profile.clientCertificateSHA256||
     signedDescriptor.profileOrigin!==profile.origin||signedDescriptor.serviceOrigin!==config.serviceOrigin||
     JSON.stringify(signedDescriptor.releaseReviewedFiles)!==JSON.stringify(Object.keys(config.sourcePins??{}).sort())||
     JSON.stringify(signedDescriptor.sourcePins)!==JSON.stringify(config.sourcePins))throw Error('COMPLETE_COURSE_RUNTIME_DESCRIPTOR_CONTEXT_MISMATCH');
  let stableServerLeaf=null;if(stableTransport){stableServerLeaf=new X509Certificate(await readFile(config.stableServerCertificateFile));if(!stableServerLeaf.checkHost('golf-dev.soulanova.com')||Date.parse(stableServerLeaf.validTo)<=now||Date.parse(stableServerLeaf.validFrom)>now||sha256(stableServerLeaf.raw)!==profile.serverCertificateSHA256)throw Error('STABLE_GATEWAY_PROFILE_TLS_LEAF_MISMATCH');}
  verifySession4CacheBindingV18DeploymentReceipt(JSON.parse(await privateRead(config.metadataRegistrationDeploymentReceiptPath)),{caDER:e.ca.raw,now});
  const ids=new Set();for(const dir of directories){const r=verifyCompleteCourseReview(JSON.parse(await privateRead(join(dir,'complete-course-review.json'))),{profile,stableProfilePayload:e.stableProfilePayload,caDER:e.ca.raw,now});
   if(dir!==join(COMPLETE_SELECTION_DIRECTORY,r.policy.sessionId)||config.nativeInstalledCommit!==r.policy.review.nativeIntegrationCommit||ids.has(r.policy.publicId))throw Error('DISTINCT_INSTALLED_COURSE_SCOPES');ids.add(r.policy.publicId);reviews.push({...r,reviewDirectory:dir});
  }
  review=reviews[0];if(JSON.stringify(config.sourcePins)!==JSON.stringify(await completeCourseSourcePins()))throw Error('SOURCE_PINS');
  if(reviews.length>1&&(!Number.isSafeInteger(config.maximumTotalCredits)||config.maximumTotalCredits>6||config.maximumTotalCredits<reviews.reduce((n,r)=>n+r.policy.pricing.accountPriceCredits,0)))throw Error('COMBINED_CREDIT_BOUND');
  if(config.cacheAccessConfig){cacheAccessRuntime=await prepareDeviceCacheAccessRuntime(config.cacheAccessConfig,{now,...(typeof resolveActiveEnrollment==='function'?{resolveActiveEnrollment}:{})});if(JSON.stringify(cacheAccessRuntime.profile)!==JSON.stringify(profile))throw Error('CACHE_ACCESS_SAME_ENROLLMENT_REQUIRED');}
  if(config.deviceCachePermissionPaths!==undefined){
   if(!config.deviceCachePermissionPaths||Array.isArray(config.deviceCachePermissionPaths)||typeof config.deviceCachePermissionPaths!=='object'||Object.keys(config.deviceCachePermissionPaths).some(id=>!ids.has(id)))throw Error('FRESH_COURSE_CACHE_PERMISSION_REQUIRED');
   for(const r of reviews){const path=config.deviceCachePermissionPaths[r.policy.publicId];if(path===undefined)continue;if(path!==join(r.reviewDirectory,'device-cache-permission.json'))throw Error('CACHE_FIXED_PERMISSION_PATH');const signed=JSON.parse(await privateRead(path)),cp=verifyDeviceCachePermission(signed,e.ca.raw);if(cacheAccessRuntime){const served=cacheAccessRuntime.slots.get(r.policy.publicId)?.signedPermission;if(!served||sha256(Buffer.from(served.payloadBase64,'base64'))!==sha256(Buffer.from(signed.payloadBase64,'base64')))throw Error('CACHE_ACCESS_ACQUISITION_PERMISSION_MISMATCH');}if(cp.publicId!==r.policy.publicId||cp.memberScope!==r.policy.binding.memberScope||cp.installationScope!==r.policy.binding.installationScope||cp.acquisitionPolicySHA256!==r.coursePolicySHA256||cp.associationSourceSHA256!==r.policy.review.associationSourceSHA256||cp.nativeIntegrationCommit!==config.nativeInstalledCommit||cp.watchTransfer!==false||now<cp.requestNotBefore||now>=cp.requestNotAfter)throw Error('CACHE_EXACT_FRESH_ACQUISITION_PERMISSION');}
  }
  const client=new X509Certificate(await privateRead(join(config.enrollmentDirectory,'client.crt')));
  const enrollmentServer=stableTransport?null:new X509Certificate(await privateRead(join(config.enrollmentDirectory,'server.crt')));
  const staticClientCurrent=typeof resolveActiveEnrollment==='function'||
   (client.verify(e.ca.publicKey)&&sha256(client.raw)===profile.clientCertificateSHA256&&Date.parse(client.validTo)>now&&Date.parse(client.validFrom)<=now);
  if(!staticClientCurrent||[e.ca].some(c=>Date.parse(c.validTo)<=now||Date.parse(c.validFrom)>now)||
   (!stableTransport&&(!enrollmentServer?.verify(e.ca.publicKey)||!enrollmentServer.checkIP(config.listenHost)||sha256(enrollmentServer.raw)!==profile.serverCertificateSHA256||Date.parse(enrollmentServer.validTo)<=now||Date.parse(enrollmentServer.validFrom)>now))||
   (typeof resolveActiveEnrollment!=='function'&&!(await Promise.all(reviews.map(r=>deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,courseHostGrant(r.policy),now)))).every(Boolean)))throw Error('TLS_OR_REVOKED_DEVICE');
 }catch{failures.push('VERIFIED_COMPLETE_POLICY_ENROLLMENT_SOURCE_OR_DEVICE');}
 return {ready:failures.length===0,failures,networkRequests:0,credentialsRead:false,maximumRequests:reviews.length||1,maximumExpectedCredits:reviews.length?reviews.reduce((n,r)=>n+r.policy.pricing.accountPriceCredits,0):3,providerEnforcedBillingCap:false,...(failures.length===0?{review,reviews,profile}:{})};
}
export async function prepareOwnerCompleteCourseHandlers(config,{tlsLeafCertificateDER,tlsLeafPrivateKey,
 preflight=completeCoursePreflight,prepareCacheRuntime=prepareDeviceCacheAccessRuntime,
 createCacheHandler=createDeviceCacheAccessRuntimeHandler,preflightWatch=preflightScorecardWatchDirectV3Route,
 prepareWatch=prepareScorecardWatchDirectV3Route,resolveActiveEnrollment=null,requireActiveEnrollmentResolver=false,
 readProtectedFile=privateRead,requestTimeLedgerDirectory=null,registerCachePermission=null,
 loadPublicKey=loadDevelopmentPublicKey,
 loadRequestTimeCandidate=async paths=>deriveRequestTimeNativeReview({reviewPayloadBytes:await privateRead(paths.reviewPayloadPath),
  reviewSignature:JSON.parse(await privateRead(paths.reviewSignaturePath)),featureManifestBytes:await privateRead(paths.featureManifestPath),
  expectedCandidate:paths.expectedCandidate})}={}){
 const stableTransport=config.transportMode==='stable-development-gateway';
 const check=await preflight(config,{resolveActiveEnrollment});
 if(requireActiveEnrollmentResolver===true&&typeof resolveActiveEnrollment!=='function')return {check,courseOnceHandler:null,courseStatusHandler:null,
  cacheAccessHandler:null,watchDirectV3Handler:undefined,routeReadiness:{courseAcquisition:false,cacheAccess:false,directWatchV3:false},
  resolverReadiness:{available:false,code:'ACTIVE_ENROLLMENT_RESOLVER_UNAVAILABLE'}};
 const requestTimeConfig=config.requestTimeCourseAcquisition;
 const requestTimeEnabled=requestTimeConfig?.schemaVersion==='soulgolf.request-time-course-acquisition.v1'&&
   requestTimeConfig.enabled===true&&requestTimeConfig.publicId==='2XS4FGGP'&&requestTimeConfig.maximumRequests===1&&
   requestTimeConfig.maximumCredits===3&&requestTimeConfig.noRetry===true&&requestTimeConfig.watchTransfer===false&&
   requestTimeConfig.serverPersistence===false&&requestTimeConfig.devicePersistence===false&&
   requestTimeConfig.environment==='development'&&requestTimeConfig.projectRef==='rhkaerduobytsmezllpe'&&
   requestTimeConfig.ownerApprovalPath?.startsWith('/')&&requestTimeConfig.reviewPayloadPath?.startsWith('/')&&
   requestTimeConfig.reviewSignaturePath?.startsWith('/')&&requestTimeConfig.featureManifestPath?.startsWith('/')&&
   requestTimeConfig.caCertificateFile==='/etc/soulanova-dev/watch-v3/issuer-ca.crt'&&
   requestTimeConfig.caPrivateKeyFile==='/etc/soulanova-dev/watch-v3/issuer-ca.key'&&
   requestTimeConfig.providerCredentialsPath?.startsWith('/')&&
   requestTimeConfig.ledgerDirectory==='/var/lib/soulgolf-dev/runtime/request-time-course-acquisition'&&
   /^[a-f0-9]{64}$/.test(requestTimeConfig.serverCertificateSHA256??'')&&
   JSON.stringify(Object.keys(requestTimeConfig).sort())===JSON.stringify(['schemaVersion','enabled','environment','projectRef','publicId','ownerApprovalPath',
    'reviewPayloadPath','reviewSignaturePath','featureManifestPath','caCertificateFile','caPrivateKeyFile','providerCredentialsPath','ledgerDirectory','serverCertificateSHA256',
    'maximumRequests','maximumCredits','noRetry','watchTransfer','serverPersistence','devicePersistence'].sort());
 let requestTimeReviewResolver=null,requestTimeLedgerDir=null,requestTimeFailureCode=null;
 if(requestTimeEnabled&&typeof resolveActiveEnrollment==='function')try{
  const approval=JSON.parse(await readProtectedFile(requestTimeConfig.ownerApprovalPath));
  const requestTimeCA=new X509Certificate(await readProtectedFile(requestTimeConfig.caCertificateFile)).raw;
  const reviewPayloadBytes=await readProtectedFile(requestTimeConfig.reviewPayloadPath);
  const reviewed=await loadRequestTimeCandidate({...requestTimeConfig,expectedCandidate:approval.candidate});
  const candidate=reviewed.candidate;
  if(approval?.ownerApproved!==true||approval.publicId!==requestTimeConfig.publicId||
     !/^[A-Za-z0-9_-]{1,150}$/.test(approval.sessionId??'')||approval.maximumRequests!==1||
     approval.maximumCredits!==3||approval.endpoint!=='/courses/getCourseGroupDetail'||approval.noRetry!==true||
     approval.watchTransfer!==false||approval.serverPersistence!==false||approval.devicePersistence!==false||
     !Number.isSafeInteger(approval.expiresAt)||approval.expiresAt<=Date.now()||
     approval.pricing?.accountPriceCredits!==3||approval.pricing?.priceSource!=='provider-account-specific-written-confirmation'||
     approval.pricing?.evidenceRef!=='RYAN-STONY-DETAIL-3CREDITS-20261117'||approval.pricing?.quotedAt!==1794951729000)
    throw Error('REQUEST_TIME_OWNER_SCOPE_INVALID');
  if(candidate.buildNumber!==approval.buildNumber||candidate.sourceCommit!==approval.sourceCommit||
     candidate.nativeIntegrationCommit!==approval.nativeIntegrationCommit||candidate.associationSourceSHA256!==approval.associationSourceSHA256||
     candidate.membershipRule!==approval.membershipRule||approval.reviewPayloadSHA256!==sha256(reviewPayloadBytes)||
     approval.featureManifestSHA256!==candidate.manifestSHA256)throw Error('REQUEST_TIME_CANDIDATE_BINDING_INVALID');
  if(dynamicCachePermissionConfigured(config)&&typeof registerCachePermission!=='function')
   throw Error('REQUEST_TIME_INITIAL_CACHE_PERMISSION_REGISTRY_REQUIRED');
  const nativeReview=reviewed.nativeReview;
  const ledgerRoot=requestTimeLedgerDirectory??requestTimeConfig.ledgerDirectory;
  await mkdir(ledgerRoot,{recursive:true,mode:0o700});
  const ledgerRootState=await lstat(ledgerRoot);
  if(!ledgerRootState.isDirectory()||ledgerRootState.isSymbolicLink()||(ledgerRootState.mode&0o077)||ledgerRootState.uid!==process.getuid())
   throw Error('REQUEST_TIME_PRIVATE_LEDGER_ROOT_INVALID');
  requestTimeLedgerDir=join(ledgerRoot,'ledger');
  await mkdir(requestTimeLedgerDir,{recursive:true,mode:0o700});
  const ledgerParent=await lstat(dirname(requestTimeLedgerDir));
  if(!ledgerParent.isDirectory()||ledgerParent.isSymbolicLink()||(ledgerParent.mode&0o077))throw Error('REQUEST_TIME_PRIVATE_LEDGER_INVALID');
  requestTimeReviewResolver=async(req,publicId,now)=>{
   if(publicId!==requestTimeConfig.publicId)return null;
   const activeEnrollment=await resolveActiveEnrollment(req);if(!activeEnrollment)return null;
   const caKey=await readProtectedFile(requestTimeConfig.caPrivateKeyFile);
   try{
    const activeProfile=activeEnrollment.verifiedProfile;
    if(!activeProfile||activeProfile.origin!==STABLE_GOLF_ORIGIN||activeProfile.developmentProjectRef!=='rhkaerduobytsmezllpe'||
       activeProfile.serverCertificateSHA256!==requestTimeConfig.serverCertificateSHA256||
       !Buffer.from(activeProfile.caDERBase64,'base64').equals(requestTimeCA))return null;
    const scoped=prepareRequestTimeCompleteCourseScope({activeEnrollment,approval,
     nativeReview,signingKey:caKey,caDER:requestTimeCA,now});
    return {review:scoped.review,ledgerDir:requestTimeLedgerDir};
   }finally{caKey.fill(0);}
  };
 }catch(e){requestTimeReviewResolver=null;requestTimeLedgerDir=null;
  requestTimeFailureCode=/^[A-Z0-9_]{3,100}$/.test(e?.message??'')?e.message:'REQUEST_TIME_PREPARATION_FAILED';}
 // Cache access and Watch authorization are separate request families. Prepare
 // their own trusted runtime even when a fresh acquisition review is not ready;
 // neither may inherit acquisition permission or enable provider dispatch.
 let cacheRuntime=null,cacheAccessHandler=null,watchDirectV3Handler;
 try{
  if(config.cacheAccessConfig){cacheRuntime=await prepareCacheRuntime(config.cacheAccessConfig,{resolveActiveEnrollment});
   if(check.ready&&!requestTimeEnabled&&JSON.stringify(cacheRuntime.profile)!==JSON.stringify(check.profile))throw Error('CACHE_ACCESS_SAME_ENROLLMENT_REQUIRED');
   cacheAccessHandler=await createCacheHandler(cacheRuntime,{resolveActiveEnrollment});
  }
 }catch{cacheRuntime=null;cacheAccessHandler=null;}
 try{const status=await preflightWatch(config.cacheAccessConfig,cacheRuntime);
  if(status.ready===true)watchDirectV3Handler=await prepareWatch(config.cacheAccessConfig,cacheRuntime);
 }catch{/* Watch authorization failure affects only the Watch endpoint */}
 const coursePolicyHandler=requestTimeReviewResolver?createRequestTimeCompleteCoursePolicyHandler({resolveScope:requestTimeReviewResolver,now:Date.now}):null;
 if(!check.ready&&!requestTimeReviewResolver){
  const clientCA=cacheRuntime?.ca?.raw?`-----BEGIN CERTIFICATE-----\n${cacheRuntime.ca.raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`:undefined;
  return {check,courseOnceHandler:null,coursePolicyHandler:null,courseStatusHandler:null,cacheAccessHandler,watchDirectV3Handler,
   ...(clientCA?{clientCA}:{}),
   routeReadiness:{courseAcquisition:false,cacheAccess:typeof cacheAccessHandler==='function',directWatchV3:typeof watchDirectV3Handler==='function'},
   ...(requestTimeEnabled?{requestTimeReadiness:{available:false,code:requestTimeFailureCode??'REQUEST_TIME_SCOPE_UNAVAILABLE'}}:{})};
 }
 if(stableTransport&&(!Buffer.isBuffer(tlsLeafCertificateDER)||!Buffer.isBuffer(tlsLeafPrivateKey)))throw Error('CACHE_TLS_LEAF_SIGNER_UNAVAILABLE');
 if(stableTransport&&!requestTimeReviewResolver)validateTLSLeafAcquisitionSigner({tlsLeafCertificateDER,tlsLeafPrivateKey,expectedProfileCertificateSHA256:check.profile.serverCertificateSHA256});const scoped=[];for(const r of check.reviews??[]){const reviewLedgerDir=join(r.reviewDirectory,'ledger');await mkdir(reviewLedgerDir,{recursive:true,mode:0o700});scoped.push({review:r,ledgerDir:reviewLedgerDir});}const ledgerDir=scoped[0]?.ledgerDir??requestTimeLedgerDir;
 const caCertificateFile=requestTimeEnabled?requestTimeConfig.caCertificateFile:join(config.enrollmentDirectory,'ca.crt'),
  caPrivateKeyFile=requestTimeEnabled?requestTimeConfig.caPrivateKeyFile:join(config.enrollmentDirectory,'ca.key'),
  providerCredentialsPath=requestTimeEnabled?requestTimeConfig.providerCredentialsPath:config.providerCredentialsPath,
  permissionCA=new X509Certificate(await (requestTimeEnabled?readProtectedFile:privateRead)(caCertificateFile)),
  issueRequestPermission=async context=>{const caKey=await (requestTimeEnabled?readProtectedFile:privateRead)(caPrivateKeyFile);try{return issueRequestTimeCoursePermission({...context,signingKey:caKey,now:context.now??Date.now()});}finally{caKey.fill(0);}},
  key=await loadPublicKey(),deviceCurrent=(g,n)=>deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,g,n),
  createServices=(g,verifyCurrent)=>createOwnerMemberBinding({grant:g,verifyDeviceEnrollment:verifyCurrent??deviceCurrent,verifyAccessToken:createSupabaseVerifier({publicAnonKey:key})}),
  createAdapter=async({signedCoursePermission,requestId,binding,activeEnrollment,courseReview=check.review}={})=>createStonyDetailServerAdapter({
   ownerGrant:courseReview.policy,permissionProvider:async()=>signedCoursePermission,requireRequestTimePermission:true,
  requestPermissionCA:permissionCA.raw,requestPermissionExpected:{publicId:courseReview.policy.publicId,endpoint:courseReview.policy.endpoint,
    coursePolicySHA256:courseReview.coursePolicySHA256,requestId,memberScope:binding?.memberScope,installationScope:binding?.installationScope,
    enrollmentId:activeEnrollment?.enrollmentId,clientCertificateSHA256:activeEnrollment?.clientCertificateSHA256,
    publicKeyX963SHA256:activeEnrollment?.publicKeyX963SHA256,entitlementRevision:activeEnrollment?.entitlementRevision,
    providerUpdateRevision:activeEnrollment?.providerUpdateRevision,sourceClass:courseReview.policy.sourceClass,
    associationSourceSHA256:courseReview.policy.review.associationSourceSHA256,nativeIntegrationCommit:courseReview.policy.review.nativeIntegrationCommit,
    ownerApprovalEvidenceRef:courseReview.policy.ownerSpendingApproval.evidenceRef,licenseEvidenceRef:courseReview.policy.licenseEvidenceRef,
    maximumRequests:courseReview.policy.maximumRequests,maximumCredits:courseReview.policy.maximumCredits,noRetry:true,watchTransfer:false,
    serverPersistence:false,devicePersistence:false},credentialsProvider:protectedProviderFileReader(providerCredentialsPath)});
 const createCacheAcquisition=config.deviceCachePermissionPaths||dynamicCachePermissionConfigured(config)?async input=>{
  const ca=new X509Certificate(await (requestTimeEnabled?readProtectedFile:privateRead)(caCertificateFile));
  const active=input.activeEnrollment??null,profile=input.courseReview?.profile??active?.verifiedProfile;
  if(!profile||!Buffer.from(profile.caDERBase64??'','base64').equals(ca.raw)||
     (typeof resolveActiveEnrollment==='function'&&(!active||active.memberScope!==profile.memberScope||
     active.installationScope!==profile.installationScope||active.enrollmentId!==profile.enrollmentId||
     active.clientCertificateSHA256!==profile.clientCertificateSHA256||active.publicKeyX963SHA256!==profile.publicKeyX963SHA256||active.validUntil<=input.now)))
   throw Error('CURRENT_ENROLLMENT_COURSE_SCOPE_MISMATCH');
  let signedPermission=input.initialCachePermission??null;
  const path=config.deviceCachePermissionPaths?.[input.coursePolicy.publicId];
  if(!signedPermission&&path){signedPermission=JSON.parse(await privateRead(path));}
  else if(!signedPermission){
   if(!dynamicCachePermissionConfigured(config)||input.coursePolicy.enrollmentExpiresAt!==profile.enrollmentExpiresAt||
      input.coursePolicy.binding.memberScope!==profile.memberScope||input.coursePolicy.binding.installationScope!==profile.installationScope)
    throw Error('FRESH_COURSE_CACHE_PERMISSION_TRUSTED_BINDING_REQUIRED');
   const caKey=await (requestTimeEnabled?readProtectedFile:privateRead)(caPrivateKeyFile);
   try{signedPermission=issueFreshCourseCachePermission({coursePolicy:input.coursePolicy,coursePolicySHA256:input.coursePolicySHA256,
    enrollmentExpiresAt:profile.enrollmentExpiresAt,memberScope:input.memberScope,installationScope:input.installationScope,
    trustedAssociationSourceSHA256:input.courseReview?.policy?.review?.associationSourceSHA256??check.review.policy.review.associationSourceSHA256,
    trustedNativeIntegrationCommit:input.courseReview?.policy?.review?.nativeIntegrationCommit??check.review.policy.review.nativeIntegrationCommit,
    signingKey:caKey,now:input.now}).signedPermission;}finally{caKey.fill(0);}
  }
  let result;
  if(stableTransport)result=prepareDeviceCacheAcquisitionTLSLeafV2({...input,signedPermission,independentlyPinnedCA:ca.raw,tlsLeafCertificateDER,tlsLeafPrivateKey,expectedProfileCertificateSHA256:profile.serverCertificateSHA256});
  else{const signerKey=await (requestTimeEnabled?readProtectedFile:privateRead)(caPrivateKeyFile);try{result=prepareDeviceCacheAcquisition({...input,signedPermission,independentlyPinnedCA:ca.raw,caPrivateKey:signerKey});}finally{signerKey.fill(0);}}
  try{
   if(dynamicCachePermissionConfigured(config))registerFreshCachePermission({registerCachePermission,signedPermission,caDER:ca.raw,
    coursePolicy:input.coursePolicy,coursePolicySHA256:input.coursePolicySHA256,activeEnrollment:active,now:input.now});
   return {signedAcquisition:result.signedAcquisition,signedPermission};
  }finally{result?.normalizedBytes.fill(0);}
 }:null;
 const prepareInitialCachePermission=dynamicCachePermissionConfigured(config)?async({coursePolicy,coursePolicySHA256,memberScope,installationScope,activeEnrollment,courseReview,now})=>{
  const profile=courseReview?.profile??activeEnrollment?.verifiedProfile;
  if(!profile||(typeof resolveActiveEnrollment==='function'&&(!activeEnrollment||activeEnrollment.memberScope!==profile.memberScope||
     activeEnrollment.installationScope!==profile.installationScope||activeEnrollment.enrollmentId!==profile.enrollmentId||
     activeEnrollment.clientCertificateSHA256!==profile.clientCertificateSHA256||activeEnrollment.publicKeyX963SHA256!==profile.publicKeyX963SHA256||activeEnrollment.validUntil<=now)))throw Error('CURRENT_ENROLLMENT_COURSE_SCOPE_MISMATCH');
  if(memberScope!==profile.memberScope||installationScope!==profile.installationScope||
     coursePolicy.enrollmentExpiresAt!==profile.enrollmentExpiresAt||coursePolicy.binding.memberScope!==memberScope||
     coursePolicy.binding.installationScope!==installationScope)throw Error('FRESH_COURSE_CACHE_PROFILE_BINDING_REQUIRED');
  const caKey=await (requestTimeEnabled?readProtectedFile:privateRead)(caPrivateKeyFile);
  try{return issueFreshCourseCachePermission({coursePolicy,coursePolicySHA256,enrollmentExpiresAt:profile.enrollmentExpiresAt,
   memberScope,installationScope,trustedAssociationSourceSHA256:courseReview?.policy?.review?.associationSourceSHA256??check.review.policy.review.associationSourceSHA256,
   trustedNativeIntegrationCommit:courseReview?.policy?.review?.nativeIntegrationCommit??check.review.policy.review.nativeIntegrationCommit,
   signingKey:caKey,now}).signedPermission;}
  finally{caKey.fill(0);}
 }:null;
 const handler=createCompleteCourseHandler({review:check.review,ledgerDir,additionalReviews:scoped.slice(1),liveDispatchEnabled:true,createServices,createAdapter,deviceCurrent,
  resolveActiveEnrollment,reviewedPublicKeyX963SHA256:check.profile?.publicKeyX963SHA256,requestPermissionCA:permissionCA.raw,
  issueRequestTimeCoursePermission:issueRequestPermission,
  providerPermissionGate:async policy=>stonyServerPermissionFailures(null,policy).length===0,createCacheAcquisition,prepareInitialCachePermission,
  ...(requestTimeReviewResolver?{resolveRequestReview:requestTimeReviewResolver}:{})});
 const clientCA=await (requestTimeEnabled?readProtectedFile:privateRead)(caCertificateFile);
 return {check,courseOnceHandler:handler,courseStatusHandler:handler,coursePolicyHandler,cacheAccessHandler,watchDirectV3Handler,clientCA,
  routeReadiness:{courseAcquisition:typeof handler==='function',cacheAccess:typeof cacheAccessHandler==='function',directWatchV3:typeof watchDirectV3Handler==='function'},
  ...(requestTimeEnabled?{requestTimeReadiness:{available:typeof requestTimeReviewResolver==='function',...(requestTimeFailureCode?{code:requestTimeFailureCode}:{})}}:{})};
}
export async function serveOwnerCompleteCourse(config){
 const prepared=await prepareOwnerCompleteCourseHandlers(config),{check,courseOnceHandler,cacheAccessHandler,watchDirectV3Handler}=prepared;
 if(config.transportMode==='stable-development-gateway')throw Error('USE_STABLE_DEVELOPMENT_GATEWAY_STARTUP');
 const routes=createDevelopmentMemberGolfRouter({config:config.developmentMemberGolfRuntime,courseOnceHandler,
  cacheAccessHandler,watchDirectV3Handler});
 const tls={};for(const [k,n]of [['key','server.key'],['cert','server.crt'],['ca','ca.crt']])tls[k]=await privateRead(join(config.enrollmentDirectory,n));
 const server=createServer({...tls,minVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:true,maxHeaderSize:32768},(req,res)=>Promise.resolve(routes(req,res)).catch(()=>res.destroy()));server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 const stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections();for(const b of Object.values(tls))b.fill(0);},timer=setTimeout(stop,Math.max(1,Math.min(2147000000,Math.max(...check.reviews.map(r=>r.policy.expiresAt))-Date.now())));timer.unref();server.once('error',stop);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8449,config.listenHost,resolve);});return {server,stop};
}
async function main(){const [action,...args]=process.argv.slice(2);if(action==='--prepare-review'){if(args.length!==8||args[0]!=='--approval'||args[2]!=='--enrollment-dir'||args[4]!=='--host'||args[6]!=='--native-review'||!process.stdin.isTTY||!process.stdout.isTTY)throw Error('OWNER_REVIEW_USAGE');console.log(JSON.stringify(await prepareOwnerCompleteCourse({approvalPath:args[1],enrollmentDirectory:args[3],host:args[5],nativeReviewPath:args[7]}),null,2));return;}if(!['--check','--serve'].includes(action)||args.length!==2||args[0]!=='--config')throw Error('USAGE');const config=JSON.parse(await privateRead(args[1]));if(action==='--check'){const {review,reviews,profile,...result}=await completeCoursePreflight(config);console.log(JSON.stringify(result,null,2));return;}if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('OWNER_TERMINAL_REQUIRED');const h=await serveOwnerCompleteCourse(config);process.once('SIGINT',h.stop);process.once('SIGTERM',h.stop);console.log('Development combined golf runtime ready on enrolled TLS8449; POST /course-once and /session5/course-cache-access mounted; direct Watch V3 mounted only when its separate Development authorization gate is on. Course dispatch remains one request per signed scope, no retries.');}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Stopped: complete-course spending/native/customer-view gates unmet. No automatic retry. Credentials and response withheld; preserve request records.');process.exitCode=1;});
