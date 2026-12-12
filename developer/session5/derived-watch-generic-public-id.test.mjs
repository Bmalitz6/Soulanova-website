import test from 'node:test';
import assert from 'node:assert/strict';
import {DERIVED_WATCH_LIMITS,validateDerivedWatchPermission} from './derived-watch-permission.mjs';

const YEAR=365*24*60*60*1000;
function permission(publicId){
 const originalFetchedAt=1000;
 return {schemaVersion:'soulgolf.derived-watch-permission.v1',purpose:'paired-watch-derived-course-view',sourceClass:'STRACKA_INTERNAL',
  publicId,memberScope:'member-123',installationScope:'phone-install-1',watchInstallationScope:'watch-1',pairingIDSHA256:'a'.repeat(64),
  transport:'WatchConnectivity',roundId:'round-1',sequence:1,selection:{courseId:7,layoutId:null,holeId:71,holeNumber:1,sourceRootHoleIndex:0},
  issuedAt:2000,validUntil:3000,originalFetchedAt,cacheExpiresAt:originalFetchedAt+YEAR,sourcePermissionSHA256:'b'.repeat(64),
  acquisitionPolicySHA256:'c'.repeat(64),sourceNormalizedSHA256:'d'.repeat(64),associationSourceSHA256:'e'.repeat(64),
  nativeIntegrationCommit:'1'.repeat(40),senderNativeIntegrationCommit:'2'.repeat(40),receiverNativeIntegrationCommit:'3'.repeat(40),
  providerUpdateSequence:1,entitlementSequence:1,permittedRepresentation:'soulgolf.derived-watch-hole-view.v1',limits:DERIVED_WATCH_LIMITS,
  paidRequestsAuthorized:0,independentProviderRequests:false,imageryAllowed:false,googlePixelsAllowed:false,serverPersistence:false,
  cloudBackupAllowed:false,noAITransfer:true,nativeSourceMembershipVerificationRequired:true,sourceGeometryMutationAllowed:false,
  referencesAreNotProviderTargets:true};
}

test('derived Watch permission validator accepts distinct selected-course PublicIds generically',()=>{
 for(const id of ['COURSE-ALPHA-91','COURSE-BRAVO-27'])assert.equal(validateDerivedWatchPermission(permission(id)).publicId,id);
 assert.throws(()=>validateDerivedWatchPermission(permission('bad public id')),/WATCH_PURPOSE_SOURCE_RECIPIENT_BINDING/);
});
