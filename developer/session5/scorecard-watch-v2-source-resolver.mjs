// Metadata-only trusted source resolver. Never opens normalized/raw course cache data.
import {createHash,verify as verifySignature,X509Certificate} from 'node:crypto';
import {verifyDeviceCachePermission,verifyDeviceCacheAccess} from './course-device-cache-authority.mjs';
import {verifyDeviceCacheAcquisition} from './course-device-cache-acquisition.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const missing=(fields)=>Object.assign(Error('SCORECARD_WATCH_V2_TRUSTED_METADATA_MISSING'),{missingFields:fields});
const PROOF_FIELDS='schemaVersion canonicalization purpose challengeId challengeNonceSHA256 challengePayloadSHA256 challengeIssuedAt challengeExpiresAt issuedAt expiresAt memberScope phoneInstallationScope phoneCertificateSHA256 phonePublicKeyX963SHA256 watchInstallationScope pairingBindingSHA256 roundId publicId sourceNormalizedSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil course tee hole allowedFields deviceLocalSource watchPersistence serverPersistence providerRequests paidRequestsAuthorized'.split(' ').sort();
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===[...k].sort().join(',');
export async function verifyDeviceLocalScorecardProof({proof,phoneCertificateDER,context,now=Date.now()}){
 const bad=stage=>{throw Error(`SCORECARD_WATCH_V2_DEVICE_PROOF_INVALID_${stage}`);};
 if(!proof||!exact(proof,['algorithm','payloadBase64','signatureBase64'])||proof.algorithm!=='ECDSA-SHA256'||typeof proof.payloadBase64!=='string'||typeof proof.signatureBase64!=='string'||proof.payloadBase64.length>32768||proof.signatureBase64.length>512)bad('ENVELOPE');
 const bytes=Buffer.from(proof.payloadBase64,'base64');if(!bytes.length||bytes.toString('base64')!==proof.payloadBase64||!context?.challenge||!context?.consumeChallenge)bad('BASE64');
 const sig=Buffer.from(proof.signatureBase64,'base64');if(!sig.length||sig.toString('base64')!==proof.signatureBase64)bad('SIGNATURE_ENCODING');
 const cert=new X509Certificate(phoneCertificateDER),pub=cert.publicKey,p=JSON.parse(bytes.toString('utf8'));
 if(pub.asymmetricKeyType!=='ec'||pub.asymmetricKeyDetails?.namedCurve!=='prime256v1')bad('CERT_TYPE');
 if(!verifySignature('sha256',bytes,pub,sig))bad('SIGNATURE');
 if(!exact(p,PROOF_FIELDS))bad('SCHEMA');
 const hash=b=>createHash('sha256').update(b).digest('hex'),challenge=context.challenge;
 if(p.schemaVersion!=='soulgolf.device-local-scorecard-proof.v1'||p.canonicalization!=='sorted-keys-utf8-v1'||p.purpose!=='soulgolf.scorecard-watch.v2.device-local-proof'||p.challengeId!==challenge.challengeId||p.challengeNonceSHA256!==hash(Buffer.from(challenge.nonceBase64,'base64'))||p.challengePayloadSHA256!==hash(Buffer.from(challenge.payloadBase64,'base64'))||p.challengeIssuedAt!==challenge.issuedAt||p.challengeExpiresAt!==challenge.expiresAt)bad('CHALLENGE');
 const expected={memberScope:context.memberScope,phoneInstallationScope:context.phoneInstallationScope,phoneCertificateSHA256:hash(Buffer.from(phoneCertificateDER)),watchInstallationScope:context.watchInstallationScope,pairingBindingSHA256:context.pairingBindingSHA256,roundId:context.roundId,publicId:context.publicId,sourceNormalizedSHA256:context.sourceNormalizedSHA256,sourcePermissionSHA256:context.sourcePermissionSHA256,sourceAcquisitionSHA256:context.sourceAcquisitionSHA256,sourceFetchedAt:context.sourceFetchedAt,sourceExpiresAt:context.sourceExpiresAt,sourceAccessValidUntil:context.sourceAccessValidUntil};
 for(const [k,v] of Object.entries(expected))if(p[k]!==v)bad(`BINDING_${k.replace(/[^A-Za-z0-9]/g,'_').toUpperCase()}`);
 if(p.phonePublicKeyX963SHA256!==hash(pub.export({format:'der',type:'spki'}))||p.issuedAt>now||p.issuedAt<challenge.issuedAt||now>=challenge.expiresAt||p.expiresAt!==Math.min(challenge.expiresAt,context.sourceExpiresAt,context.sourceAccessValidUntil)||p.expiresAt<=now||p.deviceLocalSource!==true||p.watchPersistence!==false||p.serverPersistence!==false||p.providerRequests!==0||p.paidRequestsAuthorized!==0)bad('EXPIRY_OR_SCOPE');
 if(!Array.isArray(p.allowedFields)||p.allowedFields.join('|')!=='course.id|course.name|tee.id|tee.name|hole.id|hole.number|hole.par|hole.scorecardDistance|hole.distanceUnit'||!exact(p.course,['id','name'])||!exact(p.tee,['id','name'])||!exact(p.hole,['id','number','par','scorecardDistance','distanceUnit']))bad('FIELDS');
 if(!await context.consumeChallenge(challenge.challengeId,hash(Buffer.from(challenge.nonceBase64,'base64')),p.expiresAt))throw Error('SCORECARD_WATCH_V2_CHALLENGE_REPLAY');
 return {courseId:p.publicId,course:p.course,tee:p.tee,hole:p.hole};
}
export function createScorecardWatchV2SourceResolver({pinnedCA,loadCourseMetadata,loadPhoneBinding,loadPairedWatchBinding,loadEntitlement,verifyDeviceLocalScorecardProof,now=Date.now}){
 if(![loadCourseMetadata,loadPhoneBinding,loadPairedWatchBinding,loadEntitlement,verifyDeviceLocalScorecardProof].every(x=>typeof x==='function'))throw Error('SCORECARD_WATCH_V2_RESOLVER_DEPENDENCIES');
 return async({publicId,memberScope,peerCertificateSHA256,signedPermission,signedAcquisition,signedAccess})=>{
  const permission=verifyDeviceCachePermission(signedPermission,pinnedCA),acq=verifyDeviceCacheAcquisition(signedAcquisition,pinnedCA),access=verifyDeviceCacheAccess(signedAccess,pinnedCA),t=now();
  if(permission.publicId!==publicId||permission.memberScope!==memberScope||permission.installationScope===''||acq.publicId!==publicId||acq.permissionSHA256!==hash(Buffer.from(signedPermission.payloadBase64,'base64'))||access.publicId!==publicId||access.memberScope!==memberScope||t>=access.validUntil||t>=acq.expiresAt)throw Error('SCORECARD_WATCH_V2_SOURCE_AUTHORIZATION');
  const [course,phone,watch,entitlement]=await Promise.all([loadCourseMetadata({publicId,memberScope,installationScope:permission.installationScope,permissionSHA256:hash(Buffer.from(signedPermission.payloadBase64,'base64')),acquisitionSHA256:hash(Buffer.from(signedAcquisition.payloadBase64,'base64')),normalizedSHA256:acq.normalizedSHA256,fetchedAt:acq.fetchedAt,expiresAt:acq.expiresAt}),loadPhoneBinding({memberScope,installationScope:permission.installationScope,peerCertificateSHA256}),loadPairedWatchBinding({memberScope,installationScope:permission.installationScope}),loadEntitlement({publicId,memberScope})]);
  const selection=phone?.selection,proof=phone?.scorecardProof;
  const scorecard=proof?await verifyDeviceLocalScorecardProof({proof,phoneCertificateDER:phone.clientCertificateDER,memberScope,publicId,teeId:selection?.teeId,holeId:selection?.holeId,sourceNormalizedSHA256:acq.normalizedSHA256,sourceFetchedAt:acq.fetchedAt,sourceExpiresAt:acq.expiresAt,now:t}):null;
  const required={course:course?.course,tee:scorecard?.tee,hole:scorecard?.hole,sourceNormalizedSHA256:acq.normalizedSHA256,sourceFetchedAt:acq.fetchedAt,phoneInstallationScope:phone?.installationScope,watchInstallationScope:watch?.watchInstallationScope,pairingBindingSHA256:watch?.pairingBindingSHA256,roundId:watch?.roundId,sequence:watch?.sequence,entitlementRevision:entitlement?.revision,providerUpdateRevision:entitlement?.providerUpdateRevision};
  const absent=Object.entries(required).filter(([,v])=>v===undefined||v===null).map(([k])=>k);if(absent.length)throw missing(absent);
  if(phone.memberScope!==memberScope||phone.installationScope!==permission.installationScope||phone.peerCertificateSHA256!==peerCertificateSHA256||watch.memberScope!==memberScope||watch.installationScope!==permission.installationScope||watch.paired!==true||entitlement.active!==true||entitlement.revision!==access.sequence||entitlement.providerUpdateRevision!==access.providerUpdateSequence)throw Error('SCORECARD_WATCH_V2_TRUSTED_IDENTITY_OR_ENTITLEMENT');
  if(!scorecard||scorecard.courseId!==publicId||scorecard.tee.id!==selection.teeId||scorecard.hole.id!==selection.holeId)throw Error('SCORECARD_WATCH_V2_DEVICE_PROOF_SELECTION');
  return {publicId,memberScope,peerCertificateSHA256,pinnedCA,signedProfile:phone.signedProfile,phoneInstallationScope:phone.installationScope,buildPermission:({now:issuedAt})=>({memberScope,phoneInstallationScope:phone.installationScope,watchInstallationScope:watch.watchInstallationScope,pairingBindingSHA256:watch.pairingBindingSHA256,pairGeneration:watch.pairGeneration,pairRevision:watch.pairRevision,roundId:watch.roundId,roundRevision:watch.roundRevision,sequence:watch.roundRevision,course:course.course,tee:scorecard.tee,hole:scorecard.hole,sourcePermissionSHA256:hash(Buffer.from(signedPermission.payloadBase64,'base64')),sourceAcquisitionSHA256:hash(Buffer.from(signedAcquisition.payloadBase64,'base64')),sourceNormalizedSHA256:acq.normalizedSHA256,sourceFetchedAt:acq.fetchedAt,sourceExpiresAt:acq.expiresAt,accessValidUntil:access.validUntil,entitlementRevision:entitlement.revision,providerUpdateRevision:entitlement.providerUpdateRevision,issuedAt,expiresAt:Math.min(access.validUntil,acq.expiresAt,watch.validUntil)}),recheck:async()=>{const [current,pair]=await Promise.all([loadEntitlement({publicId,memberScope}),loadPairedWatchBinding({memberScope,installationScope:permission.installationScope})]);return current?.active===true&&current.revision===entitlement.revision&&current.providerUpdateRevision===entitlement.providerUpdateRevision&&pair?.paired===true&&pair.watchInstallationScope===watch.watchInstallationScope&&pair.roundId===watch.roundId;}};
 };
}

