import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource().load('soulgolf/round18IssuerClient.ts');
const now=Date.now();
const hash=c=>c.repeat(64);
const envelope=(tag)=>({algorithm:'ECDSA-SHA256',payloadBase64:Buffer.from(tag).toString('base64'),signatureBase64:Buffer.from('synthetic-signature').toString('base64')});
const context={memberScope:'member-a',phoneInstallationScope:'phone-a',watchInstallationScope:'watch-a',pairingBindingSHA256:hash('a'),pairGeneration:1,pairRevision:3,roundId:'round-18-a',roundRevision:4,courseId:'stony-course',teeId:'tee-white',sequence:8,holesSnapshotSHA256:hash('b'),sourcePermissionSHA256:hash('c'),sourceAcquisitionSHA256:hash('d'),sourceNormalizedSHA256:hash('e'),attributionEnvelopeSHA256:hash('c'),attributionSourceEvidenceSHA256:hash('f'),entitlementRevision:2,providerUpdateRevision:0,sourceExpiresAt:now+600000,accessValidUntil:now+500000,pairValidUntil:now+400000,roundValidUntil:now+300000,entitlementAccessUntil:now+250000,expiresAt:now+250000};
const input=()=>({memberId:'member-a',accessToken:'synthetic-token',installationScope:'phone-a',roundId:'round-18-a',roundRevision:4,courseId:'stony-course',teeId:'tee-white',publicId:'2XS4FGGP',source:{signedPermission:envelope('permission'),signedAcquisition:envelope('acquisition'),signedAccess:envelope('access')},holesSnapshotSHA256:hash('b'),currentMember:()=> 'member-a',currentRound:()=> 'round-18-a',currentSelection:()=>true});
function challenge(overrides={}){const payload={schemaVersion:'soulgolf.device-local-scorecard-round18-proof-challenge.v1',challengeId:'fixture_round18_challenge_123',nonceBase64:Buffer.alloc(32,9).toString('base64'),memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:hash('1'),watchInstallationScope:'watch-a',pairingBindingSHA256:hash('a'),pairGeneration:1,pairRevision:3,roundId:'round-18-a',roundRevision:4,sequence:8,pairValidUntil:now+400000,roundValidUntil:now+300000,entitlementRevision:2,providerUpdateRevision:0,entitlementAccessUntil:now+250000,attributionEnvelopeSHA256:hash('c'),attributionSourceEvidenceSHA256:hash('f'),publicId:'2XS4FGGP',courseId:'stony-course',teeId:'tee-white',sourcePermissionSHA256:hash('c'),sourceAcquisitionSHA256:hash('d'),sourceNormalizedSHA256:hash('e'),sourceFetchedAt:now-10000,sourceExpiresAt:now+600000,sourceAccessValidUntil:now+500000,holesSnapshotSHA256:hash('b'),attributionSHA256:hash('2'),issuedAt:now-1000,expiresAt:now+50000,...overrides};return envelope(JSON.stringify(payload));}
function adapters(ch=challenge(),opts={}){const calls=[];const api={deviceCacheRound18Challenge:async request=>{calls.push(['challenge',request]);return ch;},deviceCacheCreateRound18Proof:async request=>{calls.push(['proof',request]);return envelope('phone-proof');},deviceCacheAuthorizeRound18:async request=>{calls.push(['authorize',request]);return{signedPermission:envelope('permission-issued'),context};},deviceCacheVerifyRound18Permission:async()=>{calls.push(['verify-permission']);return opts.permissionValid!==false;}};return{calls,api,verifyChallenge:async()=>opts.verify!==false,send:async()=>{calls.push(['send']);return{accepted:true};}};}

test('synthetic adapter fixture exercises the exact challenge→native proof→authorize→signed permission→sender sequence',async()=>{
 const {runRound18IssuerProtocol}=load(),a=adapters();const result=await runRound18IssuerProtocol(input(),{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});
 assert.deepEqual(result,{accepted:true,stage:'watch-delivery'});assert.deepEqual(a.calls.map(c=>c[0]),['challenge','proof','authorize','verify-permission','send']);
 assert.equal(a.calls[0][1].holesSnapshotSHA256,hash('b'));assert.equal(a.calls[2][1].signedChallenge.schemaVersion,undefined); // envelope remains opaque and byte-identical
 assert.equal(a.calls[2][1].phoneProof.algorithm,'ECDSA-SHA256');
});

