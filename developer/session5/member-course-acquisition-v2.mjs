// First-time member course display for Development. This route deliberately
// has no mTLS/profile/device-enrollment prerequisite. It is a transient
// iPhone response only; cache persistence and Watch delivery remain separate
// protocols with their existing binding/recipient checks.
import {createHash,createPrivateKey,sign as signBytes,verify as verifyBytes,X509Certificate} from 'node:crypto';
import {open,mkdir,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';

export const MEMBER_COURSE_ACQUISITION_V2_ROUTE='/v2/course-once';
export const MEMBER_COURSE_ACQUISITION_V2_POLICY='soulgolf.member-course-acquisition-policy.v1';
export const MEMBER_COURSE_REQUEST_PERMISSION_V2='soulgolf.member-course-request-permission.v1';
export const MEMBER_COURSE_DELIVERY_RECEIPT_V2='soulgolf.member-course-delivery-receipt.v1';
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{1,150}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENDPOINT='/courses/getCourseGroupDetail';
const noStore={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff'};
const digest=value=>createHash('sha256').update(value).digest('hex');
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());
const policyKeys=['schemaVersion','environment','projectRef','policyId','publicId','endpoint','sourceClass','sourcePermissionSHA256','licenseEvidenceRef','nativeReviewSHA256','associationSourceSHA256','nativeIntegrationCommit','membershipRule','priceCredits','maximumCredits','maximumRequests','standingOwnerApprovalRef','sourcePermissionExpiresAt','sourceRetentionExpiresAt','issuedAt','expiresAt','noRetry','watchTransfer','serverPersistence','devicePersistence'];
const TLS_LEAF_ALGORITHMS=new Map([['ec','ECDSA-SHA256-TLS-LEAF-V1'],['rsa','RSA-SHA256-TLS-LEAF-V1']]);
export function signedTLSLeafMetadata(payload,{signingKey,signerCertificateChainDER}={}){
 if(!payload||typeof payload!=='object'||!Buffer.isBuffer(signingKey)||!Array.isArray(signerCertificateChainDER)||signerCertificateChainDER.length<1||signerCertificateChainDER.length>4||
    signerCertificateChainDER.some(cert=>!Buffer.isBuffer(cert)||cert.length<128||cert.length>8192))throw Error('TLS_LEAF_METADATA_SIGNER_INVALID');
 const leaf=new X509Certificate(signerCertificateChainDER[0]),key=signingKey.type==='private'?signingKey:createPrivateKey(signingKey),type=key.asymmetricKeyType,algorithm=TLS_LEAF_ALGORITHMS.get(type);
 if(!algorithm||leaf.publicKey.asymmetricKeyType!==type)throw Error('TLS_LEAF_METADATA_KEY_MISMATCH');
 const bytes=Buffer.from(JSON.stringify(payload)),signature=signBytes('sha256',bytes,key);
 return{algorithm,payloadBase64:bytes.toString('base64'),signatureBase64:signature.toString('base64'),signerCertificateChainDERBase64:signerCertificateChainDER.map(c=>c.toString('base64'))};
}
/** Signature verification only. Caller must first validate the system-PKI
 * TLS chain/hostname and provide the exact peer leaf DER from that connection. */
export function verifyTLSLeafMetadata(envelope,{peerLeafDER,now=Date.now(),maxBytes=8192}={}){
 if(!Buffer.isBuffer(peerLeafDER)||!Array.isArray(envelope?.signerCertificateChainDERBase64)||envelope.signerCertificateChainDERBase64.length<1||envelope.signerCertificateChainDERBase64.length>4||
    !['ECDSA-SHA256-TLS-LEAF-V1','RSA-SHA256-TLS-LEAF-V1'].includes(envelope.algorithm)||typeof envelope.payloadBase64!=='string'||
    typeof envelope.signatureBase64!=='string')throw Error('TLS_LEAF_METADATA_INVALID');
 const chain=envelope.signerCertificateChainDERBase64.map(value=>{const b=Buffer.from(value,'base64');if(!b.length||b.length>8192||b.toString('base64')!==value)throw Error('TLS_LEAF_METADATA_INVALID');return b;});
 if(!chain[0].equals(peerLeafDER))throw Error('TLS_LEAF_METADATA_PEER_MISMATCH');
 const leaf=new X509Certificate(chain[0]),type=leaf.publicKey.asymmetricKeyType;
 if(TLS_LEAF_ALGORITHMS.get(type)!==envelope.algorithm)throw Error('TLS_LEAF_METADATA_ALGORITHM_MISMATCH');
 const payload=Buffer.from(envelope.payloadBase64,'base64'),signature=Buffer.from(envelope.signatureBase64,'base64');
 if(payload.length>maxBytes||payload.toString('base64')!==envelope.payloadBase64||signature.toString('base64')!==envelope.signatureBase64||
    !verifyBytes('sha256',payload,leaf.publicKey,signature))throw Error('TLS_LEAF_METADATA_SIGNATURE_INVALID');
 const value=JSON.parse(payload.toString('utf8'));
 if(Number.isSafeInteger(value.expiresAt)&&value.expiresAt<=now)throw Error('TLS_LEAF_METADATA_EXPIRED');
 return value;
}

function validatePolicy(envelope,{pinnedCA,publicId,now}){
 if(!Buffer.isBuffer(pinnedCA))throw Error('COURSE_POLICY_TRUST_UNAVAILABLE');
 const p=verifySignedMetadata(envelope,pinnedCA,8192);
 if(!exact(p,policyKeys)||p.schemaVersion!==MEMBER_COURSE_ACQUISITION_V2_POLICY||p.environment!=='development'||p.projectRef!=='rhkaerduobytsmezllpe'||
    !ID.test(p.policyId??'')||p.publicId!==publicId||p.endpoint!==ENDPOINT||p.sourceClass!=='STRACKA_INTERNAL'||!SHA.test(p.sourcePermissionSHA256??'')||
    !ID.test(p.licenseEvidenceRef??'')||!SHA.test(p.nativeReviewSHA256??'')||!SHA.test(p.associationSourceSHA256??'')||!/^[a-f0-9]{40}$/.test(p.nativeIntegrationCommit??'')||
    !ID.test(p.membershipRule??'')||!Number.isInteger(p.priceCredits)||p.priceCredits<1||p.priceCredits>3||!Number.isInteger(p.maximumCredits)||p.maximumCredits<p.priceCredits||p.maximumCredits>3||
    p.maximumRequests!==1||!ID.test(p.standingOwnerApprovalRef??'')||!Number.isSafeInteger(p.sourcePermissionExpiresAt)||p.sourcePermissionExpiresAt<=now||
    !Number.isSafeInteger(p.sourceRetentionExpiresAt)||p.sourceRetentionExpiresAt<=now||
    !Number.isSafeInteger(p.issuedAt)||p.issuedAt>now||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now||p.expiresAt-p.issuedAt>24*60*60_000||
    p.noRetry!==true||p.watchTransfer!==false||p.serverPersistence!==false||typeof p.devicePersistence!=='boolean')
  throw Error('COURSE_POLICY_INVALID');
 return p;
}

const REQUEST_PERMISSION_KEYS=['schemaVersion','environment','projectRef','policyId','policySHA256','sourcePermissionSHA256','publicId','endpoint','memberId','entitlementRevision','requestId','issuedAt','expiresAt','priceCredits','maximumRequests','maximumCredits','standingOwnerApprovalRef','noRetry','watchTransfer','serverPersistence','devicePersistence'];
export function issueMemberCourseRequestPermissionV2({policy,policySHA256,memberId,entitlementRevision,requestId,issuedAt,expiresAt,signingKey,signerCertificateChainDER}={}){
 if(!policy||!SHA.test(policySHA256??'')||!UUID.test(memberId??'')||!Number.isSafeInteger(entitlementRevision)||entitlementRevision<1||!UUID.test(requestId??'')||
    !Number.isSafeInteger(issuedAt)||!Number.isSafeInteger(expiresAt)||expiresAt<=issuedAt||expiresAt>Math.min(policy.expiresAt,policy.sourcePermissionExpiresAt,issuedAt+5*60_000)||
    !Buffer.isBuffer(signingKey))throw Error('MEMBER_COURSE_REQUEST_PERMISSION_INPUT_INVALID');
 const payload={schemaVersion:MEMBER_COURSE_REQUEST_PERMISSION_V2,environment:'development',projectRef:'rhkaerduobytsmezllpe',policyId:policy.policyId,
  policySHA256,sourcePermissionSHA256:policy.sourcePermissionSHA256,publicId:policy.publicId,endpoint:ENDPOINT,memberId,entitlementRevision,requestId,
  issuedAt,expiresAt,priceCredits:policy.priceCredits,maximumRequests:1,maximumCredits:policy.maximumCredits,
  standingOwnerApprovalRef:policy.standingOwnerApprovalRef,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:policy.devicePersistence};
 return signedTLSLeafMetadata(payload,{signingKey,signerCertificateChainDER});
}
export function verifyMemberCourseRequestPermissionV2(envelope,{peerLeafDER,expected={},now=Date.now()}={}){
 const p=verifyTLSLeafMetadata(envelope,{peerLeafDER,now,maxBytes:8192});
 if(!exact(p,REQUEST_PERMISSION_KEYS)||p.schemaVersion!==MEMBER_COURSE_REQUEST_PERMISSION_V2||p.environment!=='development'||p.projectRef!=='rhkaerduobytsmezllpe'||
    !ID.test(p.policyId??'')||!SHA.test(p.policySHA256??'')||!SHA.test(p.sourcePermissionSHA256??'')||!ID.test(p.publicId??'')||p.endpoint!==ENDPOINT||
    !UUID.test(p.memberId??'')||!Number.isSafeInteger(p.entitlementRevision)||p.entitlementRevision<1||!UUID.test(p.requestId??'')||
    !Number.isSafeInteger(p.issuedAt)||p.issuedAt>now||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now||p.expiresAt-p.issuedAt>5*60_000||
    !Number.isInteger(p.priceCredits)||p.priceCredits<1||p.priceCredits>3||!Number.isInteger(p.maximumCredits)||p.maximumCredits<p.priceCredits||p.maximumCredits>3||
    p.maximumRequests!==1||!ID.test(p.standingOwnerApprovalRef??'')||p.noRetry!==true||p.watchTransfer!==false||p.serverPersistence!==false||typeof p.devicePersistence!=='boolean')
  throw Error('MEMBER_COURSE_PERMISSION_INVALID');
 for(const [key,value] of Object.entries(expected))if(value!==undefined&&p[key]!==value)throw Error('MEMBER_COURSE_PERMISSION_BINDING_MISMATCH');
 return p;
}
export function issueMemberCourseDeliveryReceiptV2({policy,policySHA256,memberId,entitlementRevision,requestId,fetchedAt,displayUntil,signingKey,signerCertificateChainDER}={}){
 if(!policy||!SHA.test(policySHA256??'')||!UUID.test(memberId??'')||!Number.isSafeInteger(entitlementRevision)||entitlementRevision<1||!UUID.test(requestId??'')||
    !Number.isSafeInteger(fetchedAt)||!Number.isSafeInteger(displayUntil)||displayUntil<=fetchedAt||displayUntil>policy.expiresAt||
    displayUntil>policy.sourcePermissionExpiresAt||!Buffer.isBuffer(signingKey))throw Error('MEMBER_COURSE_DELIVERY_RECEIPT_INPUT_INVALID');
 return signedTLSLeafMetadata({schemaVersion:MEMBER_COURSE_DELIVERY_RECEIPT_V2,environment:'development',projectRef:'rhkaerduobytsmezllpe',
  policyId:policy.policyId,policySHA256,sourcePermissionSHA256:policy.sourcePermissionSHA256,publicId:policy.publicId,endpoint:ENDPOINT,
  memberId,entitlementRevision,requestId,licenseEvidenceRef:policy.licenseEvidenceRef,nativeReviewSHA256:policy.nativeReviewSHA256,
  associationSourceSHA256:policy.associationSourceSHA256,nativeIntegrationCommit:policy.nativeIntegrationCommit,membershipRule:policy.membershipRule,
  sourceClass:policy.sourceClass,fetchedAt,displayUntil,policyExpiresAt:policy.expiresAt,sourcePermissionExpiresAt:policy.sourcePermissionExpiresAt,
  courseExpiresAt:policy.sourceRetentionExpiresAt,priceCredits:policy.priceCredits,maximumCredits:policy.maximumCredits,maximumRequests:1,
  noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:policy.devicePersistence},
  {signingKey,signerCertificateChainDER});
}

async function ensurePrivateDirectory(path){
 await mkdir(path,{recursive:true,mode:0o700});const s=await lstat(path);
 if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid())throw Error('COURSE_LEDGER_UNSAFE');
}
async function reserveOnce(dir,policy,memberScope,requestId,now){
 const memberHash=digest(Buffer.from(memberScope)),requestHash=digest(Buffer.from(requestId));
 const policyHash=digest(Buffer.from(policy.envelopeBytes));
 const name=`${policy.publicId}.${memberHash}.${policyHash}.dispatch.json`,path=join(dir,name);
 const record={schemaVersion:'soulgolf.member-course-dispatch-ledger.v1',policyId:policy.policyId,policySHA256:policyHash,
  publicId:policy.publicId,memberScopeSHA256:memberHash,requestIdSHA256:requestHash,issuedAt:now,
  maximumRequests:1,maximumCredits:policy.maximumCredits,state:'dispatch-intent-no-retry'};
 let fd;try{fd=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);}
 catch(e){if(e.code==='EEXIST')return false;throw e;}
 try{await fd.writeFile(JSON.stringify(record)+'\n');await fd.sync();}finally{await fd.close();}
 return true;
}

