// Dedicated Development gateway. Fixture route never has a provider adapter; live route is default-closed.
import {createHash,createPrivateKey,createPublicKey,randomBytes,X509Certificate} from 'node:crypto';
import {createServer} from 'node:https';import {readFile,mkdir,open,lstat,rename,access} from 'node:fs/promises';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {createSyntheticConnectionHandler} from './synthetic-connection.mjs';
import {createPersistentEnrollment} from './persistent-enrollment.mjs';
import {createEnrolledDelivery} from './enrolled-delivery.mjs';
import {developmentMemberVerifier,createInstallationAuthorizer} from './owner-delivery.mjs';
import {createTransientCourseHandler} from './session4/transient-course-proxy.mjs';
import {prepareBoundedLiveAttempt,liveAttemptPreflight,OWNER_GEOMETRY_SCOPE} from './bounded-live-attempt.mjs';
import {createReceiveGrant} from './receive-grant.mjs';
import {identityFromRetainedSearch} from './bounded-live-attempt.mjs';
import {readOwnerOnly} from './prepare-development-config.mjs';
import {DEVICE_PROFILE_RENEWAL_V3_PATH} from '../session5/device-profile-renewal-v3.mjs';
import {WATCH_DIRECT_V3_HOSTED_PATH} from '../session5/scorecard-watch-direct-v3-hosted.mjs';
import {prepareStableDevelopmentWatchV3Handlers} from '../session5/stable-development-watch-v3-adapters.mjs';
import {signedMetadata} from '../session5/development-enrollment-v2.mjs';
import {createMemberCourseRouteMap, MEMBER_COURSE_PATHS, DEFAULT_MEMBER_COURSE_SERVICE, stableMemberClientTLSOptions} from './member-course-routes.mjs';
import {prepareOwnerCompleteCourseHandlers} from '../session5/serve-complete-course.mjs';
import {prepareCandidateServiceCacheAccess} from '../session5/candidate-service-cache-access.mjs';
import {verifySession4CacheBindingV18DeploymentReceipt} from '../session5/serve-complete-course.mjs';
import {prepareIndependentEndpointProfileMigration} from './profile-endpoint-migration-runtime.mjs';
import {prepareDeviceEnrollmentV3Runtime as prepareTrustedDeviceEnrollmentV3Runtime,
 createDevelopmentMemberEntitlementResolver} from './device-enrollment-v3-runtime.mjs';
