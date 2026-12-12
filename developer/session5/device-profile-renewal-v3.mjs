// Default-off Development-only profile/session renewal. Metadata only: it does
// not accept, return, or persist licensed course rows, geometry, or imagery.
import { createHash, createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto';

export const DEVICE_PROFILE_RENEWAL_V3_PATH = '/device/profile-renewal-v3';
export const DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS = 60_000;
export const DEVICE_PROFILE_RENEWAL_V3_SESSION_MAX_MS = 8 * 60 * 60 * 1000;
export const DEVICE_PROFILE_RENEWAL_V3_PROFILE_MAX_MS = 30 * 24 * 60 * 60 * 1000;
const CHALLENGE_SCHEMA='soulgolf.device-profile.renewal-challenge.v3';
const PROOF_SCHEMA='soulgolf.device-profile.renewal-proof.v3';
const PROFILE_SCHEMA='soulgolf.device-profile.v3';
const SESSION_SCHEMA='soulgolf.device-session.v3';
const INSTALL=/^[-A-Za-z0-9_]{1,150}$/;
const HASH=/^[a-f0-9]{64}$/;
const ID=/^[-A-Za-z0-9_:]{1,150}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][0-9a-f]{3}-[a-f0-9]{12}$/i;
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=code=>Object.assign(new Error(code),{code});
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const b64=b=>Buffer.from(b).toString('base64');
function unb64(value,max=24_576){if(typeof value!=='string'||value.length>max)throw fail('PROFILE_RENEWAL_BASE64_INVALID');const b=Buffer.from(value,'base64');if(!b.length||b.toString('base64')!==value)throw fail('PROFILE_RENEWAL_BASE64_INVALID');return b;}
const envelope=v=>exact(v,['algorithm','payloadBase64','signatureBase64'])&&v.algorithm==='ECDSA-SHA256'&&typeof v.payloadBase64==='string'&&v.payloadBase64.length<=32768&&typeof v.signatureBase64==='string'&&v.signatureBase64.length<=512;
function canonical(value){return Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]]))),'utf8');}
function publicKeyFromPoint(encoded,expectedHash){const point=unb64(encoded,256);if(point.length!==65||point[0]!==4||sha(point)!==expectedHash)throw fail('PROFILE_RENEWAL_ENROLLED_KEY_INVALID');const prefix=Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200','hex');return createPublicKey({key:Buffer.concat([prefix,point]),format:'der',type:'spki'});}
function verifyPhoneProof(proof,context){
 if(!envelope(proof))throw fail('PROFILE_RENEWAL_PROOF_ENVELOPE_INVALID');
 const bytes=unb64(proof.payloadBase64,16_384),value=JSON.parse(bytes.toString('utf8'));
 const keys=['schemaVersion','canonicalization','purpose','challengeId','challengePayloadSHA256','challengeNonceSHA256','memberScope','installationScope','clientCertificateSHA256','publicKeyX963SHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceAccessSHA256','sourceNormalizedSHA256','providerId','coursePublicId','sourceFetchedAt','sourceExpiresAt','profileRevision','issuedAt','expiresAt'];
 if(!exact(value,keys)||value.schemaVersion!==PROOF_SCHEMA||value.canonicalization!=='sorted-keys-utf8-v1'||value.purpose===undefined||!canonical(value).equals(bytes))throw fail('PROFILE_RENEWAL_PROOF_SCHEMA_INVALID');
 const key=publicKeyFromPoint(context.phonePublicKeyX963Base64,context.phonePublicKeyX963SHA256),signature=unb64(proof.signatureBase64,512);
 if(!verifySignature('sha256',bytes,key,signature))throw fail('PROFILE_RENEWAL_PHONE_SIGNATURE_INVALID');
 return {value,bytes};
}

function validateTrustedContext(c,member,install,now){
 if(!c||c.memberScope!==member||c.phoneInstallationScope!==install||!UUID.test(member)||!INSTALL.test(install)||
   !HASH.test(c.phoneCertificateSHA256||'')||!HASH.test(c.phonePublicKeyX963SHA256||'')||
   !Number.isSafeInteger(c.profileRevision)||c.profileRevision<0||
   !Number.isFinite(Date.parse(c.phoneEnrollmentExpiresAt))||!Number.isFinite(Date.parse(c.phoneCertificateExpiresAt))||
   Math.min(Date.parse(c.phoneEnrollmentExpiresAt),Date.parse(c.phoneCertificateExpiresAt))<=now||
   c.entitlementActive!==true||c.providerActive!==true||!Number.isSafeInteger(c.entitlementRevision)||c.entitlementRevision<1||
   !Number.isSafeInteger(c.entitlementAccessUntil)||c.entitlementAccessUntil<=now||
   !ID.test(c.selectedCourseId||'')||!ID.test(c.selectedTeeId||'')||!ID.test(c.roundId||'')||
   !Number.isSafeInteger(c.roundRevision)||!Number.isSafeInteger(c.roundValidUntil)||c.roundValidUntil<=now||
   !ID.test(c.watchInstallationScope||'')||!HASH.test(c.pairingBindingSHA256||'')||c.pairActive!==true||
   !Number.isSafeInteger(c.pairGeneration)||!Number.isSafeInteger(c.pairRevision)||!Number.isSafeInteger(c.pairValidUntil)||c.pairValidUntil<=now)
   throw fail('PROFILE_RENEWAL_TRUSTED_CONTEXT_INVALID');
 publicKeyFromPoint(c.phonePublicKeyX963Base64,c.phonePublicKeyX963SHA256);
}
function renewalBindingSHA256({member,install,context,source,publicId,expiresAt}){
 return sha(Buffer.from([member,install,context.phoneCertificateSHA256,context.phonePublicKeyX963SHA256,context.watchInstallationScope,
  context.pairingBindingSHA256,String(context.pairGeneration),String(context.pairRevision),context.roundId,String(context.roundRevision),
  publicId,context.selectedCourseId,context.selectedTeeId,source.sourcePermissionSHA256,source.sourceAcquisitionSHA256,source.sourceAccessSHA256,
  source.sourceNormalizedSHA256,String(source.sourceFetchedAt),String(source.sourceExpiresAt),String(source.sourceAccessValidUntil),
  String(context.entitlementRevision),String(context.providerUpdateRevision),String(context.profileRevision),String(expiresAt)].join('\n')));
}

/**
 * Requires the server-authoritative Session 4 context/source readers, a
 * server-pinned signer, and a durable atomic challenge store. No fallback is
 * provided. Stable HTTPS is the transport; existing P-256 Secure Enclave key
 * possession plus member auth binds the device, so no cert/key replacement or
 * exported provisioning file is needed.
 */
export function createDeviceProfileRenewalV3Handler({enabled=false,verifyMember,loadTrustedContext,verifySourceEnvelopes,
 challengeStore,signMetadata,verifyChallenge,stableOrigin='https://golf-dev.soulanova.com',now=Date.now,random=randomBytes}={}){
 const ready=[verifyMember,loadTrustedContext,verifySourceEnvelopes,challengeStore?.insert,challengeStore?.consume,signMetadata,verifyChallenge].every(x=>typeof x==='function')&&
   challengeStore?.durable===true&&challengeStore?.atomic===true&&stableOrigin==='https://golf-dev.soulanova.com';
 const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 if(enabled!==true||!ready)return async()=>respond(423,{available:false,error:'PROFILE_RENEWAL_UNAVAILABLE',providerRequests:0,paidRequestsAuthorized:0});
 return async request=>{
  if(request.method!=='POST')return respond(405,{error:'METHOD_NOT_ALLOWED'});
  if(request.headers.has('origin')||request.headers.has('sec-fetch-mode'))return respond(403,{error:'NATIVE_CLIENT_REQUIRED'});
  const path=new URL(request.url).pathname;if(path!==DEVICE_PROFILE_RENEWAL_V3_PATH)return respond(404,{error:'NOT_FOUND'});
  const auth=/^Bearer ([A-Za-z0-9._~+\/-]+=*)$/.exec(request.headers.get('authorization')||'');if(!auth)return respond(401,{error:'AUTH_REQUIRED'});
  let member;try{member=await verifyMember(auth[1]);}catch{return respond(401,{error:'AUTH_INVALID'});}
  if(!UUID.test(member?.id||'')||member.is_anonymous===true)return respond(401,{error:'AUTH_INVALID'});
  let body;try{const raw=await request.arrayBuffer();if(raw.byteLength>32_768)return respond(413,{error:'REQUEST_TOO_LARGE'});body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return respond(400,{error:'INVALID_REQUEST'});}
  try{
   if(body?.action==='challenge')return await issueChallenge(body,member.id);
   if(body?.action==='renew')return await renew(body,member.id);
   return respond(400,{error:'INVALID_REQUEST'});
  }catch(error){const code=/^[A-Z][A-Z0-9_]{2,100}$/.test(error?.code||'')?error.code:'PROFILE_RENEWAL_DENIED';return respond(403,{available:false,error:code,providerRequests:0,paidRequestsAuthorized:0});}
 };

 function parse(v,action){
  const keys=action==='challenge'?['schemaVersion','action','installationScope','publicId','signedPermission','signedAcquisition','signedAccess']:
   ['schemaVersion','action','installationScope','publicId','signedChallenge','phoneProof','signedPermission','signedAcquisition','signedAccess'];
  if(!exact(v,keys)||v.schemaVersion!=='soulgolf.device-profile.renewal-request.v3'||!ID.test(v.publicId||'')||!INSTALL.test(v.installationScope||''))throw fail('PROFILE_RENEWAL_REQUEST_INVALID');
  for(const name of ['signedPermission','signedAcquisition','signedAccess'])if(!envelope(v[name]))throw fail('PROFILE_RENEWAL_SOURCE_ENVELOPE_INVALID');
  if(action==='renew'&&(!envelope(v.signedChallenge)||!envelope(v.phoneProof)))throw fail('PROFILE_RENEWAL_PROOF_ENVELOPE_INVALID');
  return v;
 }
 async function readTrusted(v,member){
  const context=await loadTrustedContext({memberScope:member,installationScope:v.installationScope,publicId:v.publicId});
  validateTrustedContext(context,member,v.installationScope,now());
  const source=await verifySourceEnvelopes({trustedContext:context,signedPermission:v.signedPermission,signedAcquisition:v.signedAcquisition,signedAccess:v.signedAccess});
  if(!source||source.cryptographicallyVerified!==true||source.memberScope!==member||source.installationScope!==v.installationScope||
    source.publicId!==v.publicId||source.providerId!=='STRACKA_GI'||!HASH.test(source.sourcePermissionSHA256||'')||!HASH.test(source.sourceAcquisitionSHA256||'')||
    !HASH.test(source.sourceAccessSHA256||'')||!HASH.test(source.sourceNormalizedSHA256||'')||
    !Number.isSafeInteger(source.sourceFetchedAt)||!Number.isSafeInteger(source.sourceExpiresAt)||source.sourceExpiresAt<=now()||
    !Number.isSafeInteger(source.sourceAccessValidUntil)||source.sourceAccessValidUntil<=now()||
    !Number.isSafeInteger(source.maximumAccessValidUntil)||source.maximumAccessValidUntil<=now())throw fail('PROFILE_RENEWAL_SOURCE_INVALID');
  if(source.sourceExpiresAt-source.sourceFetchedAt>365*24*60*60*1000||source.sourceAccessValidUntil>source.sourceExpiresAt)throw fail('PROFILE_RENEWAL_SOURCE_EXPIRY_INVALID');
  return{context,source};
 }
 async function issueChallenge(raw,member){
  const v=parse(raw,'challenge'),{context,source}=await readTrusted(v,member),issuedAt=now(),expiresAt=Math.min(issuedAt+DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS,source.sourceExpiresAt,source.sourceAccessValidUntil,context.pairValidUntil,context.roundValidUntil,context.entitlementAccessUntil,Date.parse(context.phoneEnrollmentExpiresAt),Date.parse(context.phoneCertificateExpiresAt));
  if(expiresAt<=issuedAt)throw fail('PROFILE_RENEWAL_EXPIRED');
  const id=random(24).toString('base64url'),nonce=random(32),payload={schemaVersion:CHALLENGE_SCHEMA,challengeId:id,nonceBase64:b64(nonce),memberScope:member,installationScope:v.installationScope,clientCertificateSHA256:context.phoneCertificateSHA256,publicKeyX963SHA256:context.phonePublicKeyX963SHA256,
   watchInstallationScope:context.watchInstallationScope,pairGeneration:context.pairGeneration,pairRevision:context.pairRevision,roundId:context.roundId,roundRevision:context.roundRevision,
   coursePublicId:v.publicId,courseId:context.selectedCourseId,teeId:context.selectedTeeId,providerId:source.providerId,sourcePermissionSHA256:source.sourcePermissionSHA256,sourceAcquisitionSHA256:source.sourceAcquisitionSHA256,
   sourceAccessSHA256:source.sourceAccessSHA256,sourceNormalizedSHA256:source.sourceNormalizedSHA256,sourceFetchedAt:source.sourceFetchedAt,sourceExpiresAt:source.sourceExpiresAt,
   sourceAccessValidUntil:source.sourceAccessValidUntil,sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId,
   entitlementRevision:context.entitlementRevision,providerUpdateRevision:context.providerUpdateRevision,profileRevision:context.profileRevision,issuedAt,expiresAt};
  const signedChallenge=await signMetadata(payload);if(!envelope(signedChallenge))throw fail('PROFILE_RENEWAL_SIGNING_FAILED');
  const bindingSHA256=renewalBindingSHA256({member,install:v.installationScope,context,source,publicId:v.publicId,expiresAt});
  // Durable uniqueness is mandatory. Store hashes/bindings only, never rows.
  if(await challengeStore.insert({challengeId:id,nonceSHA256:sha(nonce),challengePayloadSHA256:sha(unb64(signedChallenge.payloadBase64,8192)),bindingSHA256,memberScope:member,installationScope:v.installationScope,expiresAt,createdAt:issuedAt})!==true)throw fail('PROFILE_RENEWAL_CHALLENGE_STORE_UNAVAILABLE');
  return respond(200,{schemaVersion:'soulgolf.device-profile.renewal-challenge-response.v3',signedChallenge,providerRequests:0,paidRequestsAuthorized:0});
 }
 async function renew(raw,member){
  const v=parse(raw,'renew'),{context,source}=await readTrusted(v,member),signed=v.signedChallenge;
  if(!await verifyChallenge(signed))throw fail('PROFILE_RENEWAL_CHALLENGE_SIGNATURE_INVALID');
  const challengeBytes=unb64(signed.payloadBase64,8192),challenge=JSON.parse(challengeBytes.toString('utf8')),current=now();
  if(!exact(challenge,['schemaVersion','challengeId','nonceBase64','memberScope','installationScope','clientCertificateSHA256','publicKeyX963SHA256','watchInstallationScope','pairGeneration','pairRevision','roundId','roundRevision','coursePublicId','courseId','teeId','providerId','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceAccessSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','sourceAccessSchemaVersion','sourceAccessSignerKeyId','entitlementRevision','providerUpdateRevision','profileRevision','issuedAt','expiresAt'])||challenge.schemaVersion!==CHALLENGE_SCHEMA||challenge.memberScope!==member||challenge.installationScope!==v.installationScope||
   challenge.clientCertificateSHA256!==context.phoneCertificateSHA256||challenge.publicKeyX963SHA256!==context.phonePublicKeyX963SHA256||challenge.watchInstallationScope!==context.watchInstallationScope||
   challenge.pairGeneration!==context.pairGeneration||challenge.pairRevision!==context.pairRevision||challenge.roundId!==context.roundId||challenge.roundRevision!==context.roundRevision||
   challenge.coursePublicId!==v.publicId||challenge.courseId!==context.selectedCourseId||challenge.teeId!==context.selectedTeeId||challenge.providerId!==source.providerId||challenge.profileRevision!==context.profileRevision||
   challenge.sourcePermissionSHA256!==source.sourcePermissionSHA256||challenge.sourceAcquisitionSHA256!==source.sourceAcquisitionSHA256||challenge.sourceAccessSHA256!==source.sourceAccessSHA256||
   challenge.sourceNormalizedSHA256!==source.sourceNormalizedSHA256||challenge.sourceFetchedAt!==source.sourceFetchedAt||challenge.sourceExpiresAt!==source.sourceExpiresAt||
   challenge.sourceAccessValidUntil!==source.sourceAccessValidUntil||challenge.entitlementRevision!==context.entitlementRevision||challenge.providerUpdateRevision!==context.providerUpdateRevision||
   challenge.sourceAccessSchemaVersion!==source.sourceAccessSchemaVersion||challenge.sourceAccessSignerKeyId!==source.sourceAccessSignerKeyId||
   !Number.isSafeInteger(challenge.issuedAt)||!Number.isSafeInteger(challenge.expiresAt)||challenge.issuedAt>current||current>=challenge.expiresAt||challenge.expiresAt-challenge.issuedAt>DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS)throw fail('PROFILE_RENEWAL_CHALLENGE_STALE_OR_MISMATCHED');
  const proofResult=verifyPhoneProof(v.phoneProof,context),proof=proofResult.value,nonce=unb64(challenge.nonceBase64,128);
  if(proof.purpose!=='soulgolf.device-profile.renewal.v3'||proof.challengeId!==challenge.challengeId||proof.challengePayloadSHA256!==sha(challengeBytes)||proof.challengeNonceSHA256!==sha(nonce)||
    proof.memberScope!==member||proof.installationScope!==v.installationScope||proof.clientCertificateSHA256!==context.phoneCertificateSHA256||proof.publicKeyX963SHA256!==context.phonePublicKeyX963SHA256||
    proof.sourcePermissionSHA256!==source.sourcePermissionSHA256||proof.sourceAcquisitionSHA256!==source.sourceAcquisitionSHA256||proof.sourceAccessSHA256!==source.sourceAccessSHA256||
    proof.sourceNormalizedSHA256!==source.sourceNormalizedSHA256||proof.providerId!==source.providerId||proof.coursePublicId!==v.publicId||proof.sourceFetchedAt!==source.sourceFetchedAt||proof.sourceExpiresAt!==source.sourceExpiresAt||
    proof.profileRevision!==context.profileRevision||proof.issuedAt!==challenge.issuedAt||proof.expiresAt!==challenge.expiresAt)throw fail('PROFILE_RENEWAL_PROOF_BINDING_INVALID');
  const bindingSHA256=renewalBindingSHA256({member,install:v.installationScope,context,source,publicId:v.publicId,expiresAt:challenge.expiresAt});
  const consumed=await challengeStore.consume({challengeId:challenge.challengeId,nonceSHA256:sha(nonce),challengePayloadSHA256:sha(challengeBytes),bindingSHA256,memberScope:member,installationScope:v.installationScope,now:current});
  if(consumed!==true)throw fail('PROFILE_RENEWAL_REPLAY_OR_CHALLENGE_INVALID');
  // Renewal carries the same identity/certificate and only refreshes endpoint
  // metadata/session. It cannot extend enrollment/cert/cache or V3 sequence.
  const profileExpiresAt=Math.min(current+DEVICE_PROFILE_RENEWAL_V3_PROFILE_MAX_MS,Date.parse(context.phoneEnrollmentExpiresAt),Date.parse(context.phoneCertificateExpiresAt));
  const sessionExpiresAt=Math.min(current+DEVICE_PROFILE_RENEWAL_V3_SESSION_MAX_MS,profileExpiresAt,source.sourceExpiresAt,source.sourceAccessValidUntil,source.maximumAccessValidUntil,context.pairValidUntil,context.roundValidUntil,context.entitlementAccessUntil);
  if(sessionExpiresAt<=current||profileExpiresAt<=current)throw fail('PROFILE_RENEWAL_EXPIRED');
  const profile={schemaVersion:PROFILE_SCHEMA,profileRevision:context.profileRevision,issuedAt:current,expiresAt:profileExpiresAt,origin:stableOrigin,authorizationPath:'/session5/scorecard-watch-direct-v3',tlsTrust:'system-pki-hostname-validated',
   memberScope:member,installationScope:v.installationScope,clientCertificateSHA256:context.phoneCertificateSHA256,publicKeyX963SHA256:context.phonePublicKeyX963SHA256,
   sourceClass:'STRACKA_INTERNAL',publicId:v.publicId,sourcePermissionSHA256:source.sourcePermissionSHA256,sourceAcquisitionSHA256:source.sourceAcquisitionSHA256,
   sourceAccessSHA256:source.sourceAccessSHA256,sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId,
   sourceNormalizedSHA256:source.sourceNormalizedSHA256,sourceFetchedAt:source.sourceFetchedAt,sourceExpiresAt:source.sourceExpiresAt,
   courseDataExpiresAt:source.sourceExpiresAt,providerId:source.providerId,providerUpdateRevision:context.providerUpdateRevision,entitlementRevision:context.entitlementRevision,
   deviceKeyReplacement:false,clientCertificateReplacement:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0};
  const session={schemaVersion:SESSION_SCHEMA,sessionId:challenge.challengeId,issuedAt:current,expiresAt:sessionExpiresAt,memberScope:member,installationScope:v.installationScope,
   clientCertificateSHA256:context.phoneCertificateSHA256,publicKeyX963SHA256:context.phonePublicKeyX963SHA256,watchInstallationScope:context.watchInstallationScope,
   pairGeneration:context.pairGeneration,pairRevision:context.pairRevision,roundId:context.roundId,roundRevision:context.roundRevision,coursePublicId:v.publicId,
   courseId:context.selectedCourseId,teeId:context.selectedTeeId,sourcePermissionSHA256:source.sourcePermissionSHA256,sourceAcquisitionSHA256:source.sourceAcquisitionSHA256,
   sourceAccessSHA256:source.sourceAccessSHA256,sourceAccessSchemaVersion:source.sourceAccessSchemaVersion,sourceAccessSignerKeyId:source.sourceAccessSignerKeyId,
   sourceNormalizedSHA256:source.sourceNormalizedSHA256,sourceFetchedAt:source.sourceFetchedAt,
   courseDataExpiresAt:source.sourceExpiresAt,entitlementRevision:context.entitlementRevision,providerUpdateRevision:context.providerUpdateRevision,
   providerId:source.providerId,profileRevision:context.profileRevision,providerRequests:0,paidRequestsAuthorized:0,watchPersistence:false,serverCourseDataPersistence:false};
  const signedProfile=await signMetadata(profile),signedSession=await signMetadata(session);
  if(!envelope(signedProfile)||!envelope(signedSession))throw fail('PROFILE_RENEWAL_SIGNING_FAILED');
  return respond(200,{schemaVersion:'soulgolf.device-profile.renewal-response.v3',signedProfile,signedSession,providerRequests:0,paidRequestsAuthorized:0});
 }
}

/** Node HTTPS gateway adapter. Call only from the existing stable TLS service. */
export function createDeviceProfileRenewalV3NodeRoute(handler,{maxBytes=32768}={}){
 if(typeof handler!=='function')throw Error('PROFILE_RENEWAL_HANDLER_REQUIRED');
 return async(req,res)=>{
  const send=(status,error)=>{if(!res.headersSent){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({available:false,error,providerRequests:0,paidRequestsAuthorized:0}));}};
  try{
   if(req.method!=='POST'||req.url!==DEVICE_PROFILE_RENEWAL_V3_PATH)return send(404,'NOT_FOUND');
   if(req.socket?.encrypted!==true||req.headers.origin||req.headers['sec-fetch-mode'])return send(403,'NATIVE_CLIENT_REQUIRED');
   const chunks=[];let size=0;for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>maxBytes)return send(413,'REQUEST_TOO_LARGE');chunks.push(b);}
   const request=new Request('https://golf-dev.soulanova.com'+DEVICE_PROFILE_RENEWAL_V3_PATH,{method:'POST',headers:req.headers,body:Buffer.concat(chunks),duplex:'half'});
   const result=await handler(request),body=Buffer.from(await result.arrayBuffer());
   const headers={};for(const h of ['content-type','cache-control','x-content-type-options','referrer-policy']){const v=result.headers.get(h);if(v)headers[h]=v;}
   res.writeHead(result.status,headers);res.end(body);
  }catch{send(403,'PROFILE_RENEWAL_DENIED');}
 };
}
