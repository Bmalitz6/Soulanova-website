// Authenticated member course acquisition. Supabase authenticates the member;
// the server checks current membership and active STRACKA API entitlement.
// Course bytes exist only in request memory and the HTTPS response stream.
import {createHash,createPrivateKey,sign,X509Certificate} from 'node:crypto';
import {constants} from 'node:fs';
import {mkdir,open,lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readOwnerOnly} from '../soulgolf-delivery/prepare-development-config.mjs';
import {createDevelopmentMemberEntitlementResolver} from '../soulgolf-delivery/device-enrollment-v3-runtime.mjs';
import {verifyMemberCourseDiscoveryReceiptV2} from './member-course-discovery-v2.mjs';

export const MEMBER_COURSE_ACQUISITION_V2_ROUTE='/v2/course-once';
export const MEMBER_COURSE_SOURCE_RECEIPT='soulgolf.course-source-receipt.v1';
export const STRACKA_DEVICE_RETENTION_MS=365*24*60*60_000;
const HOST='https://api.golfintelligence.com';
const AUTH_ENDPOINT=HOST+'/auth/authenticateToken';
const sha=value=>createHash('sha256').update(value).digest('hex');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_ID=/^[A-Za-z0-9_-]{1,150}$/;
const REQUEST_ID=/^[A-Za-z0-9._:-]{1,160}$/;
const noStore={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff'};
const DIAGNOSTIC_CODES=new Set(['COURSE_SERVICE_UNAVAILABLE','STRACKA_CREDENTIALS_UNAVAILABLE','STRACKA_CREDENTIALS_INVALID',
 'STRACKA_AUTH_TRANSPORT_FAILED','STRACKA_AUTH_REJECTED','STRACKA_AUTH_INVALID','STRACKA_COURSE_TRANSPORT_FAILED',
 'STRACKA_COURSE_REJECTED','STRACKA_COURSE_BODY_READ_FAILED','STRACKA_RESPONSE_BOUND','STRACKA_RESPONSE_INVALID',
 'STRACKA_COURSE_ID_MISMATCH','COURSE_RESPONSE_INVALID','COURSE_SOURCE_SIGNER_UNAVAILABLE',
 'COURSE_SOURCE_ECDSA_SIGNER_REQUIRED','COURSE_SOURCE_SIGNER_CERTIFICATE_MISMATCH','COURSE_SOURCE_RECEIPT_SIGN_FAILED',
 'COURSE_LEDGER_WRITE_FAILED','COURSE_IDENTITY_UNVERIFIED']);
function normalizeIdentityText(value){return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function normalizedCourseIdentity(candidate,publicId){
 const locality={...(candidate.city?{city:candidate.city.trim()}:{}),...(candidate.regionCode?{regionCode:candidate.regionCode.trim()}:{}),
  ...(candidate.countryCode?{countryCode:candidate.countryCode.toUpperCase()}:{}),...(candidate.postalCode?{postalCode:candidate.postalCode.trim()}:{})};
 const identity={schemaVersion:'soulgolf.normalized-course-identity.v1',source:'STRACKA_SIGNED_DISCOVERY',providerId:'STRACKA_GI',publicId,
  displayName:candidate.name.trim(),normalizedName:normalizeIdentityText(candidate.name),locality,
  normalizedLocality:Object.fromEntries(Object.entries(locality).map(([key,value])=>[key,normalizeIdentityText(value)]))};
 return{...identity,identitySHA256:sha(Buffer.from(JSON.stringify(identity)))};
}

function validateSourceSigner(signingKey,signerCertificateDER,at=Date.now()){
 if(!Buffer.isBuffer(signingKey)||!Buffer.isBuffer(signerCertificateDER))throw Error('COURSE_SOURCE_SIGNER_UNAVAILABLE');
 const cert=new X509Certificate(signerCertificateDER),key=signingKey.type==='private'?signingKey:createPrivateKey(signingKey);
 if(key.asymmetricKeyType!=='ec'||cert.publicKey.asymmetricKeyType!=='ec')throw Error('COURSE_SOURCE_ECDSA_SIGNER_REQUIRED');
 if(!cert.checkPrivateKey(key)||Date.parse(cert.validFrom)>at||Date.parse(cert.validTo)<=at)throw Error('COURSE_SOURCE_SIGNER_CERTIFICATE_MISMATCH');
 return{cert,key};
}

export function signCourseSourceReceipt(payload,{signingKey,signerCertificateDER}={}){
 if(!payload||typeof payload!=='object')throw Error('COURSE_SOURCE_SIGNER_UNAVAILABLE');
 const {key}=validateSourceSigner(signingKey,signerCertificateDER);
 const bytes=Buffer.from(JSON.stringify(payload));
 return{algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64'),signerCertificateDERBase64:signerCertificateDER.toString('base64')};
}

async function ensurePrivateDirectory(path){
 await mkdir(path,{recursive:true,mode:0o700});const s=await lstat(path);
 if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid())throw Error('COURSE_LEDGER_UNSAFE');
}
async function reserveExclusive(path,record){
 let fd;try{fd=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);}
 catch(error){if(error.code==='EEXIST')return false;throw error;}
 try{await fd.writeFile(JSON.stringify(record)+'\n');await fd.sync();}finally{await fd.close();}
 return true;
}
async function replaceMetadata(path,record,requestHash){
 const temporary=`${path}.${requestHash}.tmp`;
 const fd=await open(temporary,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{await fd.writeFile(JSON.stringify(record)+'\n');await fd.sync();}finally{await fd.close();}
 const {rename,unlink}=await import('node:fs/promises');
 try{await rename(temporary,path);}catch(error){await unlink(temporary).catch(()=>{});throw error;}
}
async function readOwnerOnlyJSON(path){
 const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid()||s.size>65536)throw Error('PRIVATE_PROVIDER_FILE_INVALID');
 return JSON.parse(await readFile(path,'utf8'));
}

/** Provider exchange has no retry. A valid API token is verified at dispatch;
 * token expiration/subscription cancellation therefore stops later requests. */
export function createSTRACKACourseDispatcher({credentialsProvider,fetcher=fetch,now=Date.now,timeoutMs=15000,onStage=()=>{}}={}){
 if(typeof credentialsProvider!=='function'||typeof fetcher!=='function'||typeof now!=='function')throw Error('STRACKA_DISPATCHER_CONFIGURATION_INVALID');
 const emit=(outcome,failureCode,httpStatus)=>{try{onStage({outcome,...(failureCode?{failureCode}:{}),...(Number.isInteger(httpStatus)?{httpStatus}:{})});}catch{}};
 return async({publicId,signal}={})=>{
  if(!PUBLIC_ID.test(publicId??''))throw Error('COURSE_ID_INVALID');
  let credentials;
  try{credentials=await credentialsProvider();}catch{emit('provider_credentials_failed','STRACKA_CREDENTIALS_UNAVAILABLE');throw Error('STRACKA_CREDENTIALS_UNAVAILABLE');}
  if(typeof credentials?.clientId!=='string'||!credentials.clientId||typeof credentials?.activeToken!=='string'||!credentials.activeToken){
   emit('provider_credentials_failed','STRACKA_CREDENTIALS_INVALID');throw Error('STRACKA_CREDENTIALS_INVALID');}
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),Math.max(1,Math.min(timeoutMs,30000)));timeout.unref?.();
  const abort=()=>controller.abort();signal?.addEventListener?.('abort',abort,{once:true});
  let bearer=null,response=null,chunks=[];
  try{
   emit('provider_authentication_started');
   let auth;
   try{auth=await fetcher(AUTH_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
    body:new URLSearchParams({grant_type:'client_credentials',code:credentials.activeToken,client_id:credentials.clientId}),
    redirect:'error',cache:'no-store',signal:controller.signal});}
   catch{emit('provider_authentication_failed','STRACKA_AUTH_TRANSPORT_FAILED');throw Error('STRACKA_AUTH_TRANSPORT_FAILED');}
   if(!auth?.ok||!/^application\/json\b/i.test(auth.headers?.get?.('content-type')??'')){
    emit('provider_authentication_failed','STRACKA_AUTH_REJECTED',auth?.status);throw Error('STRACKA_AUTH_REJECTED');}
   let tokenBody;try{tokenBody=await auth.json();}catch{emit('provider_authentication_failed','STRACKA_AUTH_INVALID',auth.status);throw Error('STRACKA_AUTH_INVALID');}
   if(typeof tokenBody?.access_token!=='string'||!tokenBody.access_token||
      (tokenBody.expires_in!==undefined&&(!Number.isFinite(tokenBody.expires_in)||tokenBody.expires_in<=0))){
    emit('provider_authentication_failed','STRACKA_AUTH_INVALID',auth.status);throw Error('STRACKA_AUTH_INVALID');}
   bearer=tokenBody.access_token;tokenBody=null;
   emit('provider_authentication_succeeded',undefined,auth.status);
   const url=HOST+'/courses/getCourseGroupDetail?PublicId='+encodeURIComponent(publicId);
   // This is the single chargeable request. It is never retried, including
   // on transport errors or a lost downstream connection.
   emit('course_detail_request_started');
   try{response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json','Cache-Control':'no-cache, no-store',Pragma:'no-cache'},redirect:'error',cache:'no-store',signal:controller.signal});}
   catch{emit('course_detail_request_failed','STRACKA_COURSE_TRANSPORT_FAILED');throw Error('STRACKA_COURSE_TRANSPORT_FAILED');}
   emit('course_detail_response_received',undefined,response?.status);
   if(response?.status!==200||!/^application\/json\b/i.test(response.headers?.get?.('content-type')??'')){
    emit('course_detail_request_failed','STRACKA_COURSE_REJECTED',response?.status);throw Error('STRACKA_COURSE_REJECTED');}
   let size=0;try{for await(const chunk of response.body){size+=chunk.byteLength;if(size>8*1024*1024)throw Error('STRACKA_RESPONSE_BOUND');chunks.push(Buffer.from(chunk));}}
   catch(error){const code=error?.message==='STRACKA_RESPONSE_BOUND'?'STRACKA_RESPONSE_BOUND':'STRACKA_COURSE_BODY_READ_FAILED';
    emit('course_detail_request_failed',code,response.status);throw Error(code);}
   const body=Buffer.concat(chunks);let root;try{root=JSON.parse(body.toString('utf8'));}catch{body.fill(0);emit('course_detail_request_failed','STRACKA_RESPONSE_INVALID',response.status);throw Error('STRACKA_RESPONSE_INVALID');}
   if(!root||typeof root!=='object'||Array.isArray(root)){body.fill(0);emit('course_detail_request_failed','STRACKA_RESPONSE_INVALID',response.status);throw Error('STRACKA_RESPONSE_INVALID');}
   // The selected PublicId must be echoed by the provider response. Never
   // accept a response whose course identity is absent or merely client-asserted.
   const reportedPublicId=root.publicId??root.PublicId;
   if(reportedPublicId!==publicId){body.fill(0);emit('course_detail_request_failed','STRACKA_COURSE_ID_MISMATCH',response.status);throw Error('STRACKA_COURSE_ID_MISMATCH');}
   emit('course_detail_response_validated',undefined,response.status);
   return{status:200,body,providerId:'STRACKA_GI',fetchedAt:now()};
  }finally{
   clearTimeout(timeout);signal?.removeEventListener?.('abort',abort);bearer=null;
   if(credentials){credentials.clientId='';credentials.activeToken='';}credentials=null;
   for(const chunk of chunks)chunk.fill(0);try{await response?.body?.cancel();}catch{}
  }
 };
}