import {prepareMemberCourseDiscoveryV2Runtime} from '../session5/member-course-discovery-runtime.mjs';
import {prepareDevelopmentMemberCourseAcquisitionV2 as prepareTrustedMemberCourseAcquisitionV2} from '../session5/member-course-acquisition-v2-generic.mjs';
import {prepareActiveEnrollmentRequestResolver} from './active-enrollment-request-resolver.mjs';
import {FAIRWAYMAPPER_HOLE_ONE_PATH} from './fairwaymapper-hole-one.mjs';
import {prepareFairwayMapperCourseGeometryRuntime,FAIRWAYMAPPER_COURSE_GEOMETRY_PATH,FAIRWAYMAPPER_OPEN_DATA_PATH} from './fairwaymapper-course-geometry.mjs';
export function schemaFixture(raw){const v=structuredClone(raw);v.publicId='SCHEMA-connection-course';v.name='Generated schema connection test';v.holes=v.holes.map(h=>({holeId:h.DEMOHoleId,holeNumber:h.DEMOHoleNumber}));for(const g of v.gpsItems)if(g.gpsType==='TeeBoxTrace')g.gpsType='TeeboxTrace';return v;}
export function createDevelopmentTLSMetadataTrust(certificateDER,privateKeyBytes,{hostname='golf-dev.soulanova.com',now=Date.now()}={}){
 if(!Buffer.isBuffer(certificateDER)||!Buffer.isBuffer(privateKeyBytes)||typeof hostname!=='string'||!Number.isSafeInteger(now))throw Error('DEVELOPMENT_TLS_METADATA_TRUST_REQUIRED');
 const certificate=new X509Certificate(certificateDER),privateKey=createPrivateKey(privateKeyBytes),certificateKey=certificate.publicKey;
 const publicBytes=key=>(key.type==='public'?key:createPublicKey(key)).export({format:'der',type:'spki'});
 if(certificate.publicKey.asymmetricKeyType!=='ec'||certificate.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
  !certificate.checkHost(hostname)||Date.parse(certificate.validFrom)>now||Date.parse(certificate.validTo)<=now||
  !publicBytes(privateKey).equals(publicBytes(certificateKey)))throw Error('DEVELOPMENT_TLS_METADATA_TRUST_INVALID');
 return Object.freeze({certificateDER:certificate.raw,signMetadata:value=>signedMetadata(value,privateKey)});
}
async function metadataSeal(root,name,fields){const d=join(root,'schema-dispatch');await mkdir(d,{mode:0o700,recursive:true});const s=await lstat(d);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('Private state required');const f=await open(join(d,name+'.json'),'wx',0o600);try{await f.writeFile(JSON.stringify(fields));await f.sync();}finally{await f.close();}}
export async function prepareOptionalWatchV3Handlers(configPath,{readConfig=readOwnerOnly,prepare=prepareStableDevelopmentWatchV3Handlers}={}){
 if(typeof configPath!=='string'||!configPath.startsWith('/'))return{};
 try{
  const config=JSON.parse(await readConfig(configPath));
  if(config?.schemaVersion!=='soulgolf.stable-watch-v3-runtime.v1'||config.environment!=='development'||
     config.enabled!==true||config.ownerApproved!==true)return{};
  return await prepare(config);
 }catch{/* A disabled/invalid V3 descriptor cannot take down independent V2 service. */return{};}
}
export function createDevelopmentGateway(c,{fixture,verifyMember,fetcher=fetch,now=Date.now,telemetry=null,profileRenewalHandler=null,profileEndpointMigrationHandler=null,deviceEnrollmentV3Handler=null,scorecardWatchV3Handler=null,fairwayMapperHoleOneHandler=null,fairwayMapperCourseGeometryHandler=null,courseOnceHandler=null,memberCourseDiscoveryV2Handler=null,memberCourseOnceV2Handler=null,coursePolicyHandler=null,courseStatusHandler=null,cacheAccessHandler=null,memberCourseReadiness=null}={}){
 const legacy=createSyntheticConnectionHandler({...c,mode:'synthetic-connection-only',liveProviderDeliveryEnabled:false,fixture,verifyMember,now});
 const sample=schemaFixture(fixture);
 const prepareSchemaScope=async b=>{
  const grantId=b.grantId??'DEV-schema-'+c.pairingCodeHash.slice(0,24),expiresAt=b.until;
  const approval={separatelyApproved:true,usageReconciled:true,ownerLocalMethodPermitted:true,transientDeviceDisplayPermitted:true,noAITransfer:true,serverPersistence:false,devicePersistence:false,maximumCredits:3,installationScopeHash:b.installationScopeHash,grantId,publicId:sample.publicId,deliveryUntil:expiresAt};
  const authorize=createInstallationAuthorizer({...b,approval,now});
  const handler=createTransientCourseHandler({approval,authorize,now,reserve:async()=>{await metadataSeal(c.directory,grantId,{schema:1,fixtureOnly:true,creditExposure:0,at:now()});return{};},forward:async()=>new Response(JSON.stringify(sample),{headers:{'content-type':'application/json'}})});
  const boundHandler=async(req,res)=>{
   if(req.method!=='POST'||req.url!=='/course-once')return handler(req,res);
   try{let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048)throw Error('Bound');}const input=JSON.parse(body);return handler({method:req.method,url:req.url,socket:req.socket,headers:req.headers,soulGolfRequestId:input?.requestId,async *[Symbol.asyncIterator](){yield Buffer.from(body);}},res);}catch{res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"unavailable"}');}
  };
  return{handler:boundHandler,sourceClass:'SCHEMA_FIXTURE',grantId,publicId:sample.publicId,expiresAt};
 };
 const schema=createEnrolledDelivery({...c,sourceClass:'SCHEMA_FIXTURE',verifyMember,now,prepareScope:prepareSchemaScope});
 const scopedApprovalValid=()=>{
  if(c.searchAttemptId!==OWNER_GEOMETRY_SCOPE)return true;
  const a=c.scopedOwnerAuthorization;return a?.attemptId===OWNER_GEOMETRY_SCOPE&&a.publicId==='2FYFPX7Z'&&a.operation==='combined-detail'&&a.maximumCredits===3&&a.maximumRequests===1&&a.retries===false&&a.automaticRetrieval===false&&Number.isFinite(a.ownerApprovedAt)&&a.ownerApprovedAt<=now();
 };
 let preparedLive=null;
 const primeLive=()=>{
  if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)return Promise.reject(Error('Live route not approved'));
  if(!preparedLive)preparedLive=prepareBoundedLiveAttempt({directory:c.providerDirectory,approval:{ownerExecutionApproved:true},balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified===true,developmentProxy:true,attemptId:c.searchAttemptId??'owner-live-once-2026-11-14',retainIdentityDiagnostics:c.retainApprovedIdentityDiagnostics===true,detailOnlyEvidence:c.retainedSearchIdentity??null,fetcher,now,onOwnerLocalIdentity:v=>{liveIdentity=v.publicId;},onProgress:async value=>{liveProgress={...liveProgress,...value,...(value.httpStatus?{lastHTTPStatus:value.httpStatus,lastHTTPStage:value.stage}:{})};const p=join(c.directory,'live-progress.json'),t=p+'.'+randomBytes(8).toString('hex');const f=await open(t,'wx',0o600);try{await f.writeFile(JSON.stringify({...liveProgress,at:now()}));await f.sync();}finally{await f.close();}await rename(t,p);}}).then(attempt=>{const timer=setTimeout(()=>{attempt.dispose();liveIdentity=null;liveProgress={...liveProgress,tokenExpired:true};},Math.max(0,attempt.deadline()-now()));timer.unref?.();return attempt;});
  return preparedLive;
 };
 let liveIdentity=null,liveProgress={stage:'NOT_STARTED'};
 const prepareLiveScope=async b=>{
  // This path cannot enable itself from a client header, pairing code, or public request.
  if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)throw Error('Live route not approved');
  if(['owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(c.searchAttemptId)){
   // Preserve the existing credit/security preflight. Neither issue nor reconnect exchanges a provider token.
   if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))throw Object.assign(Error('Receive preflight unavailable'),{code:'GOLF_GRANT_PREFLIGHT'});
   const identity=identityFromRetainedSearch(c.retainedSearchIdentity);if(identity.publicId!=='2FYFPX7Z')throw Error('Exact final scope required');
   return createReceiveGrant({binding:b,publicId:identity.publicId,expiresAt:b.until,prepareAttempt:primeLive,now});
  }
  if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))throw Object.assign(Error('Receive preflight unavailable'),{code:'GOLF_GRANT_PREFLIGHT'});
  const attempt=await primeLive();if(attempt.deadline()<=now())throw Object.assign(Error('Receive grant expired'),{code:'GOLF_GRANT_EXPIRED'});const publicId=liveIdentity;
  const grantId=b.grantId??'DEV-live-'+c.pairingCodeHash.slice(0,24),expiresAt=Math.min(b.until,attempt.deadline());
  const handler=attempt.createDeviceHandler({...b,grantId,deliveryUntil:expiresAt});
  return{handler,sourceClass:'STRACKA_INTERNAL',grantId,publicId,expiresAt};
 };
 const live=createEnrolledDelivery({...c,sourceClass:'STRACKA_INTERNAL',verifyMember,now,prepareScope:prepareLiveScope});
 const deliveryPreflight=async()=>{
  if(!scopedApprovalValid()||!['owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(c.searchAttemptId)||c.liveProviderDeliveryEnabled!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)return{eligible:false,code:'GOLF_DELIVERY_DISABLED'};
  const e=c.balanceEvidence;if(!Number.isFinite(e?.verifiedAt)||now()-e.verifiedAt>3600000)return{eligible:false,code:'GOLF_BALANCE_EVIDENCE_EXPIRED'};
  if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:e,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))return{eligible:false,code:'GOLF_GRANT_PREFLIGHT'};
  try{const identity=identityFromRetainedSearch(c.retainedSearchIdentity);if(identity.publicId!=='2FYFPX7Z')return{eligible:false,code:'GOLF_RECEIVE_SCOPE'};}catch{return{eligible:false,code:'GOLF_RECEIVE_SCOPE'};}
  try{await access(join(c.providerDirectory,c.searchAttemptId,'token-exchange.json'));return{eligible:false,code:'GOLF_GRANT_CONSUMED'};}catch(e){if(e.code!=='ENOENT')return{eligible:false,code:'GOLF_GRANT_PREFLIGHT'};}
  return{eligible:true,code:'GOLF_GRANT_NOT_ISSUED'};
 };
 const persistent=createPersistentEnrollment(c,{verifyMember,now,deliveryPreflight,prepareScope:(scope,b)=>scope==='SCHEMA_FIXTURE'?prepareSchemaScope(b):prepareLiveScope(b)});
 // Stable Development route paths stay mounted. A handler performs all
 // request-specific authentication and authorization; if that handler's
 // trusted dependencies are unavailable, only that endpoint returns 503.
 const memberCourseRoutes=createMemberCourseRouteMap({config:c.developmentMemberGolfRuntime??DEFAULT_MEMBER_COURSE_SERVICE,
  courseOnceHandler:typeof courseOnceHandler==='function'&&telemetry?.wrapNode?
   telemetry.wrapNode('course_acquisition',courseOnceHandler,{blockOnTelemetryError:false,inspectResponseBody:false}):courseOnceHandler,
  // V2 member discovery/acquisition are independent of the legacy V3 route
  // telemetry schema. Do not pass V2 route labels into the V3-only wrapper:
  // a missing V3 runtime must never prevent V2 customer routes from mounting.
  memberCourseDiscoveryV2Handler,
  memberCourseOnceV2Handler,
  coursePolicyHandler:typeof coursePolicyHandler==='function'&&telemetry?.wrapNode?
   telemetry.wrapNode('course_policy',coursePolicyHandler,{blockOnTelemetryError:false,inspectResponseBody:false}):coursePolicyHandler,
  courseStatusHandler:typeof courseStatusHandler==='function'&&telemetry?.wrapNode?
   telemetry.wrapNode('course_status',courseStatusHandler,{blockOnTelemetryError:false,inspectResponseBody:false}):courseStatusHandler,
  cacheAccessHandler:typeof cacheAccessHandler==='function'&&telemetry?.wrapNode?
   telemetry.wrapNode('cache_access',cacheAccessHandler,{blockOnTelemetryError:false,inspectResponseBody:false}):cacheAccessHandler,
  directWatchV3Handler:scorecardWatchV3Handler});
 const gateway=(req,res)=>{
  // Stable-host V3 renewal route. No service/provider dependency is enabled by
  // default; absent trusted adapters fail closed without changing other routes.
  if(req.url===DEVICE_PROFILE_RENEWAL_V3_PATH){if(typeof profileRenewalHandler!=='function'){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end('{"available":false,"error":"PROFILE_RENEWAL_HANDLER_UNAVAILABLE","providerRequests":0,"paidRequestsAuthorized":0}');return;}return profileRenewalHandler(req,res);}
  if(req.url==='/device/enrollment-v3'){if(typeof deviceEnrollmentV3Handler!=='function'){res.writeHead(423,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end('{"available":false,"code":"DEVICE_ENROLLMENT_V3_DISABLED","providerRequests":0}');return;}return deviceEnrollmentV3Handler(req,res);}
  if(req.url==='/device/profile-endpoint-renewal-v1'){if(typeof profileEndpointMigrationHandler!=='function'){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end('{"available":false,"error":"PROFILE_ENDPOINT_MIGRATION_HANDLER_UNAVAILABLE","providerRequests":0,"paidRequestsAuthorized":0}');return;}return profileEndpointMigrationHandler(req,res);}
  if(req.url===FAIRWAYMAPPER_HOLE_ONE_PATH){if(typeof fairwayMapperHoleOneHandler!=='function'){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end('{"available":false,"error":"FAIRWAYMAPPER_GEOMETRY_UNAVAILABLE"}');return;}return fairwayMapperHoleOneHandler(req,res);}
  if(req.url===FAIRWAYMAPPER_COURSE_GEOMETRY_PATH||req.url===FAIRWAYMAPPER_OPEN_DATA_PATH||req.url?.startsWith(`${FAIRWAYMAPPER_OPEN_DATA_PATH}?`)){if(typeof fairwayMapperCourseGeometryHandler!=='function'){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end('{"available":false,"error":"FAIRWAYMAPPER_COURSE_GEOMETRY_UNAVAILABLE"}');return;}return fairwayMapperCourseGeometryHandler(req,res);}
  if(req.url===WATCH_DIRECT_V3_HOSTED_PATH){if(req.headers['x-soulgolf-client-scope']==='SCHEMA_FIXTURE')return schema(req,res);return memberCourseRoutes(req,res);}
  if((req.url===MEMBER_COURSE_PATHS.courseOnce||req.url===MEMBER_COURSE_PATHS.memberCourseDiscoveryV2||req.url===MEMBER_COURSE_PATHS.memberCourseOnceV2||req.url===MEMBER_COURSE_PATHS.coursePolicy||req.url===MEMBER_COURSE_PATHS.courseStatus)&&req.headers['x-soulgolf-client-scope']!=='SCHEMA_FIXTURE')return memberCourseRoutes(req,res);
  if(req.url===MEMBER_COURSE_PATHS.cacheAccess)return memberCourseRoutes(req,res);
  if(req.url?.startsWith('/device/')||String(req.headers['x-soulgolf-grant']??'').startsWith('DEV-persistent-'))return persistent(req,res);
  if(req.method==='GET'&&req.url==='/health'){
   if(req.socket?.encrypted!==true||req.headers.origin){res.writeHead(403,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"closed"}');return;}
   const enabled=c.liveProviderDeliveryEnabled===true&&c.ownerLiveExecutionApproved===true&&!!c.providerDirectory&&liveAttemptPreflight({ownerExecutionApproved:true,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()});
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end(JSON.stringify({status:'running',source:'DEVELOPMENT_GATEWAY',schemaFixtureEnabled:true,persistentEnrollmentEnabled:true,profileEndpointMigrationMounted:typeof profileEndpointMigrationHandler==='function',deviceEnrollmentV3Mounted:typeof deviceEnrollmentV3Handler==='function',fairwayMapperGeometryMounted:typeof fairwayMapperHoleOneHandler==='function'||typeof fairwayMapperCourseGeometryHandler==='function',fairwayMapperCourseDirectoryMounted:typeof fairwayMapperCourseGeometryHandler==='function',memberCourseServiceAvailable:true,memberCourseHandlerReadiness:{courseAcquisition:memberCourseReadiness?.courseAcquisition===true,memberCourseAcquisitionV2:memberCourseReadiness?.memberCourseAcquisitionV2===true,courseDiscoveryV2:memberCourseReadiness?.memberCourseDiscoveryV2===true,requestTimeAcquisition:memberCourseReadiness?.requestTimeAcquisition===true,coursePolicy:memberCourseReadiness?.coursePolicy===true,courseStatus:memberCourseReadiness?.courseStatus===true,cacheAccess:memberCourseReadiness?.cacheAccess===true,watchAuthorization:memberCourseReadiness?.directWatchV3===true},memberCourseRoutes:['POST /course-once','POST /v2/course-discovery','POST /v2/course-once','POST /session5/course-detail-policy','POST /session5/course-detail-status','POST /session5/course-cache-access','POST /session5/scorecard-watch-direct-v3','POST /session5/fairwaymapper/hole-one','POST /session5/fairwaymapper/course-geometry','GET /session5/fairwaymapper/open-data'],providerCallsEnabled:enabled,liveProgress:Object.fromEntries(Object.entries(liveProgress).filter(([key])=>['stage','httpStatus','lastHTTPStatus','lastHTTPStage','authCalls','searchCalls','detailCalls','identityVerified','tokenExpiresAt','tokenExpired','attemptId'].includes(key)))}));return;
  }
  const scope=req.headers['x-soulgolf-client-scope'];
  if(scope==='SCHEMA_FIXTURE')return schema(req,res);
  if(scope==='STRACKA_INTERNAL'){
   if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true){res.writeHead(423,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"live-delivery-closed","providerRequestMade":false}');return;}
   return live(req,res);
  }
  return legacy(req,res);
 };
 gateway.primeLive=primeLive;
 return gateway;
}
// Startup composition is deliberately separate from route dispatch so a
// default-off runtime cannot be accidentally made operational by a partial
// config file. When enabled, every handler and the same enrolled client CA
// must be prepared before the TLS listener is created.
export async function prepareDevelopmentMemberGolfStartup(c,{readConfig=readOwnerOnly,prepareHandlers=prepareOwnerCompleteCourseHandlers,
  prepareIndependentProfileMigration=null,prepareDeviceEnrollmentV3=prepareTrustedDeviceEnrollmentV3Runtime,verifyMember=null,telemetry=null,
  prepareMemberCourseAcquisitionV2=prepareTrustedMemberCourseAcquisitionV2,prepareMemberCourseDiscoveryV2=null,
  resolveActiveEnrollment:providedEnrollmentResolver=null,tlsLeafCertificateDER,tlsLeafPrivateKey,
  prepareCandidateCache=prepareCandidateServiceCacheAccess,verifyCachePostflight=verifySession4CacheBindingV18DeploymentReceipt,
  now=Date.now}={}){
 // Profile endpoint migration is a device-enrollment operation, not a course
 // acquisition operation. Prepare its handler before inspecting the
 // course-delivery descriptor so a missing/expired provider permission can
 // never prevent an already-enrolled phone from renewing its signed endpoint
 // profile. The callback is supplied only by the trusted Development startup
 // composition; absent configuration remains fail-closed at the route.
 let profileEndpointMigrationHandler=null,profileEndpointMigrationClientCA=null,deviceEnrollmentV3Handler=null,
  deviceEnrollmentRuntime=null,resolveActiveEnrollment=typeof providedEnrollmentResolver==='function'?providedEnrollmentResolver:null;
 const unavailable=(code)=>async(_req,res)=>{if(res.headersSent||res.writableEnded)return;res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({available:false,error:code,providerRequests:0,paidRequestsAuthorized:0}));};
 let discoveryTrust=null;
 try{discoveryTrust=createDevelopmentTLSMetadataTrust(tlsLeafCertificateDER,tlsLeafPrivateKey,{now:now()});}catch{/* V2 source receipts remain unavailable until the TLS leaf signer verifies. */}
 try{
  if(prepareIndependentProfileMigration!==null){
   if(typeof prepareIndependentProfileMigration!=='function')throw Error('PROFILE_ENDPOINT_MIGRATION_PREPARER_INVALID');
   const independent=await prepareIndependentProfileMigration(c);
   if(independent!==null){
    if(typeof independent?.handler!=='function'||typeof independent.clientCA!=='string'||independent.clientCA.length===0)
     throw Error('PROFILE_ENDPOINT_MIGRATION_RUNTIME_INCOMPLETE');
    profileEndpointMigrationHandler=telemetry?.wrapNode
      ? telemetry.wrapNode('profile_endpoint_migration',independent.handler)
      : independent.handler;
    profileEndpointMigrationClientCA=independent.clientCA;
   }
  }
 }catch{profileEndpointMigrationHandler=unavailable('PROFILE_ENDPOINT_MIGRATION_HANDLER_UNAVAILABLE');}
 // First-time enrollment is a separate default-closed route. It may only be
 // supplied by a dedicated trusted issuer runtime, never by course/watch config.
 try {
  if(prepareDeviceEnrollmentV3!==null){
   if(typeof prepareDeviceEnrollmentV3!=='function')throw Error('DEVICE_ENROLLMENT_V3_PREPARER_INVALID');
   const prepared=await prepareDeviceEnrollmentV3(c,{verifyMember,tlsLeafCertificateDER,telemetry});
   if(prepared!==null){if(typeof prepared?.handler!=='function')throw Error('DEVICE_ENROLLMENT_V3_RUNTIME_INCOMPLETE');deviceEnrollmentRuntime=prepared;deviceEnrollmentV3Handler=prepared.handler;}
  }
 } catch {
  if(typeof c.deviceEnrollmentV3RuntimeConfigFile==='string')deviceEnrollmentV3Handler=async(_req,res)=>{
   if(res.headersSent||res.writableEnded)return;
   res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
   res.end('{"available":false,"code":"DEVICE_ENROLLMENT_RUNTIME_UNAVAILABLE","providerRequests":0,"paidRequestsAuthorized":0}');
  };
 }
 // Resolve the existing Session 4 enrollment record for every authenticated
 // acquisition/cache request. The resolver is configured from the same
 // protected Development adapter credentials used by the Watch V3 service,
 // and receives only the verified enrollment artifact escrow reader.
 try {
  if(typeof resolveActiveEnrollment!=='function'&&deviceEnrollmentRuntime?.artifactRecovery&&typeof c.watchV3RuntimeConfigFile==='string'){
   const watchConfig=JSON.parse(await readConfig(c.watchV3RuntimeConfigFile));
   if(typeof watchConfig.contextAdapterModulePath==='string'&&typeof watchConfig.credentialsFile==='string'){
    resolveActiveEnrollment=await prepareActiveEnrollmentRequestResolver({
     runtimeConfig:{contextAdapterModulePath:watchConfig.contextAdapterModulePath,credentialsFile:watchConfig.credentialsFile,
      pinnedCA:new X509Certificate(Buffer.from(deviceEnrollmentRuntime.clientCA,'utf8')).raw},
     artifactRecovery:deviceEnrollmentRuntime.artifactRecovery,readPrivate:readConfig,
    });
   }
  }
 } catch { resolveActiveEnrollment=null; }
 const independentHandlers={profileEndpointMigrationHandler:profileEndpointMigrationHandler??unavailable('PROFILE_ENDPOINT_MIGRATION_HANDLER_UNAVAILABLE'),...(deviceEnrollmentV3Handler?{deviceEnrollmentV3Handler}:{})};
 const emptyServiceHandlers={courseOnceHandler:unavailable('COURSE_ACQUISITION_HANDLER_UNAVAILABLE'),
  memberCourseDiscoveryV2Handler:unavailable('MEMBER_COURSE_DISCOVERY_V2_HANDLER_UNAVAILABLE'),
  memberCourseOnceV2Handler:unavailable('MEMBER_COURSE_ACQUISITION_V2_HANDLER_UNAVAILABLE'),
  coursePolicyHandler:unavailable('COURSE_POLICY_HANDLER_UNAVAILABLE'),
  courseStatusHandler:unavailable('COURSE_STATUS_HANDLER_UNAVAILABLE'),
  cacheAccessHandler:unavailable('COURSE_CACHE_ACCESS_HANDLER_UNAVAILABLE'),
  scorecardWatchV3Handler:unavailable('WATCH_AUTHORIZATION_HANDLER_UNAVAILABLE'),
  ...independentHandlers};
 const configPath=c.developmentMemberGolfRuntimeConfigFile;
 if(typeof configPath!=='string')return {runtime:DEFAULT_MEMBER_COURSE_SERVICE,handlers:emptyServiceHandlers,clientCA:profileEndpointMigrationClientCA,discoveryTrust};
 let rawRuntime=null;
 try{if(configPath.startsWith('/'))rawRuntime=JSON.parse(await readConfig(configPath));}catch{}
 const legacyV2=rawRuntime?.schemaVersion==='soulgolf.development-member-golf-runtime.v2'&&rawRuntime.environment==='development'&&
   typeof rawRuntime.enabled==='boolean'&&rawRuntime.routes&&typeof rawRuntime.routes==='object'&&
   !Array.isArray(rawRuntime.routes)&&JSON.stringify(Object.keys(rawRuntime).sort())===JSON.stringify(['enabled','environment','routes','schemaVersion'].sort())&&
   JSON.stringify(Object.keys(rawRuntime.routes).sort())===JSON.stringify(['cacheAccess','courseOnce','courseStatus','directWatchV3'].sort())&&
   Object.values(rawRuntime.routes).every(value=>typeof value==='boolean');
 const v3Service=rawRuntime?.schemaVersion===DEFAULT_MEMBER_COURSE_SERVICE.schemaVersion&&rawRuntime.environment==='development'&&rawRuntime.serviceAvailable===true&&
   JSON.stringify(Object.keys(rawRuntime).sort())===JSON.stringify(Object.keys(DEFAULT_MEMBER_COURSE_SERVICE).sort());
 // Legacy route booleans are compatibility metadata only. They no longer
 // determine whether an endpoint is mounted or a handler is prepared.
 const runtime=DEFAULT_MEMBER_COURSE_SERVICE;
 let handlers={...emptyServiceHandlers},clientCA=profileEndpointMigrationClientCA??deviceEnrollmentRuntime?.clientCA??null;
 let completeCourseCacheHandlerPrepared=false,candidateCacheRuntime=null;
 const handlerReadiness={courseAcquisition:false,memberCourseDiscoveryV2:false,memberCourseAcquisitionV2:false,requestTimeAcquisition:false,courseStatus:false,cacheAccess:false,directWatchV3:false};
 let authoritativeEntitlementResolver=deviceEnrollmentRuntime?.resolveMemberEntitlement??null;
 if(prepareMemberCourseAcquisitionV2!==null){
  try{
   if(typeof prepareMemberCourseAcquisitionV2!=='function'||typeof verifyMember!=='function')throw Error('MEMBER_COURSE_V2_AUTHORITY_UNAVAILABLE');
   let resolveEntitlement=deviceEnrollmentRuntime?.resolveMemberEntitlement??null;
   // Central membership lookup is intentionally separable from device
   // enrollment. The protected credential file is read in memory only; no
   // credential values are logged or returned by the resolver.
   if(typeof resolveEntitlement!=='function'&&typeof c.deviceEnrollmentV3RuntimeConfigFile==='string'){
    const enrollmentConfig=JSON.parse(await readConfig(c.deviceEnrollmentV3RuntimeConfigFile));
    const credential=JSON.parse(await readConfig(enrollmentConfig.credentialsFile));
    resolveEntitlement=createDevelopmentMemberEntitlementResolver({apiKey:credential.secretKey,serviceRoleJWT:credential.serviceRoleJWT});
   }
   if(typeof resolveEntitlement!=='function')throw Error('MEMBER_COURSE_V2_AUTHORITY_UNAVAILABLE');
   authoritativeEntitlementResolver=resolveEntitlement;
   const acquisitionCA=discoveryTrust?.certificateDER??(typeof deviceEnrollmentRuntime?.clientCA==='string'
    ? new X509Certificate(Buffer.from(deviceEnrollmentRuntime.clientCA,'utf8')).raw:null);
   const prepared=await prepareMemberCourseAcquisitionV2(c,{verifyMember,resolveEntitlement,
    tlsLeafCertificateDER,tlsLeafPrivateKey,discoveryCA:acquisitionCA,telemetry,readConfig});
   if(typeof prepared?.handler!=='function'||prepared.ready!==true)throw Error('MEMBER_COURSE_V2_PREPARATION_FAILED');
   handlers={...handlers,memberCourseOnceV2Handler:prepared.handler};
   handlerReadiness.memberCourseAcquisitionV2=true;
   if(typeof prepared.discoveryHandler==='function'){
    handlers={...handlers,memberCourseDiscoveryV2Handler:prepared.discoveryHandler};
    handlerReadiness.memberCourseDiscoveryV2=true;
   }
  }catch{handlers={...handlers,memberCourseOnceV2Handler:unavailable('MEMBER_COURSE_ACQUISITION_V2_NOT_READY')};}
 }
 let discoveryPreparer=prepareMemberCourseDiscoveryV2;
 if(discoveryPreparer===null&&discoveryTrust&&typeof c?.directory==='string'){
  // Sign discovery receipts with the verified Development HTTPS leaf. V2
  // discovery/acquisition must not require the separate V3 enrollment CA.
  discoveryPreparer=(_config,context)=>prepareMemberCourseDiscoveryV2Runtime({
   developmentProjectRef:c.developmentProjectRef,directory:c.directory,providerDirectory:c.providerDirectory,
  },{...context,signMetadata:discoveryTrust.signMetadata,pinnedCA:discoveryTrust.certificateDER,telemetry:null});
 }
 if(typeof discoveryPreparer==='function'){
  try{
   if(typeof verifyMember!=='function')throw Error('MEMBER_COURSE_DISCOVERY_AUTHORITY_UNAVAILABLE');
   if(typeof authoritativeEntitlementResolver!=='function'&&typeof c.deviceEnrollmentV3RuntimeConfigFile==='string'){
    const enrollmentConfig=JSON.parse(await readConfig(c.deviceEnrollmentV3RuntimeConfigFile));
    const credential=JSON.parse(await readConfig(enrollmentConfig.credentialsFile));
    authoritativeEntitlementResolver=createDevelopmentMemberEntitlementResolver({apiKey:credential.secretKey,serviceRoleJWT:credential.serviceRoleJWT});
   }
   if(typeof authoritativeEntitlementResolver!=='function')throw Error('MEMBER_COURSE_DISCOVERY_AUTHORITY_UNAVAILABLE');
   const prepared=await discoveryPreparer(c,{verifyMember,resolveEntitlement:authoritativeEntitlementResolver});
   if(typeof prepared?.handler!=='function'||prepared.ready!==true)throw Error('MEMBER_COURSE_DISCOVERY_PREPARATION_FAILED');
   handlers={...handlers,memberCourseDiscoveryV2Handler:prepared.handler};handlerReadiness.memberCourseDiscoveryV2=true;
  }catch{handlers={...handlers,memberCourseDiscoveryV2Handler:unavailable('MEMBER_COURSE_DISCOVERY_V2_NOT_READY')};}
 }
 if(!legacyV2&&!v3Service)return {runtime,handlers,clientCA,handlerReadiness,resolveActiveEnrollment,discoveryTrust};
 const prepareCandidateCacheHandler=async()=>{
  if(typeof c.candidateServiceCacheAccessConfigFile!=='string'||typeof resolveActiveEnrollment!=='function')return false;
  const candidateConfig=JSON.parse(await readConfig(c.candidateServiceCacheAccessConfigFile));
  const candidate=await prepareCandidateCache(candidateConfig,{resolveActiveEnrollment,
   // Candidate trust material is binary X.509/PKCS#8. `readConfig` is a
   // text-only protected JSON reader; letting it override the candidate's
   // binary privateRead caused startup to fail before the cache handler could
   // mount. Keep config reads and opaque trust-artifact reads separate.
   verifyHostedReceipt:(receipt,options)=>verifyCachePostflight(receipt,options),
   publicAnonKey:c.developmentPublishableKey});
  if(typeof candidate?.handler!=='function'||candidate.handlerPrepared!==true)return false;
  candidateCacheRuntime=candidate.runtime;
  handlers={...handlers,cacheAccessHandler:candidate.handler};
  if(!clientCA&&Buffer.isBuffer(candidate.runtime?.ca?.raw))clientCA=`-----BEGIN CERTIFICATE-----\n${candidate.runtime.ca.raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  return true;
 };
 if(typeof c.completeCourseRuntimeConfigFile!=='string'||!c.completeCourseRuntimeConfigFile.startsWith('/')){
  try{handlerReadiness.cacheAccess=await prepareCandidateCacheHandler();}catch{/* Cache route remains fail-closed if its candidate trust inputs do not verify. */}
  return {runtime,handlers,clientCA,handlerReadiness,resolveActiveEnrollment,discoveryTrust};
 }
 try{
  const courseConfig=JSON.parse(await readConfig(c.completeCourseRuntimeConfigFile));
  if(courseConfig.transportMode!=='stable-development-gateway'||courseConfig.stableOrigin!=='https://golf-dev.soulanova.com'||courseConfig.serviceOrigin!=='https://golf-dev.soulanova.com'||
     courseConfig.stableServerCertificateFile!==c.tlsCertificateFile)throw Error('DEVELOPMENT_MEMBER_GOLF_STABLE_PROFILE_MISMATCH');
  if(!Buffer.isBuffer(tlsLeafCertificateDER)||!Buffer.isBuffer(tlsLeafPrivateKey))throw Error('DEVELOPMENT_MEMBER_GOLF_TLS_LEAF_SIGNER_REQUIRED');
  // Prepare the candidate-bound, metadata-only cache permission registry
  // before the acquisition handler. A freshly signed cache permission must be
  // registered by digest in this same process before the phone can redeem it
  // through /session5/course-cache-access. No course rows enter this registry.
  if(typeof c.candidateServiceCacheAccessConfigFile==='string'&&typeof resolveActiveEnrollment==='function'){
   try{const candidateConfig=JSON.parse(await readConfig(c.candidateServiceCacheAccessConfigFile));
    const candidate=await prepareCandidateCache(candidateConfig,{resolveActiveEnrollment,
     verifyHostedReceipt:(receipt,options)=>verifyCachePostflight(receipt,options),publicAnonKey:c.developmentPublishableKey});
    if(typeof candidate?.handler==='function'&&candidate.handlerPrepared===true){candidateCacheRuntime=candidate.runtime;handlers={...handlers,cacheAccessHandler:candidate.handler};handlerReadiness.cacheAccess=true;
     if(!clientCA&&Buffer.isBuffer(candidate.runtime?.ca?.raw))clientCA=`-----BEGIN CERTIFICATE-----\n${candidate.runtime.ca.raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;}
   }catch{/* Acquisition will remain not ready if it cannot register its fresh cache permission. */}
  }
  const prepared=await prepareHandlers(courseConfig,{tlsLeafCertificateDER,tlsLeafPrivateKey,
   // The configured Development publishable key is already the trusted
   // runtime input. Falling back to serve-complete-course's local .env reader
   // made the remote gateway depend on a developer Mac path and silently
   // left /course-once unmounted.
   ...(typeof c.developmentPublishableKey==='string'?{loadPublicKey:async()=>c.developmentPublishableKey}:{}),
   ...(typeof resolveActiveEnrollment==='function'?{resolveActiveEnrollment}:{}),
   ...(typeof candidateCacheRuntime?.registerPermission==='function'?{registerCachePermission:candidateCacheRuntime.registerPermission}:{}),
   ...(typeof c.deviceEnrollmentV3RuntimeConfigFile==='string'?{requireActiveEnrollmentResolver:true}:{})});
  if(profileEndpointMigrationClientCA!==null&&typeof prepared?.clientCA==='string'){
   const independentCA=new X509Certificate(profileEndpointMigrationClientCA),courseCA=new X509Certificate(prepared.clientCA);
   if(!independentCA.raw.equals(courseCA.raw))throw Error('PROFILE_ENDPOINT_MIGRATION_CA_MISMATCH');
  }
  handlers={...handlers,
   ...(typeof prepared?.courseOnceHandler==='function'?{courseOnceHandler:prepared.courseOnceHandler}:{}),
   ...(typeof prepared?.coursePolicyHandler==='function'?{coursePolicyHandler:prepared.coursePolicyHandler}:{}),
   ...(typeof prepared?.courseStatusHandler==='function'?{courseStatusHandler:prepared.courseStatusHandler}:{}),
   ...(typeof prepared?.cacheAccessHandler==='function'?{cacheAccessHandler:prepared.cacheAccessHandler}:{}),
   ...(typeof prepared?.watchDirectV3Handler==='function'?{scorecardWatchV3Handler:prepared.watchDirectV3Handler}:{}),
   ...(typeof prepared?.profileEndpointMigrationHandler==='function'?{profileEndpointMigrationHandler:prepared.profileEndpointMigrationHandler}:{})};
  completeCourseCacheHandlerPrepared=typeof prepared?.cacheAccessHandler==='function';
  handlerReadiness.courseAcquisition=typeof prepared?.courseOnceHandler==='function'&&
   (!prepared?.requestTimeReadiness||prepared.requestTimeReadiness.available===true);
  handlerReadiness.requestTimeAcquisition=prepared?.requestTimeReadiness?.available===true;
  handlerReadiness.courseStatus=typeof prepared?.courseStatusHandler==='function';
  handlerReadiness.coursePolicy=typeof prepared?.coursePolicyHandler==='function';
  handlerReadiness.cacheAccess=completeCourseCacheHandlerPrepared;
  handlerReadiness.directWatchV3=typeof prepared?.watchDirectV3Handler==='function';
  if(typeof prepared?.clientCA==='string'&&prepared.clientCA.length>0)clientCA=prepared.clientCA;
 }catch{
  // A course, cache or Watch trust/configuration issue is local to that
  // request family. Keep the listener and sibling routes available; the
  // affected exact endpoint returns a sanitized 503 until its inputs validate.
 }
 // Candidate-bound cache access is independent of a member's acquisition
 // grant. The handler can be mounted at startup while every request still
 // requires the trusted Session 4 enrollment, entitlement, course binding,
 // certificate and signed permission checks. This also prevents a stale
 // complete-course descriptor from shadowing the cache endpoint.
 if(typeof c.candidateServiceCacheAccessConfigFile==='string'&&!handlerReadiness.cacheAccess&&
    !completeCourseCacheHandlerPrepared&&typeof resolveActiveEnrollment==='function'){
  try{handlerReadiness.cacheAccess=await prepareCandidateCacheHandler();}catch{/* Candidate cache configuration fails closed at this route only. */}
 }
 return {runtime,handlers,clientCA,handlerReadiness,resolveActiveEnrollment,discoveryTrust};
}