// Route adapter for Session 4's trusted context APIs. Signed envelopes are
// verified against the pinned CA; the database adapter supplies only digests,
// identity, entitlement and original expiry metadata (never course payloads).
export function createVerifiedScorecardWatchV2SourceResolver({pinnedCA,validateSourceSnapshots,contextAdapters,now=Date.now}={}){
 if(!pinnedCA||typeof validateSourceSnapshots!=='function'||!contextAdapters?.loadTrustedChallengeContext||!contextAdapters?.validateVerifiedScorecardSelection)throw Error('SCORECARD_WATCH_V2_TRUSTED_SOURCE_ADAPTER_REQUIRED');
 return async({publicId,memberScope,installationScope,signedPermission,signedAcquisition,signedAccess,trustedContext})=>{
  const verifiedPermission=verifyDeviceCachePermission(signedPermission,pinnedCA),acquisition=verifyDeviceCacheAcquisition(signedAcquisition,pinnedCA),access=verifyDeviceCacheAccess(signedAccess,pinnedCA);
  const envelopeHash=x=>hash(Buffer.from(x.payloadBase64,'base64'));
  const permission={...verifiedPermission,signedEnvelopeSHA256:envelopeHash(signedPermission)};
  if(permission.signedEnvelopeSHA256!==verifiedPermission.signedEnvelopeSHA256||
     !permission.attribution||Object.keys(permission.attribution).sort().join(',')!=='disclosure,providerName'||
     typeof permission.attribution.providerName!=='string'||!permission.attribution.providerName.trim()||
     typeof permission.attribution.disclosure!=='string'||!permission.attribution.disclosure.trim()||
     /[\u0000-\u001f\u007f]/.test(permission.attribution.providerName+permission.attribution.disclosure)||
     !/^[a-f0-9]{64}$/.test(permission.attributionSourceEvidenceSHA256||''))throw Error('SCORECARD_WATCH_V2_PROVIDER_ATTRIBUTION_SOURCE_MISSING');
  const snapshots={permission,acquisition:{...acquisition,signedEnvelopeSHA256:envelopeHash(signedAcquisition)},access};
  if(!trustedContext||trustedContext.publicId!==publicId||trustedContext.memberScope!==memberScope||trustedContext.phoneInstallationScope!==installationScope||
     permission.publicId!==publicId||permission.memberScope!==memberScope||permission.installationScope!==installationScope||
     acquisition.publicId!==publicId||acquisition.permissionSHA256!==envelopeHash(signedPermission)||
     access.publicId!==publicId||access.memberScope!==memberScope||access.installationScope!==installationScope)throw Error('SCORECARD_WATCH_V2_SOURCE_BINDING');
  const verified=await validateSourceSnapshots({trustedContext,permission:snapshots.permission,acquisition:snapshots.acquisition,access:snapshots.access,now:now()});
  if(trustedContext.sourcePermissionSHA256!==verified.sourcePermissionSHA256||verified.sourcePermissionSHA256!==permission.signedEnvelopeSHA256||
     trustedContext.sourceNormalizedSHA256!==verified.sourceNormalizedSHA256||
     trustedContext.sourceFetchedAt!==verified.sourceFetchedAt||trustedContext.sourceExpiresAt!==verified.sourceExpiresAt)throw Error('SCORECARD_WATCH_V2_SOURCE_SNAPSHOT_MISMATCH');
  if(!Number.isSafeInteger(verified.maximumAccessValidUntil)||verified.maximumAccessValidUntil<=now()||
     !Number.isSafeInteger(trustedContext.roundValidUntil)||trustedContext.roundValidUntil<=now())throw Error('SCORECARD_WATCH_V2_SOURCE_DEADLINE_INVALID');
  const verifiedSource=Object.freeze({...verified,attributionEnvelopeSHA256:permission.signedEnvelopeSHA256,
   attributionSourceEvidenceSHA256:permission.attributionSourceEvidenceSHA256,
   effectiveRoundValidUntil:Math.min(trustedContext.roundValidUntil,verified.maximumAccessValidUntil)});
  if(!Number.isSafeInteger(verifiedSource.effectiveRoundValidUntil)||verifiedSource.effectiveRoundValidUntil<=now())throw Error('WATCH_V2_EFFECTIVE_ROUND_DEADLINE_INVALID');
  return {publicId,memberScope,installationScope,pinnedCA,verifiedSnapshots:snapshots,verifiedSource,buildPermission:({trustedContext:c,scorecard,now:issuedAt})=>{
   if(!scorecard||scorecard.courseId!==publicId||!Number.isSafeInteger(c.pairGeneration)||!Number.isSafeInteger(c.pairRevision)||!Number.isSafeInteger(c.roundRevision)||
      !Number.isSafeInteger(c.sequence)||c.sequence<1)throw missing(['trusted_monotonic_watch_sequence']);
   const projected=contextAdapters.validateVerifiedScorecardSelection({trustedContext:c,verifiedScorecard:scorecard});
   return {memberScope:c.memberScope,phoneInstallationScope:c.phoneInstallationScope,watchInstallationScope:c.watchInstallationScope,
    pairingBindingSHA256:c.pairingBindingSHA256,pairGeneration:c.pairGeneration,pairRevision:c.pairRevision,roundId:c.roundId,
    roundRevision:c.roundRevision,sequence:c.sequence,course:projected.course,tee:projected.tee,hole:projected.hole,
    sourcePermissionSHA256:verified.sourcePermissionSHA256,sourceAcquisitionSHA256:verified.sourceAcquisitionSHA256,
    sourceNormalizedSHA256:verified.sourceNormalizedSHA256,sourceFetchedAt:verified.sourceFetchedAt,sourceExpiresAt:verified.sourceExpiresAt,
    accessValidUntil:Math.min(verified.sourceAccessValidUntil,c.entitlementAccessUntil),entitlementRevision:c.entitlementRevision,
    providerUpdateRevision:c.providerUpdateRevision,issuedAt,expiresAt:Math.min(verified.maximumAccessValidUntil,c.pairValidUntil)};
  }};
 };
}