test('round18 client rejects invalid signed source envelopes before requesting a challenge',async()=>{
 const {runRound18IssuerProtocol}=load(),a=adapters(),value=input();value.source={...value.source,signedPermission:{algorithm:'ECDSA-SHA256',payloadBase64:'bad',signatureBase64:'bad'}};
 const result=await runRound18IssuerProtocol(value,{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});assert.equal(result.stage,'source-validation');assert.equal(a.calls.length,0);
});

test('round18 client rejects nonce-less, replayed, expired, or stale identity challenges before proof/authorize/send',async()=>{
 const {runRound18IssuerProtocol,clearRound18ChallengeReplayTestState}=load();
 for(const [name,overrides] of [['nonce-invalid',{nonceBase64:'bad'}],['expired',{expiresAt:now-1}],['stale-round',{roundRevision:5}],['wrong-member',{memberScope:'member-b'}],['wrong-course',{courseId:'other-course'}],['missing-attribution-evidence',{attributionSourceEvidenceSHA256:undefined}],['attribution-source-mismatch',{attributionEnvelopeSHA256:hash('9')}]]){
  clearRound18ChallengeReplayTestState();const a=adapters(challenge(overrides));
  const result=await runRound18IssuerProtocol(input(),{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});assert.equal(result.stage,'challenge-verification',name);assert.deepEqual(a.calls.map(c=>c[0]),['challenge']);
 }
 clearRound18ChallengeReplayTestState();const a=adapters();const value=input();await runRound18IssuerProtocol(value,{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});
 const replay=await runRound18IssuerProtocol(value,{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});assert.equal(replay.stage,'challenge-verification');assert.equal(replay.reason,'signed-challenge-invalid-or-stale');
});

test('round18 client rejects stale member/round before network and invalid issuer signature before proof',async()=>{
 const {runRound18IssuerProtocol}=load(),stale=adapters();const badMember=input();badMember.currentMember=()=> 'member-other';
 assert.equal((await runRound18IssuerProtocol(badMember,{nativeClient:stale.api,verifyChallenge:stale.verifyChallenge,send:stale.send})).stage,'active-round');assert.equal(stale.calls.length,0);
 const badSignature=adapters();assert.equal((await runRound18IssuerProtocol(input(),{nativeClient:badSignature.api,verifyChallenge:async()=>false,send:badSignature.send})).stage,'challenge-verification');assert.deepEqual(badSignature.calls.map(c=>c[0]),['challenge']);
 const switched=adapters();let activeMember='member-a';const changing=input();changing.currentMember=()=>activeMember;switched.api.deviceCacheRound18Challenge=async request=>{const value=await adapters().api.deviceCacheRound18Challenge(request);activeMember='member-b';return value;};
 assert.equal((await runRound18IssuerProtocol(changing,{nativeClient:switched.api,verifyChallenge:async()=>true,send:switched.send})).reason,'identity-or-round-changed');
});

test('real issuance entry remains disabled in this build even though synthetic protocol tests can exercise the contract',async()=>{
 const {issueAndSendRound18}=load(),a=adapters();const result=await issueAndSendRound18(input(),{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});
 assert.deepEqual(result,{accepted:false,stage:'feature-gate',reason:'licensed-watch-v2-disabled'});assert.equal(a.calls.length,0);
});

test('round18 sender is not called unless the native pinned-key verifier accepts the issuer response',async()=>{
 const {runRound18IssuerProtocol}=load(),a=adapters(challenge(),{permissionValid:false});
 const result=await runRound18IssuerProtocol(input(),{nativeClient:a.api,verifyChallenge:a.verifyChallenge,send:a.send});
 assert.equal(result.stage,'issuer-response-verification');assert.deepEqual(a.calls.map(c=>c[0]),['challenge','proof','authorize','verify-permission']);
});