/** Prepare the optional geometry runtime with the verified V2 discovery signer.
 * The geometry route accepts dynamic course identities only from receipts
 * signed by this same member-course discovery authority. */
export async function prepareDevelopmentFairwayMapperGeometry(c,{verifyMember,discoveryTrust,
 prepare=prepareFairwayMapperCourseGeometryRuntime,readPrivate=readOwnerOnly}={}){
 if(typeof c?.fairwayMapperApiKeyFile!=='string')return null;
 return prepare({apiKeyFile:c.fairwayMapperApiKeyFile,verifyMember,directoryFile:c.fairwayMapperCourseDirectoryFile,
  cacheDirectory:c.fairwayMapperGeometryCacheDir,readPrivate,pinnedCA:discoveryTrust?.certificateDER??null});
}

export async function startDevelopmentGateway(configPath,{prepareIndependentProfileMigration=null,prepareDeviceEnrollmentV3Runtime=prepareTrustedDeviceEnrollmentV3Runtime,
 prepareMemberCourseAcquisitionV2=prepareTrustedMemberCourseAcquisitionV2,prepareMemberCourseDiscoveryV2=null}={}){
 const c=JSON.parse(await readOwnerOnly(configPath));if(c.mode!=='synthetic-connection-only'||c.developmentProjectRef!=='rhkaerduobytsmezllpe'||!c.ownerId||!c.developmentPublishableKey||c.port!==443||!c.listenHost)throw Error('Development-only configuration required');
 const state=await lstat(c.directory);if(!state.isDirectory()||state.isSymbolicLink()||(state.mode&0o077)||state.uid!==process.getuid())throw Error('Private state required');
 const bytes=await readFile(new URL('./synthetic-course.json',import.meta.url)),receipt=JSON.parse(await readFile(new URL('./deployment/synthetic-fixture-source.json',import.meta.url),'utf8'));if(createHash('sha256').update(bytes).digest('hex')!==receipt.fixtureSHA256)throw Error('Fixture integrity unavailable');const fixture=JSON.parse(bytes);
 if(c.useRetainedSearchIdentity===true)c.retainedSearchIdentity=JSON.parse(await readOwnerOnly(join(c.directory,'live-progress-corrected-search.json')));
 const tlsKey=await readOwnerOnly(c.tlsKeyFile),tlsCertificate=await readOwnerOnly(c.tlsCertificateFile);
 const verifyMember=developmentMemberVerifier({publishableKey:c.developmentPublishableKey});
 let fairwayMapperHoleOneHandler=null,fairwayMapperCourseGeometryHandler=null;
 let v3Handlers={};
 // V3 is optional. Its disabled or invalid configuration can only omit V3
 // handlers; it cannot prevent the authenticated V2 service from starting.
 v3Handlers=await prepareOptionalWatchV3Handlers(c.watchV3RuntimeConfigFile);
 const prepareProfileMigration=prepareIndependentProfileMigration??(config=>prepareIndependentEndpointProfileMigration(config,{
  verifyMember,tlsLeafCertificateDER:Buffer.from(tlsCertificate,'utf8')}));
 const memberGolf=await prepareDevelopmentMemberGolfStartup(c,{telemetry:v3Handlers.telemetry,
  tlsLeafCertificateDER:Buffer.from(tlsCertificate,'utf8'),tlsLeafPrivateKey:Buffer.from(tlsKey,'utf8'),
  // Deliberately separate from prepareOwnerCompleteCourseHandlers: the
  // enrollment migration adapter must never inherit the provider permission
  // gate or require /course-once preparation. The production entry point can
  // supply this only from its reviewed Development runtime composition.
  prepareIndependentProfileMigration:prepareProfileMigration,verifyMember,
  prepareMemberCourseAcquisitionV2,
  prepareMemberCourseDiscoveryV2,
  ...(typeof prepareDeviceEnrollmentV3Runtime==='function'?{prepareDeviceEnrollmentV3:(config,context)=>prepareDeviceEnrollmentV3Runtime(config,context)}:{})});
 const discoveryTrust=memberGolf.discoveryTrust??null;
 if(memberGolf.runtime)c.developmentMemberGolfRuntime=memberGolf.runtime;
 let clientCA=memberGolf.clientCA;
 const clientAuth=c.developmentMemberGolfRuntime?.enabled===true||typeof memberGolf.handlers.profileEndpointMigrationHandler==='function';
 const alwaysAvailableService=c.developmentMemberGolfRuntime?.schemaVersion===DEFAULT_MEMBER_COURSE_SERVICE.schemaVersion&&
  c.developmentMemberGolfRuntime.environment==='development'&&c.developmentMemberGolfRuntime.serviceAvailable===true;
 if(clientAuth&&!alwaysAvailableService&&(typeof clientCA!=='string'||clientCA.length===0))throw Error('DEVELOPMENT_MEMBER_GOLF_CLIENT_CA_REQUIRED');
 // Dynamic FairwayMapper identity resolution verifies the same member-bound
 // signed discovery receipt used by course acquisition. Mount after the
 // enrollment authority has supplied its CA so new course requests cannot
 // substitute a client-asserted name or OSM identity. The legacy directory
 // route remains available when that independent signing trust is absent.
 try{
  if(typeof c.fairwayMapperApiKeyFile==='string'){
   fairwayMapperCourseGeometryHandler=(await prepareDevelopmentFairwayMapperGeometry(c,{verifyMember,discoveryTrust})).handler;
   fairwayMapperHoleOneHandler=fairwayMapperCourseGeometryHandler;
  }
 }catch{/* Missing FairwayMapper credentials/cache/trust closes only geometry routes. */}
 // Member-golf startup supplies only its explicitly prepared routes. Keep the
 // independently configured V3 handlers when a sibling course handler is
 // unavailable; a generic 503 fallback must never shadow a ready handler.
 const gateway=createDevelopmentGateway(c,{fixture,verifyMember,...memberGolf.handlers,...v3Handlers,fairwayMapperHoleOneHandler,fairwayMapperCourseGeometryHandler,memberCourseReadiness:memberGolf.handlerReadiness});
 // Ask for a client certificate only in the explicitly owner-approved
 // Development route mode. Keep the public service TLS usable for unrelated
 // routes; each member route still requires socket.authorized and exact device
 // certificate/enrollment binding in its handler.
 const tls={key:tlsKey,cert:tlsCertificate,minVersion:'TLSv1.2',
  ...stableMemberClientTLSOptions(c.developmentMemberGolfRuntime,clientCA)};
 if(c.developmentMemberGolfRuntime?.enabled!==true&&typeof memberGolf.handlers.profileEndpointMigrationHandler==='function'&&typeof clientCA==='string'){
  // The profile-only route requests a client certificate against the CA
  // supplied by its independent trusted adapter. TLS does not reject unrelated
  // public routes; the migration handler itself requires an authorized peer
  // and exact enrolled-certificate match.
  const ca=new X509Certificate(clientCA);
  if(!ca.ca||Date.parse(ca.validFrom)>Date.now()||Date.parse(ca.validTo)<=Date.now())throw Error('PROFILE_ENDPOINT_MIGRATION_CLIENT_CA_INVALID');
  tls.requestCert=true;tls.rejectUnauthorized=false;tls.ca=clientCA;
 }
 const server=createServer(tls,gateway);
 if(typeof v3Handlers.telemetry?.attachTLS==='function')await v3Handlers.telemetry.attachTLS(server);
 server.requestTimeout=35000;server.headersTimeout=10000;server.maxRequestsPerSocket=1;await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(c.port,c.listenHost,resolve);});
 if(c.primeApprovedSearchOnStart===true){const records=await readOwnerOnly(join(c.directory,'live-device-acceptance.json'));const accepted=JSON.parse(records);if(accepted.ownerPhysicalAcceptance!==true||accepted.enrollmentVerified!==true)throw Error('Owner device acceptance required');void gateway.primeLive().catch(()=>{});}
 const stop=()=>{server.close();server.closeAllConnections();};process.once('SIGTERM',stop);process.once('SIGINT',stop);return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){if(process.argv[2]!=='--start-owner-approved-development-gateway')process.exitCode=1;else try{await startDevelopmentGateway(process.argv[3]);}catch{process.stderr.write('Development gateway unavailable; details withheld.\n');process.exitCode=1;}}