/**
 * Dependencies are trusted Development composition, never request input:
 * - verifyMember(accessToken) calls Supabase Auth and returns its UUID.
 * - resolveEntitlement(memberId) reads the authoritative membership projection.
 * - resolveSignedPolicy(publicId) loads a server-held signed source/spend policy.
 * - prepareRequestPermission signs a short-lived member/entitlement/request scope.
 * - dispatchAuthorizedCourse performs exactly one provider call after every gate.
 *
 * A missing policy/permission returns 423 before provider credentials are read.
 */
export function createMemberCourseAcquisitionV2Handler({
 verifyMember,resolveEntitlement,resolveSignedPolicy,pinnedPolicyCA,prepareRequestPermission,
 resolveSourcePermission,verifySourcePermission,verifyRequestPermission,verifyDeliveryMetadata,
 dispatchAuthorizedCourse,ledgerDirectory,now=Date.now,
 onStage=()=>{},
}={}){
 if(![verifyMember,resolveEntitlement,resolveSignedPolicy,resolveSourcePermission,verifySourcePermission,prepareRequestPermission,verifyRequestPermission,
      verifyDeliveryMetadata,dispatchAuthorizedCourse,now,onStage].every(x=>typeof x==='function')||
    !Buffer.isBuffer(pinnedPolicyCA)||typeof ledgerDirectory!=='string'||!ledgerDirectory.startsWith('/'))throw Error('MEMBER_COURSE_V2_DEPENDENCIES_REQUIRED');
 return async(req,res)=>{
  let providerDispatchAttempted=false;
  const stage=(name,code)=>{try{onStage({stage:name,code,providerRequests:providerDispatchAttempted?1:0,paidRequestsAuthorized:providerDispatchAttempted?1:0});}catch{}};
  const send=(status,code)=>{if(res.headersSent||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json',...noStore});res.end(JSON.stringify({available:false,error:code,providerRequests:0,paidRequestsAuthorized:0}));};
  let body,accessToken,member,entitlement,policyEnvelope,sourcePermission,sourcePermissionHeader=null,permission,providerResult;
  try{
   if(req.method!=='POST'||req.url!==MEMBER_COURSE_ACQUISITION_V2_ROUTE){send(404,'NOT_FOUND');return;}
   if(req.headers.origin||req.headers['sec-fetch-mode']){send(403,'ORIGIN_NOT_ALLOWED');return;}
   const auth=req.headers.authorization;
   if(typeof auth!=='string'||auth.length>16384||!/^Bearer [A-Za-z0-9._~-]+$/.test(auth)){stage('auth','missing_or_malformed');send(401,'AUTH_REQUIRED');return;}
   accessToken=auth.slice(7);stage('auth','verification_started');
   member=await verifyMember(accessToken);
   if(!UUID.test(member?.id??'')){stage('auth','rejected');send(401,'AUTH_REQUIRED');return;}
   let text='';for await(const chunk of req){text+=chunk.toString('utf8');if(Buffer.byteLength(text)>2048){send(400,'REQUEST_BOUND');return;}}
   try{body=JSON.parse(text);}catch{send(400,'INVALID_REQUEST');return;}finally{text='';}
   if(!exact(body,['publicId','requestId'])||!ID.test(body.publicId??'')||!UUID.test(body.requestId??'')){send(400,'INVALID_REQUEST');return;}
   const checkedAt=now();stage('entitlement','lookup_started');
   entitlement=await resolveEntitlement(member.id);
   if(entitlement?.active!==true||entitlement.memberScope!==member.id||!Number.isSafeInteger(entitlement.revision)||entitlement.revision<1||
      !Number.isSafeInteger(entitlement.accessUntil)||entitlement.accessUntil<=checkedAt){stage('entitlement','inactive');send(403,'MEMBERSHIP_REQUIRED');return;}
   stage('entitlement','active');
   policyEnvelope=await resolveSignedPolicy(body.publicId);
   if(!policyEnvelope){stage('source_permission','missing');send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   let policy;
   try{policy=validatePolicy(policyEnvelope,{pinnedCA: pinnedPolicyCA,publicId:body.publicId,now:checkedAt});}
   catch{stage('source_permission','invalid');send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   policy.envelopeBytes=Buffer.from(policyEnvelope.payloadBase64,'base64');
   try{sourcePermission=await resolveSourcePermission(policy.sourcePermissionSHA256);}catch{sourcePermission=null;}
   let verifiedSource;
   try{verifiedSource=await verifySourcePermission(sourcePermission,{policy,publicId:body.publicId,now:checkedAt});}
   catch{verifiedSource=null;}
   if(!verifiedSource||verifiedSource.valid!==true||verifiedSource.publicId!==policy.publicId||verifiedSource.endpoint!==ENDPOINT||
      verifiedSource.sourcePermissionSHA256!==policy.sourcePermissionSHA256||verifiedSource.sourceClass!=='STRACKA_INTERNAL'||
    verifiedSource.serverPersistence!==false||verifiedSource.devicePersistence!==policy.devicePersistence||verifiedSource.watchTransfer!==false||
      verifiedSource.noAITransfer!==true||!Number.isSafeInteger(verifiedSource.expiresAt)||verifiedSource.expiresAt<=checkedAt||
      verifiedSource.retentionExpiresAt!==policy.sourceRetentionExpiresAt){
    policy.envelopeBytes.fill(0);stage('source_permission','rejected');send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;
   }
   if(policy.devicePersistence){sourcePermissionHeader=Buffer.from(JSON.stringify(sourcePermission)).toString('base64');if(sourcePermissionHeader.length>16384){policy.envelopeBytes.fill(0);send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}}
   if(verifiedSource.expiresAt<policy.sourcePermissionExpiresAt||
      (policy.devicePersistence&&verifiedSource.retentionExpiresAt<=checkedAt)){policy.envelopeBytes.fill(0);send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   if(policy.sourcePermissionExpiresAt<=checkedAt||policy.expiresAt<=checkedAt){stage('source_permission','expired');send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   const expiry=Math.min(entitlement.accessUntil,policy.expiresAt,policy.sourcePermissionExpiresAt,verifiedSource.expiresAt,checkedAt+5*60_000);
   if(expiry<=checkedAt){send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   const policySHA256=digest(policy.envelopeBytes);
   permission=await prepareRequestPermission({policy,policySHA256,memberId:member.id,entitlementRevision:entitlement.revision,
    entitlementExpiresAt:entitlement.accessUntil,requestId:body.requestId,issuedAt:checkedAt,expiresAt:expiry});
   const verified=await verifyRequestPermission(permission,{expected:{publicId:policy.publicId,policyId:policy.policyId,
    policySHA256,sourcePermissionSHA256:policy.sourcePermissionSHA256,endpoint:ENDPOINT,memberId:member.id,
    entitlementRevision:entitlement.revision,requestId:body.requestId,priceCredits:policy.priceCredits,maximumRequests:1,
    maximumCredits:policy.maximumCredits,standingOwnerApprovalRef:policy.standingOwnerApprovalRef,noRetry:true,
    watchTransfer:false,serverPersistence:false,devicePersistence:policy.devicePersistence},now:checkedAt});
   if(!verified||verified.publicId!==body.publicId||verified.memberId!==member.id||verified.entitlementRevision!==entitlement.revision||
      verified.policySHA256!==policySHA256||verified.sourcePermissionSHA256!==policy.sourcePermissionSHA256||
      verified.requestId!==body.requestId||verified.expiresAt>expiry||verified.expiresAt<=checkedAt){send(423,'COURSE_AUTHORIZATION_UNAVAILABLE');return;}
   await ensurePrivateDirectory(ledgerDirectory);
   const reserved=await reserveOnce(ledgerDirectory,{...policy,envelopeBytes:policy.envelopeBytes},member.id,body.requestId,checkedAt);
   policy.envelopeBytes.fill(0);
   if(!reserved){stage('dispatch','already_consumed');send(409,'REQUEST_ALREADY_CONSUMED');return;}
   const currentMember=await verifyMember(accessToken),currentEntitlement=await resolveEntitlement(member.id);
   if(currentMember?.id!==member.id||currentEntitlement?.active!==true||currentEntitlement.memberScope!==member.id||
      currentEntitlement.revision!==entitlement.revision||!Number.isSafeInteger(currentEntitlement.accessUntil)||currentEntitlement.accessUntil<=now()){
    stage('dispatch','member_or_entitlement_changed');send(403,'MEMBERSHIP_REQUIRED');return;
   }
   // One invocation only. The dispatcher must validate the signed permission
   // again immediately before credential read and provider dispatch.
   stage('dispatch','intent_reserved');
   providerDispatchAttempted=true;
   providerResult=await dispatchAuthorizedCourse({permission,verifiedPermission:verified,publicId:policy.publicId,
    endpoint:ENDPOINT,requestId:body.requestId,memberId:member.id,entitlementRevision:entitlement.revision,policy,policySHA256,
    maximumCredits:policy.maximumCredits,signal:req.signal});
   const bytes=Buffer.isBuffer(providerResult?.body)?providerResult.body:null;
   let validJSON=false;try{const parsed=JSON.parse(bytes?.toString('utf8')??'');validJSON=!!parsed&&typeof parsed==='object'&&!Array.isArray(parsed);}catch{}
   if(providerResult?.status!==200||!bytes||bytes.length===0||bytes.length>8*1024*1024||!validJSON||
      !providerResult.signedEnvelope||typeof providerResult.signedEnvelope!=='object'||
      !providerResult.signedRequestPermission||typeof providerResult.signedRequestPermission!=='object'||
      !Number.isSafeInteger(providerResult.fetchedAt)||!Number.isSafeInteger(providerResult.displayUntil)||
      providerResult.fetchedAt<checkedAt||providerResult.displayUntil<=providerResult.fetchedAt||providerResult.displayUntil>expiry||
      providerResult.courseExpiresAt!==policy.sourceRetentionExpiresAt){bytes?.fill(0);send(502,'COURSE_RESPONSE_INVALID');return;}
   const delivery=await verifyDeliveryMetadata({signedEnvelope:providerResult.signedEnvelope,
    signedRequestPermission:providerResult.signedRequestPermission,expected:{publicId:policy.publicId,memberId:member.id,
     requestId:body.requestId,sourcePermissionSHA256:policy.sourcePermissionSHA256,policyId:policy.policyId,policySHA256,
     fetchedAt:providerResult.fetchedAt,displayUntil:providerResult.displayUntil,courseExpiresAt:policy.sourceRetentionExpiresAt,
     devicePersistence:policy.devicePersistence},now:now()});
   if(delivery?.valid!==true||delivery.publicId!==policy.publicId||delivery.memberId!==member.id||delivery.requestId!==body.requestId||
      delivery.sourcePermissionSHA256!==policy.sourcePermissionSHA256||delivery.policyId!==policy.policyId||
      delivery.policySHA256!==policySHA256||
      delivery.fetchedAt!==providerResult.fetchedAt||delivery.displayUntil!==providerResult.displayUntil||
      delivery.courseExpiresAt!==policy.sourceRetentionExpiresAt||delivery.devicePersistence!==policy.devicePersistence){bytes.fill(0);send(502,'COURSE_RESPONSE_INVALID');return;}
   const envelopeHeader=Buffer.from(JSON.stringify(providerResult.signedEnvelope)).toString('base64');
   const permissionHeader=Buffer.from(JSON.stringify(providerResult.signedRequestPermission)).toString('base64');
   if(envelopeHeader.length>8192||permissionHeader.length>8192){bytes.fill(0);send(502,'COURSE_RESPONSE_INVALID');return;}
   res.writeHead(200,{'Content-Type':'application/json',...noStore,
    'X-SoulGolf-Complete-Course-Envelope':envelopeHeader,
    'X-SoulGolf-Complete-Course-Permission':permissionHeader,
    ...(sourcePermissionHeader?{'X-SoulGolf-Device-Cache-Permission':sourcePermissionHeader}:{}),
    'X-SoulGolf-Device-Persistence':policy.devicePersistence?'enabled':'disabled','X-SoulGolf-Fetched-At':String(providerResult.fetchedAt),
    'X-SoulGolf-Display-Until':String(providerResult.displayUntil),'X-SoulGolf-Course-Expires-At':String(policy.sourceRetentionExpiresAt)});
   res.end(bytes);bytes.fill(0);stage('dispatch','response_streamed_to_iphone');
  }catch{
   stage('dispatch','failed_no_retry');send(503,'COURSE_SERVICE_UNAVAILABLE');
  }finally{
   if(Buffer.isBuffer(providerResult?.body))providerResult.body.fill(0);
   body=null;accessToken='';member=null;entitlement=null;policyEnvelope=null;sourcePermission=null;permission=null;providerResult=null;
  }
 };
}
