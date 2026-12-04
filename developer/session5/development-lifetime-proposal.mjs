// Pure reviewed model; owner-approved v2 candidate preparation may reuse its constants.
// This model itself cannot activate policy, issue certificates or dispatch a request.
export const PROPOSED_DEVELOPMENT_LIFETIMES=Object.freeze({
  version:'soulgolf.development-lifetime.proposal.v1',ownerReviewRequired:true,runtimeActivated:false,
  certificateMaximumMs:30*86400000,enrollmentMaximumMs:30*86400000,syntheticSessionMaximumMs:8*3600000,
  csrImportMaximumMs:30*60000,paidPriceEvidenceMaximumMs:30*60000,transferMaximumMs:30000,
  maximumRequestsPerGrant:1,serverPayloadPersistence:false,devicePayloadPersistence:false,
});
const integer=x=>Number.isSafeInteger(x)&&x>=0;
export function proposedEnrollment({createdAt,certificateNotAfters,memberScope,installationScope}){
  if(!integer(createdAt)||!Array.isArray(certificateNotAfters)||certificateNotAfters.length!==3||!certificateNotAfters.every(x=>integer(x)&&x>createdAt)||!memberScope||!installationScope)throw Error('REVIEWED_ENROLLMENT_INPUT_REQUIRED');
  return Object.freeze({createdAt,expiresAt:Math.min(createdAt+PROPOSED_DEVELOPMENT_LIFETIMES.enrollmentMaximumMs,...certificateNotAfters),memberScope,installationScope,sourceClass:'SCHEMA_FIXTURE',ownerReviewRequired:true,runtimeActivated:false});
}
export function proposedSyntheticSession({enrollment,startedAt,authorizationUntil,grantScope}){
  if(!integer(startedAt)||startedAt<enrollment.createdAt||startedAt>=enrollment.expiresAt||!integer(authorizationUntil)||authorizationUntil<=startedAt||!grantScope)throw Error('FRESH_SYNTHETIC_SESSION_REQUIRED');
  return Object.freeze({createdAt:startedAt,expiresAt:Math.min(startedAt+PROPOSED_DEVELOPMENT_LIFETIMES.syntheticSessionMaximumMs,authorizationUntil,enrollment.expiresAt),memberScope:enrollment.memberScope,installationScope:enrollment.installationScope,grantScope,sourceClass:'SCHEMA_FIXTURE',maximumRequests:1,ownerReviewRequired:true,runtimeActivated:false});
}
export function reviewHypotheticalDisplay({enrollment,session,originalData,currentHost,now}){
  const reasons=[];
  if(!integer(now)||!integer(currentHost?.lastObservedAt)||now<currentHost.lastObservedAt)reasons.push('CLOCK_UNTRUSTED');
  for(const key of ['deviceVerified','memberVerified','installationVerified','grantCurrent','foreground'])if(currentHost?.[key]!==true)reasons.push('HOST_'+key.toUpperCase());
  if(currentHost?.revoked!==false)reasons.push('REVOKED_OR_UNKNOWN');
  if(currentHost?.dataCleared!==false)reasons.push('DATA_CLEARED_OR_UNKNOWN');
  if(originalData?.sourceClass!=='SCHEMA_FIXTURE'||session?.sourceClass!=='SCHEMA_FIXTURE'||enrollment?.sourceClass!=='SCHEMA_FIXTURE')reasons.push('EXTENSION_NOT_FOR_LICENSED_DATA');
  for(const key of ['memberScope','installationScope'])if(enrollment?.[key]!==session?.[key]||originalData?.[key]!==session?.[key]||currentHost?.[key]!==session?.[key])reasons.push('BINDING_'+key.toUpperCase());
  if(originalData?.grantScope!==session?.grantScope||currentHost?.grantScope!==session?.grantScope)reasons.push('GRANT_SCOPE_MISMATCH');
  const times=[enrollment?.expiresAt,session?.expiresAt,originalData?.expiresAt,currentHost?.expiresAt,currentHost?.licenseUntil];
  if(!times.every(integer)||!integer(originalData?.fetchedAt)||originalData.fetchedAt>now||originalData.expiresAt<=originalData.fetchedAt||now<session?.createdAt)reasons.push('ORIGINAL_TIMES_INVALID');
  const effectiveDataUntil=times.every(integer)?Math.min(...times):null;
  if(effectiveDataUntil===null||now>=effectiveDataUntil)reasons.push('ORIGINAL_EARLIEST_EXPIRY');
  return Object.freeze({wouldPermitReviewedSyntheticDisplay:reasons.length===0,effectiveDataUntil,reasons,
    actualDisplayPermitted:false,requestDispatchPermitted:false,runtimeActivated:false,ownerReviewRequired:true,
    backgroundClears:true,originalDataDeadlineRenewed:false,paidAuthorizationExtended:false,
  });
}
