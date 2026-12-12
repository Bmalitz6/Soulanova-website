// Owner-local READ-ONLY mode on existing TLS8449. Does not import the STRACKA adapter.
// Independent of expired paid grants. Holds only signed permission/status metadata, never course data.
import {createServer} from 'node:https';import {X509Certificate,createHash} from 'node:crypto';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {networkInterfaces} from 'node:os';
import {createScorecardWatchV2Issuer,SCORECARD_WATCH_V2_ROUTE,SCORECARD_WATCH_V2_CHALLENGE_ROUTE} from './scorecard-watch-v2-issuer.mjs';
import {createScorecardWatchV2Round18Issuer,SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE,SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE} from './scorecard-watch-v2-round18-issuer.mjs';
import {createScorecardChallengeStore} from './scorecard-watch-v2-challenges.mjs';import {createScorecardWatchV2RpcCallbacks} from './scorecard-watch-v2-rpc.mjs';
import {privateRead,privateIPv4} from './issue-synthetic-device.mjs';import {verifySignedMetadata,DEVELOPMENT_V2_AUTHORITY_DIRECTORY} from './development-enrollment-v2.mjs';import {deviceEnrollmentCurrent} from './device-revocation-v2.mjs';import {verifyDeviceCachePermission} from './course-device-cache-authority.mjs';import {createDeviceCacheAccessHandler,validateDeviceCacheAccountState} from './course-device-cache-access.mjs';import {createSupabaseVerifier} from './owner-member-binding.mjs';import {loadDevelopmentPublicKey} from './serve-synthetic-phone.mjs';
import {prepareScorecardWatchDirectV3Route,SCORECARD_WATCH_DIRECT_V3_ROUTE} from './scorecard-watch-direct-v3-runtime.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function validateConfiguredListenHost(host,interfaces=networkInterfaces()){
 if(!privateIPv4(host))throw Error('CACHE_ACCESS_REVIEWED_CONFIG_REQUIRED');
 const addresses=Object.values(interfaces??{}).flat();
 if(!addresses.some(value=>value?.family==='IPv4'&&value.address===host))throw Error('CACHE_ACCESS_LISTEN_HOST_NOT_LOCAL');
 return true;
}
export function safeStartupFailureCode(error){
 const message=typeof error?.message==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(error.message)?error.message:null;
 const code=typeof error?.code==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(error.code)?error.code:null;
 return message??code??'CACHE_ACCESS_STARTUP_FAILED';
}
export function validateWatchDirectV3OnlyMode(config,{forServe=false}={}){
 if(config?.watchDirectV3Only!==true)return false;
 const v3=config.scorecardWatchDirectV3??{};
 if(config.derivedWatchIssuer?.enabled===true||config.scorecardWatchV2?.enabled===true||config.scorecardWatchV2?.ownerApproved===true)throw Error('WATCH_V3_ONLY_LEGACY_ISSUER_MUST_BE_DISABLED');
 if(forServe&&(v3.enabled!==true||v3.ownerApproved!==true))throw Error('WATCH_V3_ONLY_LISTENER_ACTIVATION_REQUIRED');
 return true;
}
/** Isolated Development mode for the phone's cache-access proof endpoint.
 * It cannot mount any Watch issuer or course acquisition route. */
