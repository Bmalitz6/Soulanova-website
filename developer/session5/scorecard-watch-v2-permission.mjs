// Separate signed allowlist for Session 3's ephemeral scorecard Watch V2.
// Does not issue provider requests or persist licensed data.
import {createHash, X509Certificate} from 'node:crypto';
import {signedMetadata, verifySignedMetadata} from './development-enrollment-v2.mjs';
import {verifyDeviceCachePermission,verifyDeviceCacheAccess} from './course-device-cache-authority.mjs';
import {verifyDeviceCacheAcquisition} from './course-device-cache-acquisition.mjs';

export const SCORECARD_WATCH_V2 = 'soulgolf.scorecard-watch.v2';
export const SCORECARD_WATCH_V2_ENVELOPE_ALGORITHM = 'ECDSA-SHA256';
export const SCORECARD_WATCH_FIELDS = Object.freeze([
  'course.id','course.name','tee.id','tee.name','hole.id','hole.number','hole.par','hole.scorecardDistance','hole.distanceUnit'
]);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=150&&!/[\u0000-\u001f]/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');

export function createScorecardWatchV2Permission(input){
  const p={schemaVersion:SCORECARD_WATCH_V2,memberScope:input.memberScope,phoneInstallationScope:input.phoneInstallationScope,watchInstallationScope:input.watchInstallationScope,pairingBindingSHA256:input.pairingBindingSHA256,pairGeneration:input.pairGeneration,pairRevision:input.pairRevision,roundId:input.roundId,roundRevision:input.roundRevision,sequence:input.sequence,course:{id:input.course.id,name:input.course.name},tee:{id:input.tee.id,name:input.tee.name},hole:{id:input.hole.id,number:input.hole.number,par:input.hole.par,scorecardDistance:input.hole.scorecardDistance,distanceUnit:input.hole.distanceUnit},sourcePermissionSHA256:input.sourcePermissionSHA256,sourceAcquisitionSHA256:input.sourceAcquisitionSHA256,sourceNormalizedSHA256:input.sourceNormalizedSHA256,sourceFetchedAt:input.sourceFetchedAt,sourceExpiresAt:input.sourceExpiresAt,accessValidUntil:input.accessValidUntil,entitlementRevision:input.entitlementRevision,providerUpdateRevision:input.providerUpdateRevision,issuedAt:input.issuedAt,expiresAt:Math.min(input.expiresAt,input.sourceExpiresAt,input.accessValidUntil),allowedFields:SCORECARD_WATCH_FIELDS,watchPersistence:false,serverPersistence:false,providerRequests:0,paidRequestsAuthorized:0};
  return validateScorecardWatchV2Permission(p,input.issuedAt);
}
export function validateScorecardWatchV2Permission(p,now=Date.now()){
 const keys='schemaVersion memberScope phoneInstallationScope watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence course tee hole sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt accessValidUntil entitlementRevision providerUpdateRevision issuedAt expiresAt allowedFields watchPersistence serverPersistence providerRequests paidRequestsAuthorized'.split(' ');
 if(!exact(p,keys)||p.schemaVersion!==SCORECARD_WATCH_V2)throw Error('SCORECARD_WATCH_V2_SCHEMA');
 if(!['memberScope','phoneInstallationScope','watchInstallationScope','roundId'].every(k=>text(p[k]))||p.phoneInstallationScope===p.watchInstallationScope||!['sequence','pairGeneration','pairRevision','roundRevision'].every(k=>Number.isSafeInteger(p[k])&&p[k]>0))throw Error('SCORECARD_WATCH_V2_BINDING');
 if(!sha(p.pairingBindingSHA256)||!['sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256'].every(k=>sha(p[k])))throw Error('SCORECARD_WATCH_V2_PROVENANCE');
 if(!exact(p.course,['id','name'])||!text(p.course.id)||!text(p.course.name)||!exact(p.tee,['id','name'])||!text(p.tee.id)||!text(p.tee.name)||!exact(p.hole,['id','number','par','scorecardDistance','distanceUnit'])||!text(p.hole.id)||!Number.isInteger(p.hole.number)||p.hole.number<1||p.hole.number>18||!Number.isInteger(p.hole.par)||p.hole.par<3||p.hole.par>6||!Number.isFinite(p.hole.scorecardDistance)||p.hole.scorecardDistance<=0||p.hole.scorecardDistance>1000||!['yd','m'].includes(p.hole.distanceUnit))throw Error('SCORECARD_WATCH_V2_FIELDS');
 if(!['sourceFetchedAt','sourceExpiresAt','accessValidUntil','issuedAt','expiresAt','entitlementRevision','providerUpdateRevision'].every(k=>time(p[k]))||p.sourceFetchedAt>p.issuedAt||p.issuedAt>now+5000||p.sourceExpiresAt<=now||p.accessValidUntil<=now||p.expiresAt<=now||p.expiresAt>p.sourceExpiresAt||p.expiresAt>p.accessValidUntil)throw Error('SCORECARD_WATCH_V2_EXPIRY');
 if(JSON.stringify(p.allowedFields)!==JSON.stringify(SCORECARD_WATCH_FIELDS)||p.watchPersistence!==false||p.serverPersistence!==false||p.providerRequests!==0||p.paidRequestsAuthorized!==0)throw Error('SCORECARD_WATCH_V2_SCOPE');
 return p;
}
export function signScorecardWatchV2Permission(input,key){return signedMetadata(createScorecardWatchV2Permission(input),key);}
export function deriveScorecardWatchV2Permission({signedPermission,signedAcquisition,signedAccess,pinnedCA,source,identity,now=Date.now(),expiresAt}){
 const root=new X509Certificate(pinnedCA),permission=verifyDeviceCachePermission(signedPermission,root.raw),acquisition=verifyDeviceCacheAcquisition(signedAcquisition,root.raw),access=verifyDeviceCacheAccess(signedAccess,root.raw);
 const missing=['course','tee','hole','sourceFetchedAt','normalizedSHA256','entitlementRevision','providerUpdateRevision','phoneInstallationScope','watchInstallationScope','pairingBindingSHA256','roundId','sequence'].filter(k=>source?.[k]===undefined&&identity?.[k]===undefined);
 if(missing.length)throw Object.assign(Error('SCORECARD_WATCH_V2_TRUSTED_SOURCE_MISSING'),{missing});
 if(permission.publicId!==source.publicId||permission.memberScope!==identity.memberScope||permission.installationScope!==identity.phoneInstallationScope||access.publicId!==permission.publicId||access.memberScope!==identity.memberScope||access.installationScope!==identity.phoneInstallationScope||acquisition.publicId!==permission.publicId||acquisition.fetchedAt!==source.sourceFetchedAt)throw Error('SCORECARD_WATCH_V2_SOURCE_BINDING');
 const input={memberScope:identity.memberScope,phoneInstallationScope:identity.phoneInstallationScope,watchInstallationScope:identity.watchInstallationScope,pairingBindingSHA256:identity.pairingBindingSHA256,roundId:identity.roundId,sequence:identity.sequence,course:source.course,tee:source.tee,hole:source.hole,sourcePermissionSHA256:acquisition.permissionSHA256,sourceAcquisitionSHA256:identity.sourceAcquisitionSHA256,sourceNormalizedSHA256:acquisition.normalizedSHA256,sourceFetchedAt:acquisition.fetchedAt,sourceExpiresAt:acquisition.expiresAt,accessValidUntil:access.validUntil,entitlementRevision:access.sequence,providerUpdateRevision:access.providerUpdateSequence,issuedAt:now,expiresAt};
 return createScorecardWatchV2Permission(input);
}
// Session 3 signs/verifies the exact UTF-8 JSON bytes in payloadBase64 using
// Node/OpenSSL SHA-256 ECDSA and canonical standard Base64. signedMetadata has
// the same envelope and byte/signature representation.
export function verifyScorecardWatchV2Permission(signed,pinnedCA,context){
 const ca=new X509Certificate(pinnedCA),p=validateScorecardWatchV2Permission(verifySignedMetadata(signed,ca.raw,16384),context.now);
 if(context.pairingActive!==true||context.revoked===true||context.memberScope!==p.memberScope||context.phoneInstallationScope!==p.phoneInstallationScope||context.watchInstallationScope!==p.watchInstallationScope||context.pairGeneration!==p.pairGeneration||context.pairRevision!==p.pairRevision||context.roundId!==p.roundId||context.roundRevision!==p.roundRevision||context.entitlementRevision!==p.entitlementRevision||context.providerUpdateRevision!==p.providerUpdateRevision||context.sequence>=p.sequence)throw Error('SCORECARD_WATCH_V2_CONTEXT');
 for(const k of ['courseId','teeId','holeId'])if(context[k]!==p[{courseId:'course',teeId:'tee',holeId:'hole'}[k]].id)throw Error('SCORECARD_WATCH_V2_SELECTION');
 return p;
}
