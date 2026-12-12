// Additive full-detail streaming factory; inert until reviewed configuration mounts it.
// All response sections forwarded intact to native RAM; no diagnostic-only fetch or payload storage.
import {open,lstat,unlink} from 'node:fs/promises';import {constants} from 'node:fs';import {join} from 'node:path';import {Readable} from 'node:stream';import {pipeline} from 'node:stream/promises';
import {NO_STORE} from './transient-gps-delivery.mjs';import {COMPLETE_COURSE_ROUTE as COURSE_ROUTE,COMPLETE_COURSE_STATUS_ROUTE as COURSE_STATUS_ROUTE,completeCoursePolicyFailures as policyFailures,courseHostGrant,sha256} from './complete-course-policy.mjs';
import {verifyRequestTimeCoursePermission} from './request-time-course-permission.mjs';
export const MOBILE_COURSE_ONCE_ROUTE='/course-once';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
async function save(path,value){const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(value)+'\n');await f.sync();}finally{await f.close();}}
async function privateDir(dir){const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('PRIVATE_BATCH_LEDGER_REQUIRED');}
async function audit(dir,value){let f;try{f=await open(join(dir,'status-diagnostics.jsonl'),constants.O_WRONLY|constants.O_CREAT|constants.O_APPEND|constants.O_NOFOLLOW,0o600);const s=await f.stat();if(!s.isFile()||(s.mode&0o077)||s.size>64000)return;await f.writeFile(JSON.stringify(value)+'\n');}catch{}finally{await f?.close();}}
// Only debounce repeated unique selections briefly. A six-hour lease could
// strand a member after a cache write/read failure even though no usable local
// course data exists. requestId remains permanently idempotent; unresolved
// provider dispatches keep this short rate-limit window and are never retried.
const DEVELOPMENT_COURSE_COOLDOWN_MS=60_000;
const acquisitionQueues=new Map();
async function serialized(key,fn){
 const previous=acquisitionQueues.get(key)??Promise.resolve();let release;
 const next=new Promise(resolve=>{release=resolve;});acquisitionQueues.set(key,next);
 await previous;try{return await fn();}finally{release();if(acquisitionQueues.get(key)===next)acquisitionQueues.delete(key);}
}
function acquisitionLedgerPaths(dir,publicId,memberScope,requestId){
 const memberSHA256=sha256(Buffer.from(memberScope,'utf8'));
 const requestSHA256=sha256(Buffer.from(requestId,'utf8'));
 const prefix=`${publicId}.${memberSHA256}`;
 return {memberSHA256,requestSHA256,cooldownPath:join(dir,`${prefix}.cooldown.json`),
  attemptPath:join(dir,`${prefix}.${requestSHA256}.attempt.json`),
  dispatchPath:join(dir,`${prefix}.${requestSHA256}.dispatch.json`),
  resultPath:join(dir,`${prefix}.${requestSHA256}.result.json`)};
}
async function readPrivateJSON(path){
 try{const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const s=await f.stat();if(!s.isFile()||(s.mode&0o077))throw Error('PRIVATE_LEDGER_FILE_REQUIRED');return JSON.parse(await f.readFile('utf8'));}finally{await f.close();}}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function reserveDevelopmentAcquisition({dir,publicId,memberScope,requestId,coursePolicySHA256,expectedCredits,now}){
 const paths=acquisitionLedgerPaths(dir,publicId,memberScope,requestId),lockKey=paths.cooldownPath;
 return serialized(lockKey,async()=>{
  if(await readPrivateJSON(paths.attemptPath))return {status:'duplicate',paths};
  let cooldown=await readPrivateJSON(paths.cooldownPath);
  if(cooldown&&(!Number.isSafeInteger(cooldown.cooldownUntil)||cooldown.cooldownUntil>now))return {status:'rate-limited',paths};
  if(cooldown){await (await import('node:fs/promises')).unlink(paths.cooldownPath);}
  const record={schemaVersion:'soulgolf.development-course-acquisition-ledger.v1',reservedAt:now,
   cooldownUntil:now+DEVELOPMENT_COURSE_COOLDOWN_MS,publicId,memberScopeSHA256:paths.memberSHA256,
   requestIdSHA256:paths.requestSHA256,coursePolicySHA256,expectedCredits,maximumCredits:3,
   maximumRequests:1,state:'reserved-before-provider-auth-no-retry'};
  try{await save(paths.cooldownPath,record);}catch(e){if(e.code==='EEXIST')return {status:'rate-limited',paths};throw e;}
  try{await save(paths.attemptPath,record);}catch(e){if(e.code==='EEXIST')return {status:'duplicate',paths};throw e;}
  return {status:'reserved',paths,cooldownUntil:record.cooldownUntil};
 });
}
async function releaseUndispatchedCooldown(paths){
 await serialized(paths.cooldownPath,async()=>{
  const current=await readPrivateJSON(paths.cooldownPath);
  // A slow completed request must not unlink a later request's reservation.
  if(current?.requestIdSHA256===paths.requestSHA256)await unlink(paths.cooldownPath);
 });
}
export function createCompleteCourseHandler({review,ledgerDir,additionalReviews=[],liveDispatchEnabled=false,createAdapter,createServices,deviceCurrent,
 resolveActiveEnrollment=null,reviewedPublicKeyX963SHA256=null,createCacheAcquisition=null,prepareInitialCachePermission=null,
 issueRequestTimeCoursePermission=null,requestPermissionCA=null,resolveRequestReview=null,
 providerPermissionGate=async()=>true,now=Date.now,monotonicNow=()=>performance.now()}){
 const requestTime=typeof resolveRequestReview==='function',scoped=requestTime?[]:[{review,ledgerDir},...additionalReviews];
 if(scoped.length>2||(!requestTime&&!scoped.length)||![createAdapter,createServices,deviceCurrent].every(f=>typeof f==='function')||
    (requestTime&&(typeof resolveActiveEnrollment!=='function'||typeof ledgerDir!=='string'))||
    scoped.some(x=>x.review&&(policyFailures(x.review.policy,now()).length||!/^[a-f0-9]{64}$/.test(x.review.coursePolicySHA256)||typeof x.ledgerDir!=='string')))
  throw Error('REVIEWED_COMPLETE_COURSE_DEPENDENCIES_REQUIRED');
 const first=review?.policy,ids=new Set(),dirs=new Set();
 if(!requestTime)for(const x of scoped){const p=x.review.policy;if(ids.has(p.publicId)||dirs.has(x.ledgerDir)||p.binding.memberScope!==first.binding.memberScope||p.binding.installationScope!==first.binding.installationScope||p.enrollmentId!==first.enrollmentId||p.clientCertificateSHA256!==first.clientCertificateSHA256||p.stableProfileSHA256!==first.stableProfileSHA256)throw Error('DISTINCT_BOUND_COURSE_SCOPES_REQUIRED');ids.add(p.publicId);dirs.add(x.ledgerDir);}
 const entries=new Map(scoped.map(({review:r,ledgerDir:dir})=>[r.policy.publicId,{...r,ledgerDir:dir,grant:courseHostGrant(r.policy),
  services:typeof resolveActiveEnrollment==='function'?null:createServices(courseHostGrant(r.policy))}]));
 return async(req,res)=>{
  const statusRoute=req.url===COURSE_STATUS_ROUTE;let entry,requestLedgerDir,binding,unsubscribe,controller,timer,adapter,upstream,reserved=false,dispatchIntent=false,receipt,bytes=0,statusResponse=null,bufferedBody=null,providerAuthentication=null,services,activeEnrollment=null,resultPath,reservationPaths=null;const started=now(),mono=monotonicNow();
  const send=(code,value={status:'unavailable',retry:false})=>{if(!res.destroyed&&!res.writableEnded&&!res.headersSent){statusResponse=code;res.writeHead(code,{'Content-Type':'application/json',...NO_STORE});res.end(JSON.stringify(value));}};
  const disconnect=()=>{if(!res.writableEnded)controller?.abort();};
  let initialCachePermission=null;
  try{
   const mobileRoute=!statusRoute&&req.url===MOBILE_COURSE_ONCE_ROUTE;
   if(req.method!=='POST'||(!statusRoute&&req.url!==COURSE_ROUTE&&!mobileRoute)){send(404);return;}
   if(!liveDispatchEnabled){send(423);return;}
   const peer=req.socket?.getPeerCertificate?.()?.raw;if(req.socket?.encrypted!==true||req.socket.authorized!==true||!Buffer.isBuffer(peer)||req.headers.origin||req.headers['sec-fetch-mode']){send(403);return;}
   let text='';for await(const chunk of req){text+=chunk.toString('utf8');if(Buffer.byteLength(text)>2048)throw Error('REQUEST_BOUND');}
   let input;try{input=JSON.parse(text);}catch{send(400);return;}finally{text=null;}
   const expectedKeys=statusRoute?'coursePolicySHA256,publicId':mobileRoute?'publicId,requestId':'coursePolicySHA256,initialHoleNumber,publicId,requestId';
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!==expectedKeys){send(400);return;}
   entry=entries.get(input.publicId);
   if(!entry&&requestTime){
    // The requested course selects only a server-reviewed scope. The resolver
    // must bind it to the authenticated member and verified mTLS certificate;
    // request JSON is never used as identity, entitlement, price, or provenance.
    const scopedReview=await resolveRequestReview(req,input.publicId,now());
    if(scopedReview?.review&&typeof scopedReview.ledgerDir==='string'){
     const r=scopedReview.review,p=r.policy;
     if(policyFailures(p,now()).length||p.publicId!==input.publicId||!/^[a-f0-9]{64}$/.test(r.coursePolicySHA256))
      throw Error('REQUEST_TIME_COURSE_SCOPE_INVALID');
     entry={...r,review:r,ledgerDir:scopedReview.ledgerDir,grant:courseHostGrant(p),services:null};
    }
   }
   // The mobile /course-once contract sends only publicId/requestId. Bind its
   // policy digest and initial hole from the protected server-side review slot.
   if(mobileRoute&&entry){input.coursePolicySHA256=entry.coursePolicySHA256;input.initialHoleNumber=1;}
   if(!entry||entry.coursePolicySHA256!==input.coursePolicySHA256||(!statusRoute&&(!id(input.requestId)||input.initialHoleNumber!==1))){send(403);return;}
   requestLedgerDir=entry.ledgerDir;await privateDir(requestLedgerDir);
   const {policy:p}=entry;
   if(typeof resolveActiveEnrollment==='function'){
    activeEnrollment=await resolveActiveEnrollment(req);
    // A refreshed certificate is accepted only when Session 4 proves the same
    // authenticated member, installation, and Secure Enclave key as the
    // signed course review. The peer fingerprint itself is always checked by
    // the resolver against the server-authoritative enrollment row.
    if(!activeEnrollment||activeEnrollment.memberScope!==p.binding.memberScope||
       activeEnrollment.installationScope!==p.binding.installationScope||activeEnrollment.enrollmentId!==p.enrollmentId||
       (!requestTime&&(!/^[a-f0-9]{64}$/.test(reviewedPublicKeyX963SHA256??'')||
       activeEnrollment.publicKeyX963SHA256!==reviewedPublicKeyX963SHA256))){send(403);return;}
   } else if(sha256(peer)!==entry.policy.clientCertificateSHA256){send(403);return;}
   const grant=activeEnrollment?{...entry.grant,enrollmentId:activeEnrollment.enrollmentId,
    clientCertificateSHA256:activeEnrollment.clientCertificateSHA256,
    expiresAt:Math.min(entry.grant.expiresAt,activeEnrollment.validUntil),
    displayUntil:Math.min(entry.grant.displayUntil,activeEnrollment.validUntil)}:entry.grant;
   const currentEnrollment=async()=>{
    if(typeof resolveActiveEnrollment!=='function')return await deviceCurrent(grant,now());
    const fresh=await resolveActiveEnrollment(req);
    return !!fresh&&fresh.memberScope===activeEnrollment.memberScope&&fresh.installationScope===activeEnrollment.installationScope&&
     fresh.clientCertificateSHA256===activeEnrollment.clientCertificateSHA256&&fresh.publicKeyX963SHA256===activeEnrollment.publicKeyX963SHA256&&
     fresh.enrollmentId===activeEnrollment.enrollmentId&&fresh.entitlementRevision===activeEnrollment.entitlementRevision&&
     fresh.providerUpdateRevision===activeEnrollment.providerUpdateRevision&&fresh.entitlementUntil===activeEnrollment.entitlementUntil&&
     fresh.validUntil>now()&&fresh.entitlementUntil>now();
   };
   services=typeof resolveActiveEnrollment==='function'?createServices(grant,currentEnrollment):entry.services;
   if(policyFailures(p,now()).length||!await currentEnrollment()){send(403);return;}
   binding=await services.authorize(req,{publicId:p.publicId,grantId:grant.grantId,selection:undefined});
   if(binding?.authorized!==true||binding.memberScope!==p.binding.memberScope||binding.installationScope!==p.binding.installationScope||binding.grantId!==p.binding.grantScope||!Number.isSafeInteger(binding.expiresAt)||binding.expiresAt<=now()||!await services.isCurrent(binding)||!await currentEnrollment()){send(403);return;}
   const until=Math.min(p.displayUntil,p.expiresAt,p.licenseUntil,p.hostUntil,p.enrollmentExpiresAt,binding.expiresAt,activeEnrollment?.validUntil??Number.MAX_SAFE_INTEGER,activeEnrollment?.entitlementUntil??Number.MAX_SAFE_INTEGER);
   const ledgerPaths=acquisitionLedgerPaths(requestLedgerDir,p.publicId,binding.memberScope,input.requestId??'status');
   if(statusRoute){const cooldown=await readPrivateJSON(ledgerPaths.cooldownPath),checkedAt=now(),validUntil=Math.min(checkedAt+30000,until);if(validUntil<=checkedAt){send(403);return;}send(200,{schemaVersion:'soulgolf.complete-course-enrollment-status.v1',deliveryReady:!cooldown||cooldown.cooldownUntil<=checkedAt,publicId:p.publicId,coursePolicySHA256:entry.coursePolicySHA256,enrollmentId:p.enrollmentId,sessionId:p.sessionId,active:true,checkedAt,validUntil,clientCertificateSHA256:p.clientCertificateSHA256,binding:{...p.binding}});return;}
   // Bind the already-reviewed course/source/spend scope to this authenticated
   // member, enrolled phone certificate, current entitlement and request ID.
   // The short-lived signed result is distinct from the cache permission and
   // cannot authorize Watch transfer.
   if(typeof issueRequestTimeCoursePermission!=='function'||!Buffer.isBuffer(requestPermissionCA)||!activeEnrollment){
    send(423,{status:'request-time-course-permission-unavailable',retry:false});return;
   }
   let signedCoursePermission,coursePermissionPayload;
   try{
    const issued=await issueRequestTimeCoursePermission({coursePolicy:p,coursePolicySHA256:entry.coursePolicySHA256,
      requestId:input.requestId,binding,activeEnrollment,peerCertificateSHA256:sha256(peer),now:now()});
    signedCoursePermission=issued?.signedPermission;
    coursePermissionPayload=verifyRequestTimeCoursePermission(signedCoursePermission,{pinnedCA:requestPermissionCA,now:now(),expected:{
      publicId:p.publicId,endpoint:p.endpoint,coursePolicySHA256:entry.coursePolicySHA256,requestId:input.requestId,
      memberScope:binding.memberScope,installationScope:binding.installationScope,enrollmentId:activeEnrollment.enrollmentId,
      clientCertificateSHA256:activeEnrollment.clientCertificateSHA256,publicKeyX963SHA256:activeEnrollment.publicKeyX963SHA256,
      entitlementRevision:activeEnrollment.entitlementRevision,providerUpdateRevision:activeEnrollment.providerUpdateRevision,
      sourceClass:p.sourceClass,associationSourceSHA256:p.review.associationSourceSHA256,nativeIntegrationCommit:p.review.nativeIntegrationCommit,
      ownerApprovalEvidenceRef:p.ownerSpendingApproval.evidenceRef,licenseEvidenceRef:p.licenseEvidenceRef,
      maximumRequests:p.maximumRequests,maximumCredits:p.maximumCredits,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:false,
    }});
   }catch{send(423,{status:'request-time-course-permission-unavailable',retry:false});return;}
   // This independent provider authorization check runs before reservation and
   // credential reads. It must not create a different scope from the token.
   try{if(await providerPermissionGate(p,signedCoursePermission,coursePermissionPayload)!==true){send(423,{status:'provider-permission-unavailable',retry:false});return;}}catch{send(423,{status:'provider-permission-unavailable',retry:false});return;}
   // Bootstrap an initial phone-only cache permission from this authenticated,
   // already-reviewed course scope. No cache record/file is read or required.
   // It is minted before dispatch so fetchedAt is inside its signed window.
   if(typeof prepareInitialCachePermission==='function'){
    try{initialCachePermission=await prepareInitialCachePermission({coursePolicy:p,coursePolicySHA256:entry.coursePolicySHA256,courseReview:entry.review??entry,
      enrollmentExpiresAt:p.enrollmentExpiresAt,memberScope:binding.memberScope,installationScope:binding.installationScope,
      activeEnrollment,now:now()});}
    catch{send(503,{status:'initial-course-cache-permission-unavailable',retry:false});return;}
   }
   // Stable course seal in a single reviewed batch directory: process restarts/request IDs do not reset.
   const reservation=await reserveDevelopmentAcquisition({dir:requestLedgerDir,publicId:p.publicId,memberScope:binding.memberScope,
    requestId:input.requestId,coursePolicySHA256:entry.coursePolicySHA256,expectedCredits:p.pricing.accountPriceCredits,now:now()});
   if(reservation.status==='duplicate'){send(409,{status:'duplicate-request',retry:false});return;}
   if(reservation.status==='rate-limited'){send(429,{status:'course-acquisition-rate-limited',retry:false});return;}
   reservationPaths=reservation.paths;const dispatchPath=reservation.paths.dispatchPath;resultPath=reservation.paths.resultPath;
   reserved=true;receipt={schemaVersion:1,publicId:p.publicId,memberScopeSHA256:reservation.paths.memberSHA256,requestIdSHA256:reservation.paths.requestSHA256,coursePolicySHA256:entry.coursePolicySHA256,maximumCredits:3,maximumTotalCredits:null,expectedCredits:p.pricing.accountPriceCredits,actualCreditsConsumed:0,debitStatus:'NOT_DISPATCHED',requestAt:null,httpStatus:null,automaticRetries:0,rawPayloadSaved:false,bytesForwarded:0,outcome:'reserved'};
   controller=new AbortController();timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(30000,until-now())));timer.unref?.();req.once('aborted',disconnect);res.once('close',disconnect);
   unsubscribe=services.subscribeRevocation(binding,()=>controller.abort());if(typeof unsubscribe!=='function')throw Error('CURRENT_REVOCATION_REQUIRED');
   const current=async()=>{if(controller.signal.aborted||req.aborted||res.destroyed||now()<started||now()>=until||monotonicNow()-mono>=Math.min(30000,until-started)||policyFailures(p,now()).length||!await currentEnrollment()||!await services.isCurrent(binding))throw Error('NO_LONGER_CURRENT');};
   await current();adapter=await createAdapter({signedCoursePermission,coursePermissionPayload,requestId:input.requestId,binding,activeEnrollment,courseReview:entry.review??entry});providerAuthentication=await adapter.authenticate();await current();if(!providerAuthentication?.authenticated||!Number.isSafeInteger(providerAuthentication.authenticatedAt)||!Number.isSafeInteger(providerAuthentication.tokenExpiresAt)||!adapter.bearer||!Number.isFinite(adapter.expiresAt)||adapter.expiresAt<=now())throw Error('PROVIDER_AUTH_UNAVAILABLE');
   const endpoint='https://api.golfintelligence.com/courses/getCourseGroupDetail?PublicId='+encodeURIComponent(p.publicId);
   receipt.requestAt=now();await save(dispatchPath,{requestAt:receipt.requestAt,publicId:p.publicId,memberScopeSHA256:reservation.paths.memberSHA256,requestIdSHA256:reservation.paths.requestSHA256,coursePolicySHA256:entry.coursePolicySHA256,expectedCredits:p.pricing.accountPriceCredits,state:'dispatch-intent-no-retry'});dispatchIntent=true;receipt.actualCreditsConsumed=null;receipt.debitStatus='PENDING_UNKNOWN_ASYNCHRONOUS_POSTING';await current();
   upstream=await adapter.fetcher(endpoint,{method:'GET',headers:{Authorization:'Bearer '+adapter.bearer,Accept:'application/json','Cache-Control':'no-cache, no-store',Pragma:'no-cache'},redirect:'error',cache:'no-store',signal:controller.signal});
   receipt.httpStatus=upstream.status;receipt.responseAt=now();for(const k of ['x-request-id','request-id','x-correlation-id','traceparent']){const v=upstream.headers.get(k);if(v&&v.length<=256)receipt[k+'-sha256']=sha256(v);}
   if(!upstream.ok||!/^application\/json\b/i.test(upstream.headers.get('content-type')??'')||Number(upstream.headers.get('content-length'))>8*1024*1024)throw Error('UPSTREAM_UNAVAILABLE');await current();
   const envelope={schemaVersion:'soulgolf.complete-course-delivery.v1',sourceClass:'STRACKA_INTERNAL',publicId:p.publicId,endpoint:p.endpoint,coursePolicySHA256:entry.coursePolicySHA256,binding:{...p.binding},initialHoleNumber:1,fetchedAt:receipt.requestAt,displayUntil:until,contractVersion:'soulgolf.complete-course-contract.v1',associationSourceSHA256:p.review.associationSourceSHA256,nativeIntegrationCommit:p.review.nativeIntegrationCommit,devicePersistence:false,serverPersistence:false};
   const headerBytes=Buffer.from(JSON.stringify(envelope)),header=headerBytes.toString('base64');if(headerBytes.length>6144||header.length>8192)throw Error('ENVELOPE_BOUND');
   const cacheHeaders={};
   if(typeof createCacheAcquisition==='function'){
    const collected=[];let size=0;try{for await(const chunk of upstream.body){await current();size+=chunk.byteLength;if(size>8*1024*1024)throw Error('BODY_BOUND');collected.push(Buffer.from(chunk));}bufferedBody=Buffer.concat(collected);}finally{for(const b of collected)b.fill(0);}
    await current();try{const providerResponseAuthorization={schemaVersion:'soulgolf.provider-course-response-authorization.v1',publicId:p.publicId,coursePolicySHA256:entry.coursePolicySHA256,endpoint:'/courses/getCourseGroupDetail',providerAuthenticationAt:providerAuthentication.authenticatedAt,providerTokenExpiresAt:providerAuthentication.tokenExpiresAt,requestAt:receipt.requestAt,responseAt:receipt.responseAt,httpStatus:receipt.httpStatus};const result=await createCacheAcquisition({rawBytes:bufferedBody,coursePolicy:p,coursePolicySHA256:entry.coursePolicySHA256,fetchedAt:receipt.requestAt,providerResponseAuthorization,initialCachePermission,activeEnrollment,courseReview:entry.review??entry,now:now()});const signed=result?.signedAcquisition??result,value=Buffer.from(JSON.stringify(signed)).toString('base64');if(value.length>8192)throw Error('CACHE_RECEIPT_BOUND');cacheHeaders['X-SoulGolf-Device-Cache-Acquisition']=value;const permission=result?.signedPermission??initialCachePermission;if(permission!==null){const encoded=Buffer.from(JSON.stringify(permission)).toString('base64');if(encoded.length>8192)throw Error('CACHE_PERMISSION_BOUND');cacheHeaders['X-SoulGolf-Device-Cache-Permission']=encoded;}receipt.deviceCacheOutcome='signed-normalized-acquisition';}catch{receipt.deviceCacheOutcome='cache-provenance-unavailable';cacheHeaders['X-SoulGolf-Device-Cache-Status']='unavailable';}
    // An optional cache failure must not discard an otherwise valid paid response or cause a retry.
   }
   const coursePermissionHeader=Buffer.from(JSON.stringify(signedCoursePermission)).toString('base64');if(coursePermissionHeader.length>8192)throw Error('COURSE_PERMISSION_BOUND');
   res.writeHead(200,{'Content-Type':'application/json',...NO_STORE,...cacheHeaders,'X-SoulGolf-Complete-Course-Envelope':header,'X-SoulGolf-Complete-Course-Permission':coursePermissionHeader,'X-SoulGolf-Device-Persistence':'disabled','X-SoulGolf-Fetched-At':String(receipt.requestAt),'X-SoulGolf-Display-Until':String(until)});
   async function* chunks(){const body=bufferedBody?[bufferedBody]:upstream.body;for await(const chunk of body){await current();bytes+=chunk.byteLength;if(bytes>8*1024*1024)throw Error('BODY_BOUND');yield chunk;}await current();}
   await pipeline(Readable.from(chunks()),res,{signal:controller.signal});receipt.outcome='streamed-to-native-not-rendering-acceptance';
  }catch{if(receipt)receipt.outcome=dispatchIntent?'stopped-or-uncertain-no-retry':'stopped-before-dispatch-no-retry';if(res.headersSent)res.destroy();else send(503);}
  finally{
   bufferedBody?.fill(0);clearTimeout(timer);controller?.abort();req.off('aborted',disconnect);res.off('close',disconnect);try{unsubscribe?.();}catch{}if(binding)try{services?.releaseBinding?.(binding);}catch{}
   try{await upstream?.body?.cancel();}catch{}if(adapter){if(typeof adapter.dispose==='function')adapter.dispose();else{adapter.bearer=null;adapter.expiresAt=0;}}
   if(reserved&&receipt){receipt.bytesForwarded=bytes;receipt.finishedAt=now();try{await save(resultPath,receipt);}catch{}
    // No provider dispatch intent means no STRACKA credit can be consumed.
    // Preserve the permanent request-id record, but let a fresh authenticated
    // cache-miss recovery request proceed immediately.
    if(!dispatchIntent&&reservationPaths)try{await releaseUndispatchedCooldown(reservationPaths);}catch{}
   }
   if(statusRoute)await audit(requestLedgerDir??ledgerDir,{at:now(),publicId:entry?.policy.publicId??null,coursePolicySHA256:entry?.coursePolicySHA256??null,httpStatus:statusResponse,outcome:statusResponse===200?'active':'denied'});
  }
 };
}