export function validateCourseCacheAccessOnlyMode(config){
 if(config?.courseCacheAccessOnly!==true)return false;
 const v3=config.scorecardWatchDirectV3??{};
 if(config.watchDirectV3Only===true||v3.enabled===true||v3.ownerApproved===true||
    config.derivedWatchIssuer?.enabled===true||config.scorecardWatchV2?.enabled===true||
    config.scorecardWatchV2?.ownerApproved===true||config.scorecardWatchV2Round18?.enabled===true)
  throw Error('CACHE_ACCESS_ONLY_WATCH_ROUTES_MUST_BE_CLOSED');
 return true;
}
export function createCourseCacheAccessOnlyRouter(cacheAccessHandler){
 if(typeof cacheAccessHandler!=='function')throw Error('CACHE_ACCESS_HANDLER_REQUIRED');
 return (req,res)=>{
  if(req.method==='POST'&&req.url==='/session5/course-cache-access')return cacheAccessHandler(req,res);
  res.writeHead(404,{'Cache-Control':'private, no-store, max-age=0'});res.end();
 };
}
export async function prepareDeviceCacheCourseSlots(config,{ca,profile,now=Date.now(),readPrivate=privateRead,dynamicEnrollment=false}={}){
 const v3Only=validateWatchDirectV3OnlyMode(config),slots=new Map();
 for(const c of config.courses??[]){
  if(!/^[-A-Za-z0-9_:]{1,150}$/.test(c.publicId||'')||slots.has(c.publicId)||
     (c.permissionPath!==undefined&&!c.permissionPath?.startsWith('/'))||
     (c.permissionPath===undefined&&c.dynamicInitialPermission!==true)||
     (!dynamicEnrollment&&!v3Only&&!c.accountStatePath?.startsWith('/')))throw Error('CACHE_ACCESS_COURSE_METADATA_REQUIRED');
  const signedPermission=c.permissionPath?JSON.parse(await readPrivate(c.permissionPath)):null;
  const p=signedPermission?verifyDeviceCachePermission(signedPermission,ca.raw):null;
  if(p&&(p.publicId!==c.publicId||(!dynamicEnrollment&&(p.memberScope!==profile.memberScope||p.installationScope!==profile.installationScope))))throw Error('CACHE_ACCESS_MEMBER_BINDING');
  if(!dynamicEnrollment&&!v3Only){const state=JSON.parse(await readPrivate(c.accountStatePath));validateDeviceCacheAccountState(state,{publicId:c.publicId,memberScope:profile.memberScope,installationScope:profile.installationScope,now});}
  slots.set(c.publicId,{...c,...(signedPermission?{signedPermission}:{}),clientCertificateSHA256:dynamicEnrollment?null:profile.clientCertificateSHA256});
 }
 return slots;
}
export async function prepareDeviceCacheAccessRuntime(config,{now=Date.now(),readPrivate=privateRead,verifyEnrollment=deviceEnrollmentCurrent,getNetworkInterfaces=networkInterfaces,resolveActiveEnrollment=null}={}){
 const dynamicEnrollment=typeof resolveActiveEnrollment==='function';
 if(config?.schemaVersion!=='soulgolf.device-course-cache-access-server.v1'||config.ownerCacheImplementationApproved!==true||!privateIPv4(config.listenHost)||config.listenPort!==8449||!config.enrollmentDirectory?.startsWith('/')||!Array.isArray(config.courses)||(!dynamicEnrollment&&config.courses.length<1))throw Error('CACHE_ACCESS_REVIEWED_CONFIG_REQUIRED');
 validateConfiguredListenHost(config.listenHost,getNetworkInterfaces());
 const d=config.enrollmentDirectory,packet=JSON.parse(await readPrivate(join(d,'device-provisioning-v2.candidate.json'))),ca=new X509Certificate(await readPrivate(join(d,'ca.crt'))),profile=verifySignedMetadata(packet.signedProfile,ca.raw,16384),server=new X509Certificate(await readPrivate(join(d,'server.crt'))),client=new X509Certificate(await readPrivate(join(d,'client.crt')));
 if(JSON.stringify(profile)!==JSON.stringify(packet.profile)||sha(ca.raw)!==sha(Buffer.from(profile.caDERBase64,'base64'))||
    !server.verify(ca.publicKey)||!server.checkIP(config.listenHost)||sha(server.raw)!==profile.serverCertificateSHA256||
    Date.parse(ca.validFrom)>now||Date.parse(ca.validTo)<=now||Date.parse(server.validFrom)>now||Date.parse(server.validTo)<=now||
    (!dynamicEnrollment&&(!client.verify(ca.publicKey)||sha(client.raw)!==profile.clientCertificateSHA256||Date.parse(client.validFrom)>now||Date.parse(client.validTo)<=now||!await verifyEnrollment(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,profile,now))))throw Error('CACHE_ACCESS_CURRENT_ENROLLMENT_REQUIRED');
 const slots=await prepareDeviceCacheCourseSlots(config,{ca,profile,now,readPrivate,dynamicEnrollment}),permissionsByDigest=new Map();
 const registerPermission=({publicId,signedPermission,clientCertificateSHA256=profile.clientCertificateSHA256,coursePolicySHA256,associationSourceSHA256,nativeIntegrationCommit}={})=>{
  const p=verifyDeviceCachePermission(signedPermission,ca.raw),issuedAt=Date.now();
  // Dynamic enrollment has no course allowlist. A slot exists only after the
  // trusted issuer registers a signed, request-bound permission for this ID.
  const slot=slots.get(publicId);
  const courseSlotAllowed=!!slot||dynamicEnrollment&&/^[-A-Za-z0-9_:]{1,150}$/.test(publicId||'');
  if(!courseSlotAllowed||p.publicId!==publicId||(!dynamicEnrollment&&(p.memberScope!==profile.memberScope||p.installationScope!==profile.installationScope))||p.watchTransfer!==false||
     p.acquisitionPolicySHA256!==coursePolicySHA256||p.associationSourceSHA256!==associationSourceSHA256||p.nativeIntegrationCommit!==nativeIntegrationCommit||
   (!dynamicEnrollment&&clientCertificateSHA256!==profile.clientCertificateSHA256)||issuedAt<p.requestNotBefore||issuedAt>=p.requestNotAfter)
   throw Error('CACHE_DYNAMIC_PERMISSION_BINDING_INVALID');
  const digest=sha(Buffer.from(signedPermission.payloadBase64,'base64'));
  for(const [key,value] of permissionsByDigest)if(value.expiresAt<=issuedAt)permissionsByDigest.delete(key);
  if(!permissionsByDigest.has(digest)&&permissionsByDigest.size>=32)throw Error('CACHE_DYNAMIC_PERMISSION_REGISTRY_FULL');
  if(!slot)slots.set(publicId,{publicId,dynamicInitialPermission:true,clientCertificateSHA256:null});
  permissionsByDigest.set(digest,{publicId,signedPermission,clientCertificateSHA256,expiresAt:p.requestNotAfter});
  return digest;
 };
 const resolvePermission=({publicId,permissionSHA256,clientCertificateSHA256}={})=>{
  const dynamic=typeof permissionSHA256==='string'?permissionsByDigest.get(permissionSHA256):null;
  if(dynamic&&dynamic.publicId===publicId&&dynamic.expiresAt>Date.now()&&dynamic.clientCertificateSHA256===clientCertificateSHA256)return dynamic;
  const slot=slots.get(publicId);
  if(slot?.signedPermission&&(!permissionSHA256||sha(Buffer.from(slot.signedPermission.payloadBase64,'base64'))===permissionSHA256)&&
    (dynamicEnrollment||slot.clientCertificateSHA256===clientCertificateSHA256))return slot;
  return null;
 };
 return {profile,ca,slots,permissionsByDigest,registerPermission,resolvePermission,tlsDirectory:d,listenHost:config.listenHost,
  trustedEnrollmentResolver:dynamicEnrollment?resolveActiveEnrollment:null,
  listenUntil:Math.min(dynamicEnrollment?Number.MAX_SAFE_INTEGER:profile.enrollmentExpiresAt,...[ca,server,...(dynamicEnrollment?[]:[client])].map(c=>Date.parse(c.validTo))),providerRequests:0,paidRequestsAuthorized:0};
}
export async function createDeviceCacheAccessRuntimeHandler(r,{resolveActiveEnrollment=r.trustedEnrollmentResolver??null,publicAnonKey=null}={}){
 const memberVerificationKey=typeof publicAnonKey==='string'&&publicAnonKey.length>0?publicAnonKey:await loadDevelopmentPublicKey();
 return createDeviceCacheAccessHandler({pinnedCA:r.ca.raw,
  resolvePermission:async input=>r.resolvePermission?.(input)??r.slots.get(input?.publicId),
  verifyMember:createSupabaseVerifier({publicAnonKey:memberVerificationKey}),
  verifyDevice:async(permission,req,user,current)=>{
   const peer=req?.socket?.getPeerCertificate?.()?.raw;if(!Buffer.isBuffer(peer))return false;
   if(typeof resolveActiveEnrollment==='function'){
    return !!current&&current.memberScope===user?.id&&current.memberScope===permission.memberScope&&
     current.installationScope===permission.installationScope&&current.clientCertificateSHA256===sha(peer)&&current.validUntil>Date.now();
   }
   return sha(peer)===r.profile.clientCertificateSHA256&&await deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,r.profile);
  },
  getAccountState:async({publicId,memberScope,installationScope,activeEnrollment})=>{
   if(typeof resolveActiveEnrollment==='function')return await resolveActiveEnrollment.loadCacheAccessState?.({enrollment:activeEnrollment,publicId})??null;
   const slot=r.slots.get(publicId);return slot?.accountStatePath?JSON.parse(await privateRead(slot.accountStatePath)):null;
  },
  // Candidate-bound service-only preparation may use the existing issuer key
  // under its protected configured path. Legacy enrollment runtime continues
  // to resolve ca.key from its TLS directory.
  signingKeyProvider:()=>privateRead(r.signingKeyFile??join(r.tlsDirectory,'ca.key')),resolveActiveEnrollment});
}
async function prepareScorecardWatchV2(config,r){
 const c=config.scorecardWatchV2??{};if(c.enabled!==true||c.ownerApproved!==true)return createScorecardWatchV2Issuer();
 if(!c.contextAdapterModulePath?.startsWith('/')||!c.adapterCredentialsPath?.startsWith('/'))return createScorecardWatchV2Issuer({enabled:true});
 const mod=await import(pathToFileURL(resolve(c.contextAdapterModulePath)).href),credentials=JSON.parse((await privateRead(c.adapterCredentialsPath)).toString('utf8'));
 if(typeof mod.createSoulGolfWatchV2ContextAdapters!=='function'||typeof mod.assertCurrentWatchV2Context!=='function'||typeof mod.validateVerifiedWatchV2SourceSnapshots!=='function'||typeof mod.verifyWatchV2PhoneProof!=='function')return createScorecardWatchV2Issuer({enabled:true});
 const contextAdapters=mod.createSoulGolfWatchV2ContextAdapters({supabaseUrl:credentials.supabaseUrl,publishableKey:credentials.publishableKey,secretKey:credentials.secretKey});
 const rpc=createScorecardWatchV2RpcCallbacks({secretKey:credentials.secretKey}),challengeStore=createScorecardChallengeStore(rpc);
 const resolveTrustedSource=createVerifiedScorecardWatchV2SourceResolver({pinnedCA:r.ca.raw,contextAdapters,validateSourceSnapshots:mod.validateVerifiedWatchV2SourceSnapshots});
 return createScorecardWatchV2Issuer({enabled:true,contextAdapters,resolveTrustedSource,validateSourceSnapshots:mod.validateVerifiedWatchV2SourceSnapshots,
  assertCurrentContext:mod.assertCurrentWatchV2Context,verifyPhoneProof:mod.verifyWatchV2PhoneProof,verifyDevice:()=>deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,r.profile),
  challengeStore,signingKeyProvider:()=>privateRead(join(r.tlsDirectory,'ca.key'))});
}
async function prepareScorecardWatchV2Round18(config,r){
 // The old round18 protocol submits licensed hole rows to this server and
 // returns them in a signed response. STRACKA's 2026-11-25 clarification
 // permits direct iPhone-cache-to-paired-Watch sharing without storing the
 // data elsewhere. Keep this relay-shaped protocol disabled even if stale
 // config contains opt-in flags; enable only a metadata-only V3 issuer.
 void config; void r;
 return createScorecardWatchV2Round18Issuer();
}
export async function serveDeviceCacheAccess(config){
 const accessOnly=validateCourseCacheAccessOnlyMode(config);
 if(accessOnly){
  const r=await prepareDeviceCacheAccessRuntime(config),handler=await createDeviceCacheAccessRuntimeHandler(r),tls={};
  for(const [k,f]of [['key','server.key'],['cert','server.crt'],['ca','ca.crt']])tls[k]=await privateRead(join(r.tlsDirectory,f));
  const route=createCourseCacheAccessOnlyRouter((req,res)=>handler(req,res).catch(()=>res.destroy()));
  const server=createServer({...tls,minVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:true,maxHeaderSize:32768},route);server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
  let timer;const stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections();for(const b of Object.values(tls))b.fill(0);};
  timer=setTimeout(stop,Math.max(1,Math.min(2147000000,r.listenUntil-Date.now())));timer.unref();server.once('error',stop);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8449,r.listenHost,resolve);});return {server,stop,mode:'course-cache-access-only'};
 }
 const v3Only=validateWatchDirectV3OnlyMode(config,{forServe:true});
 const r=await prepareDeviceCacheAccessRuntime(config);
 let handler=null,watchIssuer=null,derivedWatchIssuerRoute=null;
 if(!v3Only){
  // Keep the legacy derived-Watch issuer optional at module-load time. The
  // stable course-acquisition gateway imports this module for its phone-only
  // cache handler and must not require the separate, owner-local Watch package.
  const [{prepareDeviceCacheDerivedWatchIssuer},{DERIVED_WATCH_ISSUER_ROUTE}]=await Promise.all([
   import('./prepare-derived-watch-issuer-runtime.mjs'),import('./derived-watch-issuer.mjs')
  ]);
  derivedWatchIssuerRoute=DERIVED_WATCH_ISSUER_ROUTE;
  handler=await createDeviceCacheAccessRuntimeHandler(r);
  watchIssuer=await prepareDeviceCacheDerivedWatchIssuer(config.derivedWatchIssuer,r);
 }
 if(v3Only){
  const scorecardV3=await prepareScorecardWatchDirectV3Route(config,r);
  const {preflightScorecardWatchDirectV3Route}=await import('./scorecard-watch-direct-v3-runtime.mjs');
  await preflightScorecardWatchDirectV3Route(config,r,{checkStartupAuthority:true});
  const tls={};for(const [k,f]of [['key','server.key'],['cert','server.crt'],['ca','ca.crt']])tls[k]=await privateRead(join(r.tlsDirectory,f));
  const server=createServer({...tls,minVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:true,maxHeaderSize:32768},(req,res)=>{
   if(req.url===SCORECARD_WATCH_DIRECT_V3_ROUTE){scorecardV3(req,res).catch(()=>res.destroy());return;}
   res.writeHead(404,{'Cache-Control':'private, no-store, max-age=0'});res.end();
  });server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
  let timer;const stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections();for(const b of Object.values(tls))b.fill(0);};
  timer=setTimeout(stop,Math.max(1,Math.min(2147000000,r.listenUntil-Date.now())));timer.unref();server.once('error',stop);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8449,r.listenHost,resolve);});return {server,stop};
 }
 const scorecardV2=await prepareScorecardWatchV2(config,r);
 const scorecardRound18=await prepareScorecardWatchV2Round18(config,r);
 const scorecardV3=await prepareScorecardWatchDirectV3Route(config,r);
 const tls={};for(const [k,f]of [['key','server.key'],['cert','server.crt'],['ca','ca.crt']])tls[k]=await privateRead(join(r.tlsDirectory,f));const server=createServer({...tls,minVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:true,maxHeaderSize:32768},(req,res)=>(req.url===SCORECARD_WATCH_DIRECT_V3_ROUTE?scorecardV3(req,res):req.url===derivedWatchIssuerRoute?watchIssuer(req,res):[SCORECARD_WATCH_V2_ROUTE,SCORECARD_WATCH_V2_CHALLENGE_ROUTE].includes(req.url)?scorecardV2(req,res):[SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE,SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE].includes(req.url)?scorecardRound18(req,res):handler(req,res)).catch(()=>res.destroy()));server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 let timer;const stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections();for(const b of Object.values(tls))b.fill(0);};timer=setTimeout(stop,Math.max(1,Math.min(2147000000,r.listenUntil-Date.now())));timer.unref();server.once('error',stop);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8449,r.listenHost,resolve);});return {server,stop};
}
async function main(){const [action,flag,path]=process.argv.slice(2);if(!['--check','--serve'].includes(action)||flag!=='--config'||!path)throw Error('USAGE');const c=JSON.parse(await privateRead(path));if(action==='--check'){const accessOnly=validateCourseCacheAccessOnlyMode(c),r=await prepareDeviceCacheAccessRuntime(c);let v3Authority=null;if(validateWatchDirectV3OnlyMode(c)){const {preflightScorecardWatchDirectV3Route}=await import('./scorecard-watch-direct-v3-runtime.mjs');v3Authority=await preflightScorecardWatchDirectV3Route(c,r,{checkStartupAuthority:true});}console.log(JSON.stringify({ready:true,courses:r.slots.size,providerRequests:0,paidRequestsAuthorized:0,databaseAuthorityChecks:v3Authority?.databaseAuthorityChecks??0,listenerStarted:false,mode:accessOnly?'course-cache-access-only':v3Authority?'watch-v3-only':'combined',courseCacheAccessRoute:accessOnly?'/session5/course-cache-access':null,watchRoutesMounted:accessOnly?false:true,watchDirectV3Enabled:c.scorecardWatchDirectV3?.enabled===true&&c.scorecardWatchDirectV3?.ownerApproved===true,v3AdaptersReady:!!v3Authority,providerStatusCheck:v3Authority?.startupAuthority??'not-configured'}));return;}if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('OWNER_TERMINAL_REQUIRED');const r=await serveDeviceCacheAccess(c);process.once('SIGINT',r.stop);process.once('SIGTERM',r.stop);console.log(r.mode==='course-cache-access-only'?'Development course-cache access-only listener ready on existing8449; Watch authorization routes are not mounted.':'Device-cache access ready on existing8449; Watch direct-cache V3 remains disabled unless its separately reviewed private Development configuration is present.');}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(`Stopped: ${safeStartupFailureCode(error)}. No course request.`);process.exitCode=1;});