/**
 * Trusted dependencies are composed only at service startup. Request body is
 * exactly {publicId, requestId}; no member, tee, price, source hash, or device
 * identity is accepted from the client. The source receipt binds the response
 * bytes to authenticated member/course and the original one-year expiry.
 */
export function createMemberCourseAcquisitionV2Handler({
 verifyMember,resolveEntitlement,dispatchCourse,signingKey,signerCertificateDER,ledgerDirectory,
 discoveryCA,now=Date.now,onStage=()=>{},perMemberCourseCooldownMs=60_000,
}={}){
 if([verifyMember,resolveEntitlement,dispatchCourse,now,onStage].some(value=>typeof value!=='function')||
    !Buffer.isBuffer(signingKey)||!Buffer.isBuffer(signerCertificateDER)||typeof ledgerDirectory!=='string'||!ledgerDirectory.startsWith('/')||
    !Buffer.isBuffer(discoveryCA)||
    !Number.isSafeInteger(perMemberCourseCooldownMs)||perMemberCourseCooldownMs<0||perMemberCourseCooldownMs>5*60_000)
  throw Error('MEMBER_COURSE_ACQUISITION_V2_DEPENDENCIES_REQUIRED');
 validateSourceSigner(signingKey,signerCertificateDER,now());
 return async(req,res)=>{
  let member=null,body=null,dispatchResult=null,providerDispatchAttempted=false,accessToken='';
  const stage=(name,code)=>{try{onStage({stage:name,code,providerRequests:providerDispatchAttempted?1:0});}catch{}};
  const diagnostic=(outcome,failureCode,httpStatus)=>{try{onStage({outcome,...(failureCode?{failureCode}:{}),...(Number.isInteger(httpStatus)?{httpStatus}:{})});}catch{}};
  const send=(status,error,headers={})=>{if(res.headersSent||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json',...noStore,...headers});res.end(JSON.stringify({available:false,error:DIAGNOSTIC_CODES.has(error)?error:'COURSE_SERVICE_UNAVAILABLE',providerRequests:providerDispatchAttempted?1:0}));};
  try{
   if(req.method!=='POST'||req.url!==MEMBER_COURSE_ACQUISITION_V2_ROUTE){send(404,'NOT_FOUND');return;}
   if(req.headers.origin||req.headers['sec-fetch-mode']){send(403,'ORIGIN_NOT_ALLOWED');return;}
   const authorization=req.headers.authorization;
   if(typeof authorization!=='string'||authorization.length>16384||!/^Bearer [A-Za-z0-9._~-]+$/.test(authorization)){stage('authentication','missing');send(401,'AUTH_REQUIRED');return;}
   accessToken=authorization.slice(7);member=await verifyMember(accessToken);
   if(!UUID.test(member?.id??'')){stage('authentication','rejected');send(401,'AUTH_REQUIRED');return;}
   let text='';for await(const chunk of req){text+=chunk.toString('utf8');if(Buffer.byteLength(text)>32768){send(400,'REQUEST_BOUND');return;}}
   try{body=JSON.parse(text);}catch{send(400,'INVALID_REQUEST');return;}finally{text='';}
   if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(Object.keys(body).sort())!==JSON.stringify(['discoveryReceipt','publicId','requestId'].sort())||
      !PUBLIC_ID.test(body.publicId??'')||!REQUEST_ID.test(body.requestId??'')||!body.discoveryReceipt||typeof body.discoveryReceipt!=='object'||Array.isArray(body.discoveryReceipt)){send(400,'INVALID_REQUEST');return;}
   const authorizedAt=now();stage('membership','checking');
   const entitlement=await resolveEntitlement(member.id);
   if(entitlement?.active!==true||entitlement.memberScope!==member.id||!Number.isSafeInteger(entitlement.revision)||entitlement.revision<1||
      !Number.isSafeInteger(entitlement.accessUntil)||entitlement.accessUntil<=authorizedAt){stage('membership','denied');send(403,'MEMBERSHIP_REQUIRED');return;}
   let discovery;
   try{discovery=verifyMemberCourseDiscoveryReceiptV2(body.discoveryReceipt,{pinnedCA:discoveryCA,memberId:member.id,publicId:body.publicId,now:authorizedAt});}
   catch{stage('identity','signed_discovery_rejected');send(403,'COURSE_IDENTITY_UNVERIFIED');return;}
   const identity=discovery.candidates.find(candidate=>candidate.publicId===body.publicId);
   if(!identity){stage('identity','selected_candidate_missing');send(403,'COURSE_IDENTITY_UNVERIFIED');return;}
   await ensurePrivateDirectory(ledgerDirectory);
   const memberHash=sha(Buffer.from(member.id)),requestHash=sha(Buffer.from(body.requestId)),courseHash=sha(Buffer.from(body.publicId));
   const requestPath=join(ledgerDirectory,`request-${requestHash}.json`),coursePath=join(ledgerDirectory,`course-${memberHash}-${courseHash}.json`);
   const reservation={schemaVersion:'soulgolf.course-request-ledger.v1',memberSHA256:memberHash,courseSHA256:courseHash,requestSHA256:requestHash,
    createdAt:authorizedAt,state:'reserved-no-retry'};
   let courseLock;try{courseLock=await open(coursePath+'.lock',constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);}
   catch(error){if(error.code==='EEXIST'){stage('idempotency','course_in_flight');send(409,'COURSE_REQUEST_IN_PROGRESS');return;}throw error;}
   try{
    let prior=null;try{prior=JSON.parse(await readFile(coursePath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(prior&&Number.isSafeInteger(prior.lastRequestAt)&&authorizedAt-prior.lastRequestAt<perMemberCourseCooldownMs){
     stage('idempotency','rapid_duplicate');send(429,'COURSE_REQUEST_RATE_LIMITED',{'Retry-After':String(Math.max(1,Math.ceil((prior.lastRequestAt+perMemberCourseCooldownMs-authorizedAt)/1000)))});return;
    }
    if(!await reserveExclusive(requestPath,reservation)){stage('idempotency','duplicate_request');send(409,'REQUEST_ALREADY_CONSUMED');return;}
    await courseLock.writeFile(JSON.stringify({memberSHA256:memberHash,courseSHA256:courseHash,requestSHA256:requestHash,createdAt:authorizedAt}));await courseLock.sync();
    const [preflightMember,preflightEntitlement]=await Promise.all([verifyMember(accessToken),resolveEntitlement(member.id)]);
    if(preflightMember?.id!==member.id||preflightEntitlement?.active!==true||preflightEntitlement.memberScope!==member.id||
       preflightEntitlement.revision!==entitlement.revision||!Number.isSafeInteger(preflightEntitlement.accessUntil)||preflightEntitlement.accessUntil<=now()){
     stage('membership','changed_before_dispatch');send(403,'MEMBERSHIP_REQUIRED');return;
    }
    // Record the attempt before dispatch. If the process or provider response
    // fails after this point, the same member/course still receives the
    // cooldown and cannot trigger a duplicate charge immediately.
    await replaceMetadata(coursePath,{...reservation,state:'provider-dispatch-started',lastRequestAt:authorizedAt,
     cooldownUntil:authorizedAt+perMemberCourseCooldownMs},requestHash);
    // Do not log identity, provider response, token, or course data.
    providerDispatchAttempted=true;stage('provider','dispatch_started');
    dispatchResult=await dispatchCourse({publicId:body.publicId,signal:req.signal});
    if(dispatchResult?.status!==200||!Buffer.isBuffer(dispatchResult.body)||dispatchResult.body.length<1||dispatchResult.body.length>8*1024*1024||
       dispatchResult.providerId!=='STRACKA_GI'||!Number.isSafeInteger(dispatchResult.fetchedAt)||dispatchResult.fetchedAt<authorizedAt){
     diagnostic('course_acquisition_failed','COURSE_RESPONSE_INVALID',502);send(502,'COURSE_RESPONSE_INVALID');return;}
    const [currentMember,currentEntitlement]=await Promise.all([verifyMember(accessToken),resolveEntitlement(member.id)]);
    if(currentMember?.id!==member.id||currentEntitlement?.active!==true||currentEntitlement.memberScope!==member.id||
       currentEntitlement.revision!==entitlement.revision||!Number.isSafeInteger(currentEntitlement.accessUntil)||currentEntitlement.accessUntil<=now()){
     dispatchResult.body.fill(0);stage('membership','changed_during_acquisition');send(403,'MEMBERSHIP_REQUIRED');return;
    }
    const courseExpiresAt=dispatchResult.fetchedAt+STRACKA_DEVICE_RETENTION_MS;
    if(!Number.isSafeInteger(courseExpiresAt)){send(502,'COURSE_RESPONSE_INVALID');return;}
    let sourceReceipt;diagnostic('source_receipt_signing_started');
    try{sourceReceipt=signCourseSourceReceipt({schemaVersion:MEMBER_COURSE_SOURCE_RECEIPT,environment:'development',providerId:'STRACKA_GI',
     sourceClass:'STRACKA_INTERNAL',licenseEvidence:'ryan-powell-written-2026-11-25',publicId:body.publicId,memberId:member.id,requestId:body.requestId,
     discoveryReceiptSHA256:sha(Buffer.from(`${body.discoveryReceipt.payloadBase64}.${body.discoveryReceipt.signatureBase64}`)),
     discoveryQuerySHA256:discovery.querySHA256,normalizedCourseIdentity:normalizedCourseIdentity(identity,body.publicId),
     sourceDataSHA256:sha(dispatchResult.body),acquiredAt:dispatchResult.fetchedAt,courseExpiresAt,deviceRetentionMs:STRACKA_DEVICE_RETENTION_MS,
     membershipRevision:entitlement.revision,providerAuthorization:'active-api-token-accepted-at-acquisition',serverPersistence:false,
     phoneCache:{allowed:true,encrypted:true,expiresAt:courseExpiresAt},watchDelivery:'paired-device-direct-volatile',watchPersistence:false,
     noAITransfer:true},{signingKey,signerCertificateDER});}
    catch{diagnostic('source_receipt_signing_failed','COURSE_SOURCE_RECEIPT_SIGN_FAILED',503);throw Error('COURSE_SOURCE_RECEIPT_SIGN_FAILED');}
    diagnostic('source_receipt_signing_succeeded');
    // Only hashes and timestamps persist in the ledger; the licensed response
    // remains in memory and is delivered over HTTPS with cache disabled.
    const record={...reservation,state:'delivered',providerId:'STRACKA_GI',fetchedAt:dispatchResult.fetchedAt,courseExpiresAt,
     sourceDataSHA256:sha(dispatchResult.body),lastRequestAt:dispatchResult.fetchedAt,
     cooldownUntil:dispatchResult.fetchedAt+perMemberCourseCooldownMs};
    try{await replaceMetadata(coursePath,record,requestHash);}catch{diagnostic('course_acquisition_failed','COURSE_LEDGER_WRITE_FAILED',503);throw Error('COURSE_LEDGER_WRITE_FAILED');}
    const encoded=Buffer.from(JSON.stringify(sourceReceipt)).toString('base64');
    if(encoded.length>8192){dispatchResult.body.fill(0);diagnostic('course_acquisition_failed','COURSE_RESPONSE_INVALID',502);send(502,'COURSE_RESPONSE_INVALID');return;}
    res.writeHead(200,{'Content-Type':'application/json',...noStore,'X-SoulGolf-Course-Source':encoded,
     'X-SoulGolf-Provider':'STRACKA_GI','X-SoulGolf-Fetched-At':String(dispatchResult.fetchedAt),
     'X-SoulGolf-Course-Expires-At':String(courseExpiresAt),'X-SoulGolf-Device-Persistence':'encrypted-phone-only',
     'X-SoulGolf-Watch-Delivery':'paired-device-direct-volatile'});
    // Node can retain the caller's Buffer until the socket drains.
    const responseBody=dispatchResult.body;
    const clearResponse=()=>responseBody.fill(0);
    res.once?.('close',clearResponse);
    res.end(responseBody,clearResponse);
    dispatchResult=null;
    stage('provider','response_delivered');
   }finally{try{await courseLock.close();}catch{}try{await (await import('node:fs/promises')).unlink(coursePath+'.lock');}catch{}}
  }catch(error){
   const code=DIAGNOSTIC_CODES.has(error?.message)?error.message:'COURSE_SERVICE_UNAVAILABLE';
   stage('request',code);diagnostic('course_acquisition_failed',code,503);send(503,code);
  }
  finally{if(Buffer.isBuffer(dispatchResult?.body))dispatchResult.body.fill(0);accessToken='';member=null;body=null;dispatchResult=null;}
 };
}

/** Startup composition for the continuously mounted Development route. The
 * membership credentials file is independent of device enrollment state. A
 * compatibility fallback can read the same shared Supabase credentials path
 * from the legacy enrollment descriptor, but never requires a device record,
 * client certificate, profile or enrollment proof. */
export async function prepareDevelopmentMemberCourseAcquisitionV2(c,{verifyMember,resolveEntitlement=null,
 tlsLeafCertificateDER,tlsLeafPrivateKey,discoveryCA,telemetry=null,fetcher=fetch,readConfig=readOwnerOnly}={}){
 if(typeof verifyMember!=='function'||!Buffer.isBuffer(tlsLeafCertificateDER)||!Buffer.isBuffer(tlsLeafPrivateKey)||
    !Buffer.isBuffer(discoveryCA)||typeof c?.providerDirectory!=='string'||!c.providerDirectory.startsWith('/')||typeof c?.directory!=='string'||!c.directory.startsWith('/'))
  throw Error('MEMBER_COURSE_V2_RUNTIME_INPUTS_REQUIRED');
 let credentialsFile=c.developmentMembershipCredentialsFile;
 if(typeof credentialsFile!=='string'&&typeof c.deviceEnrollmentV3RuntimeConfigFile==='string'){
  const descriptor=JSON.parse(await readConfig(c.deviceEnrollmentV3RuntimeConfigFile));credentialsFile=descriptor.credentialsFile;
 }
 if(typeof credentialsFile!=='string'||!credentialsFile.startsWith('/'))throw Error('MEMBERSHIP_CREDENTIAL_PATH_UNAVAILABLE');
 const credentials=JSON.parse(await readConfig(credentialsFile));
 if(credentials.supabaseUrl!=='https://rhkaerduobytsmezllpe.supabase.co'||typeof credentials.secretKey!=='string'||
    typeof credentials.serviceRoleJWT!=='string')throw Error('MEMBERSHIP_CREDENTIALS_INVALID');
 const entitlementResolver=resolveEntitlement??createDevelopmentMemberEntitlementResolver({apiKey:credentials.secretKey,serviceRoleJWT:credentials.serviceRoleJWT,fetcher});
 const providerCredentialsFile=join(c.providerDirectory,'credentials.json');
 const telemetryStage=event=>telemetry?.recordStage?.('course_acquisition',event);
 const dispatchCourse=createSTRACKACourseDispatcher({credentialsProvider:()=>readOwnerOnlyJSON(providerCredentialsFile),fetcher,onStage:telemetryStage});
 const cert=new X509Certificate(tlsLeafCertificateDER),signerCertificateDER=cert.raw;
 const handler=createMemberCourseAcquisitionV2Handler({verifyMember,resolveEntitlement:entitlementResolver,dispatchCourse,
  signingKey:tlsLeafPrivateKey,signerCertificateDER,discoveryCA,ledgerDirectory:join(c.directory,'member-course-acquisition-v2'),onStage:telemetryStage});
 return Object.freeze({handler,ready:true});
}
