// Additive device-only cache authority. Never upgrades an old transient policy or fetches data.
// Signature verification requires the independently pinned CA; trusted native context is not JS input.
import {verifySignedMetadata,signedMetadata} from './development-enrollment-v2.mjs';
import {createHash} from 'node:crypto';
export const DEVICE_CACHE_YEAR_MS=365*24*60*60*1000;
export const DEVICE_CACHE_OWNER_EVIDENCE='OWNER-DEVICE-CACHE-SECTION1-20261119';
export const DEVICE_CACHE_TERMS_URL='https://golfintelligence.com/terms-of-use/';
const id=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,150}$/.test(x),sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),time=x=>Number.isSafeInteger(x)&&x>=0,seq=x=>Number.isSafeInteger(x)&&x>=0;
const validAttribution=a=>!!a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).sort().join(',')==='disclosure,providerName'&&
 typeof a.providerName==='string'&&a.providerName.length>0&&a.providerName.length<=150&&
 typeof a.disclosure==='string'&&a.disclosure.length>0&&a.disclosure.length<=300&&
 !/[\u0000-\u001f\u007f]/.test(a.providerName+a.disclosure);
export function validateDeviceCachePermission(p){
 if(p?.schemaVersion!=='soulgolf.device-course-cache-permission.v1'||!id(p.publicId)||!id(p.memberScope)||!id(p.installationScope)||!sha(p.acquisitionPolicySHA256)||!sha(p.associationSourceSHA256)||!/^[a-f0-9]{40}$/.test(p.nativeIntegrationCommit??'')||p.endpoint!=='/courses/getCourseGroupDetail'||p.sourceClass!=='STRACKA_INTERNAL')throw Error('CACHE_COURSE_MEMBER_DEVICE_ACQUISITION_BINDING');
 // Legacy V1 phone-cache permissions may omit this field. Every newly prepared
 // acquisition permission includes it explicitly, and a permission that does
 // include it may never grant Watch transfer through this acquisition path.
 if(p.watchTransfer!==undefined&&p.watchTransfer!==false)throw Error('CACHE_WATCH_TRANSFER_MUST_BE_DISABLED');
 if(!time(p.issuedAt)||!time(p.requestNotBefore)||!time(p.requestNotAfter)||p.requestNotBefore<p.issuedAt||p.requestNotAfter<=p.requestNotBefore||p.requestNotAfter-p.requestNotBefore>1800000||p.maximumRetentionMs!==DEVICE_CACHE_YEAR_MS)throw Error('CACHE_SEPARATE_ACQUISITION_AND_RETENTION');
 if(p.ownerEvidenceRef!==DEVICE_CACHE_OWNER_EVIDENCE||p.termsURL!==DEVICE_CACHE_TERMS_URL||p.permittedRepresentation!=='soulgolf.complete-course-normalized.v1'||p.devicePersistence!==true||p.serverPersistence!==false||p.deviceBackup!==false||p.noAITransfer!==true||p.paidRequestsAuthorized!==0)throw Error('CACHE_DEVICE_ONLY_LICENSE_SCOPE');
 // Legacy cache permits remain valid for ordinary phone cache reads. A new
 // Watch-capable permit must carry explicit caller-supplied attribution and
 // the hash of its approved provider evidence; no wording is defaulted here.
 if(p.attribution!==undefined||p.attributionSourceEvidenceSHA256!==undefined){
  if(!validAttribution(p.attribution)||!sha(p.attributionSourceEvidenceSHA256))throw Error('CACHE_PROVIDER_ATTRIBUTION_INVALID');
 }
 return p;
}
export function createDeviceCachePermission(input){return validateDeviceCachePermission({schemaVersion:'soulgolf.device-course-cache-permission.v1',...input,watchTransfer:false,sourceClass:'STRACKA_INTERNAL',endpoint:'/courses/getCourseGroupDetail',maximumRetentionMs:DEVICE_CACHE_YEAR_MS,ownerEvidenceRef:DEVICE_CACHE_OWNER_EVIDENCE,termsURL:DEVICE_CACHE_TERMS_URL,permittedRepresentation:'soulgolf.complete-course-normalized.v1',devicePersistence:true,serverPersistence:false,deviceBackup:false,noAITransfer:true,paidRequestsAuthorized:0});}
export function signDeviceCachePermission(input,key){return signedMetadata(createDeviceCachePermission(input),key);}
export function verifyDeviceCachePermission(signed,independentlyPinnedCA){
 const permission=validateDeviceCachePermission(verifySignedMetadata(signed,independentlyPinnedCA,16384));
 if(!signed||typeof signed.payloadBase64!=='string')throw Error('CACHE_PERMISSION_ENVELOPE_INVALID');
 const bytes=Buffer.from(signed.payloadBase64,'base64');if(bytes.toString('base64')!==signed.payloadBase64)throw Error('CACHE_PERMISSION_ENVELOPE_INVALID');
 return Object.freeze({...permission,signedEnvelopeSHA256:createHash('sha256').update(bytes).digest('hex')});
}
export function createDeviceCacheRecord(permission,{fetchedAt,normalizedSHA256,providerUpdateSequence=0}){
 const p=validateDeviceCachePermission(permission);if(!time(fetchedAt)||fetchedAt<p.requestNotBefore||fetchedAt>=p.requestNotAfter||!sha(normalizedSHA256)||!seq(providerUpdateSequence))throw Error('CACHE_FETCH_PROVENANCE_REQUIRED');
 return {schemaVersion:'soulgolf.course-device-cache-record.v1',publicId:p.publicId,memberScope:p.memberScope,installationScope:p.installationScope,acquisitionPolicySHA256:p.acquisitionPolicySHA256,associationSourceSHA256:p.associationSourceSHA256,fetchedAt,expiresAt:fetchedAt+p.maximumRetentionMs,normalizedSHA256,providerUpdateSequence,representation:p.permittedRepresentation};
}
// access is independently signed active-account/member/subscription evidence, with its original deadline.
// Its expiry SUSPENDS reads, not deletes valid retained data. Termination/update/retention expiry purge.
// Signed status freshness policy belongs to existing account service; no arbitrary 30min cache lifetime.
export function deviceCacheDecision({permission,record,access,context,now,operation='read'}){
 const denied=(reason,purge=false)=>({allowed:false,reason,purge,paidRequestAllowed:false});
 try{validateDeviceCachePermission(permission);}catch{return denied('invalid-cache-permission',true);}
 const p=permission,r=record,c=context,a=access;
 if(!time(now)||!c||!id(c.memberScope)||!id(c.installationScope)||!seq(c.minimumEntitlementSequence)||!seq(c.minimumUpdateSequence)||!time(c.lastTrustedTime)||now<c.lastTrustedTime)return denied('trusted-context-or-clock');
 if(r?.schemaVersion!=='soulgolf.course-device-cache-record.v1'||r.publicId!==p.publicId||r.memberScope!==p.memberScope||r.installationScope!==p.installationScope||r.acquisitionPolicySHA256!==p.acquisitionPolicySHA256||r.associationSourceSHA256!==p.associationSourceSHA256||r.representation!==p.permittedRepresentation||!sha(r.normalizedSHA256)||!time(r.fetchedAt)||r.fetchedAt<p.requestNotBefore||r.fetchedAt>=p.requestNotAfter||r.expiresAt!==r.fetchedAt+DEVICE_CACHE_YEAR_MS||!seq(r.providerUpdateSequence))return denied('cache-record-provenance',true);
 if(now<p.issuedAt||now<r.fetchedAt)return denied('trusted-context-or-clock');
 if(c.memberScope!==p.memberScope||c.installationScope!==p.installationScope)return denied('member-or-device-mismatch');
 if(c.terminated===true)return denied('subscription-terminated',true);
 if(now>=r.expiresAt)return denied('retention-expired',true);
 if(r.providerUpdateSequence!==c.minimumUpdateSequence)return denied('provider-update',true);
 if(a?.schemaVersion!=='soulgolf.course-cache-access.v1'||a.publicId!==p.publicId||a.memberScope!==p.memberScope||a.installationScope!==p.installationScope||!seq(a.sequence)||!seq(a.providerUpdateSequence)||a.sequence<c.minimumEntitlementSequence||!time(a.checkedAt)||!time(a.validUntil)||a.checkedAt>now||a.validUntil<=a.checkedAt)return denied('invalid-access-proof');
 if(a.providerUpdateSequence!==r.providerUpdateSequence)return denied('provider-update',true);
 if(a.subscriptionActive!==true||a.accountActive!==true||a.memberActive!==true)return denied('subscription-account-or-member-inactive',true);
 if(now>=a.validUntil)return denied('access-proof-expired');
 if(operation!=='read'&&operation!=='write')return denied('invalid-operation');
 if(operation==='write'&&(now>=p.requestNotAfter||now<r.fetchedAt))return denied('initial-acquisition-expired');
 return {allowed:true,reason:'valid-member-device-course-cache',purge:false,cacheExpiresAt:r.expiresAt,accessValidUntil:a.validUntil,paidRequestAllowed:false};
}
export function verifyDeviceCacheAccess(signed,independentlyPinnedCA){return verifySignedMetadata(signed,independentlyPinnedCA,16384);}
