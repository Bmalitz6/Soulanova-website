import {createHash,createPrivateKey,createPublicKey,X509Certificate} from 'node:crypto';
import {dirname} from 'node:path';
import {prepareDeviceCacheCourseSlots,createDeviceCacheAccessRuntimeHandler} from './serve-device-course-cache-access.mjs';
import {privateRead} from './issue-synthetic-device.mjs';
import {verifySignedMetadata} from './development-enrollment-v2.mjs';
import {verifyDeviceCachePermission} from './course-device-cache-authority.mjs';

export const CANDIDATE_SERVICE_CACHE_SCHEMA='soulgolf.device-course-cache-access-service.v1';
export const DEVELOPMENT_PROJECT_REF='rhkaerduobytsmezllpe';
const SHA=/^[a-f0-9]{64}$/;
const sha=value=>createHash('sha256').update(value).digest('hex');
const onlyKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());

/** Prepare the Development cache handler from service issuer trust and the
 * trusted enrollment resolver. No member profile, active enrollment row,
 * course permission, or account binding is read during preparation. Those
 * checks remain mandatory in createDeviceCacheAccessHandler per request. */
export async function prepareCandidateServiceCacheAccess(config,{now=Date.now(),readPrivateFile=privateRead,
  verifyHostedReceipt,resolveActiveEnrollment,publicAnonKey,createHandler=createDeviceCacheAccessRuntimeHandler}={}){
 const keys=['schemaVersion','environment','projectRef','ownerCacheImplementationApproved','serviceOrigin','issuerCertificateFile',
  'issuerPrivateKeyFile','issuerCertificateSHA256','receiptCACertificateFile','postflightReceiptFile','postflightReceiptSHA256',
  'registrationContractSHA256','replacementContractSHA256','courses'];
 if(!onlyKeys(config,keys)||config.schemaVersion!==CANDIDATE_SERVICE_CACHE_SCHEMA||config.environment!=='development'||
    config.projectRef!==DEVELOPMENT_PROJECT_REF||config.ownerCacheImplementationApproved!==true||
    config.serviceOrigin!=='https://golf-dev.soulanova.com'||
    ![config.issuerCertificateFile,config.issuerPrivateKeyFile,config.receiptCACertificateFile,config.postflightReceiptFile].every(x=>typeof x==='string'&&x.startsWith('/'))||
    !SHA.test(config.issuerCertificateSHA256??'')||!SHA.test(config.postflightReceiptSHA256??'')||
    !SHA.test(config.registrationContractSHA256??'')||!SHA.test(config.replacementContractSHA256??'')||
     !Array.isArray(config.courses)||typeof resolveActiveEnrollment!=='function'||typeof verifyHostedReceipt!=='function'||typeof createHandler!=='function')
  throw Error('CANDIDATE_SERVICE_CACHE_CONFIG_INVALID');
 const courseIds=new Set();
 for(const item of config.courses){
  if(!onlyKeys(item,['publicId','dynamicInitialPermission'])||!/^[-A-Za-z0-9_:]{1,150}$/.test(item.publicId||'')||
     item.dynamicInitialPermission!==true||courseIds.has(item.publicId))throw Error('CANDIDATE_SERVICE_CACHE_COURSE_SCOPE_INVALID');
  courseIds.add(item.publicId);
 }
 const [caBytes,privateBytes,receiptCaBytes,receiptBytes]=await Promise.all([
  readPrivateFile(config.issuerCertificateFile),readPrivateFile(config.issuerPrivateKeyFile),
  readPrivateFile(config.receiptCACertificateFile),readPrivateFile(config.postflightReceiptFile),
 ]);
 const ca=new X509Certificate(caBytes),key=createPrivateKey(privateBytes),receiptCA=new X509Certificate(receiptCaBytes);
 try{
  if(!ca.ca||sha(ca.raw)!==config.issuerCertificateSHA256||
     !createPublicKey(key).export({format:'der',type:'spki'}).equals(ca.publicKey.export({format:'der',type:'spki'})))
    throw Error('CANDIDATE_SERVICE_CACHE_ISSUER_INVALID');
  if(!receiptCA.ca)throw Error('CANDIDATE_SERVICE_CACHE_RECEIPT_TRUST_INVALID');
  if(sha(receiptBytes)!==config.postflightReceiptSHA256)throw Error('CANDIDATE_SERVICE_CACHE_RECEIPT_HASH_INVALID');
  const receipt=await verifyHostedReceipt(JSON.parse(receiptBytes.toString('utf8')),{caDER:receiptCA.raw,now});
  if(receipt?.schemaVersion!=='soulgolf.device-course-cache-binding-hosted-postflight.v3'||
     receipt.environment!=='development'||receipt.projectRef!==DEVELOPMENT_PROJECT_REF||receipt.edgeHandlerVersion!==18||
     receipt.edgeHandlerStatus!=='ACTIVE'||receipt.jwtVerified!==true||receipt.registrationContractSHA256!==config.registrationContractSHA256||
     receipt.replacementContractSHA256!==config.replacementContractSHA256||receipt.coursePayloadStored!==false)
    throw Error('CANDIDATE_SERVICE_CACHE_POSTFLIGHT_MISMATCH');
  const cacheConfig={schemaVersion:'soulgolf.device-course-cache-access-server.v1',ownerCacheImplementationApproved:true,
    listenHost:'127.0.0.1',listenPort:8449,watchDirectV3Only:true,courses:config.courses};
  const slots=await prepareDeviceCacheCourseSlots(cacheConfig,{ca,profile:null,now,readPrivate:readPrivateFile,dynamicEnrollment:true});
  const permissionsByDigest=new Map();
  const registerPermission=({publicId,signedPermission,clientCertificateSHA256=null,coursePolicySHA256,associationSourceSHA256,nativeIntegrationCommit}={})=>{
   const p=verifyDeviceCachePermission(signedPermission,ca.raw),issuedAt=Date.now();
   if(p.publicId!==publicId||p.watchTransfer!==false||p.acquisitionPolicySHA256!==coursePolicySHA256||
      p.associationSourceSHA256!==associationSourceSHA256||p.nativeIntegrationCommit!==nativeIntegrationCommit||
      issuedAt<p.requestNotBefore||issuedAt>=p.requestNotAfter)throw Error('CACHE_DYNAMIC_PERMISSION_BINDING_INVALID');
   const digest=sha(Buffer.from(signedPermission.payloadBase64,'base64'));
   for(const [id,value]of permissionsByDigest)if(value.expiresAt<=issuedAt)permissionsByDigest.delete(id);
   if(!permissionsByDigest.has(digest)&&permissionsByDigest.size>=32)throw Error('CACHE_DYNAMIC_PERMISSION_REGISTRY_FULL');
   permissionsByDigest.set(digest,{publicId,signedPermission,clientCertificateSHA256,expiresAt:p.requestNotAfter});
   slots.set(publicId,{publicId,dynamicInitialPermission:true,clientCertificateSHA256});
   return digest;
  };
  const resolvePermission=({publicId,permissionSHA256,clientCertificateSHA256}={})=>{
   const item=typeof permissionSHA256==='string'?permissionsByDigest.get(permissionSHA256):null;
   if(item&&item.publicId===publicId&&item.expiresAt>Date.now()&&item.clientCertificateSHA256===clientCertificateSHA256)return item;
   return null;
  };
  const runtime={profile:null,ca,slots,permissionsByDigest,registerPermission,resolvePermission,
   tlsDirectory:dirname(config.issuerPrivateKeyFile),signingKeyFile:config.issuerPrivateKeyFile,
   trustedEnrollmentResolver:resolveActiveEnrollment,listenUntil:Date.parse(ca.validTo),providerRequests:0,paidRequestsAuthorized:0,
   hostedReceipt:{schemaVersion:receipt.schemaVersion,edgeHandlerVersion:receipt.edgeHandlerVersion,
    bundleSHA256:receipt.edgeHandlerBundleSHA256,entrypointSHA256:receipt.edgeHandlerEntrypointSHA256,
    registrationContractSHA256:receipt.registrationContractSHA256,replacementContractSHA256:receipt.replacementContractSHA256}};
  return Object.freeze({runtime,handler:await createHandler(runtime,{resolveActiveEnrollment,publicAnonKey}),
   handlerPrepared:true,memberEnrollmentRead:false,coursePermissionRead:false,authorizationAttempted:false,providerRequests:0,paidRequestsAuthorized:0});
 }finally{privateBytes.fill(0);}
}
