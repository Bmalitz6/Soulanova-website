import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource().load('soulgolf/directCacheWatchV3.ts');
const now=Date.now(),hash=c=>c.repeat(64);
const context={memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:hash('1'),watchInstallationScope:'watch-a',pairingBindingSHA256:hash('2'),pairGeneration:1,pairRevision:2,roundId:'round-a',roundRevision:0,sequence:7,courseId:'course-a',teeId:'tee-white',holesSnapshotSHA256:hash('3'),sourcePermissionSHA256:hash('4'),sourceAcquisitionSHA256:hash('5'),sourceNormalizedSHA256:hash('6'),sourceFetchedAt:now-10000,sourceExpiresAt:now+600000,sourceAccessValidUntil:now+500000,sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',sourceAccessSHA256:hash('7'),sourceAccessSignerKeyId:hash('8'),providerId:'STRACKA_GI',entitlementRevision:4,providerUpdateRevision:0,pairValidUntil:now+400000,roundValidUntil:now+300000,entitlementAccessUntil:now+250000,issuedAt:now-1000,expiresAt:now+250000};
const signed=(p)=>({algorithm:'ECDSA-SHA256',payloadBase64:Buffer.from(JSON.stringify(p)).toString('base64'),signatureBase64:Buffer.from('synthetic-signature').toString('base64')});
const payload=(overrides={})=>({schemaVersion:'soulgolf.scorecard-watch.authorization.v3',...context,holeCount:18,dataTransferMode:'paired-phone-direct-volatile',watchPersistence:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0,...overrides});

test('V3 metadata authorization accepts exact identity, source, revision and expiry contract',()=>{const m=load();assert.equal(m.inspectDirectCacheV3Authorization(signed(payload()),context,now),true);});
test('V3 authorization rejects tampering, unknown keys, wrong recipient and stale source or lease',()=>{const m=load();for(const p of [payload({sequence:6}),payload({memberScope:'member-b'}),payload({watchInstallationScope:'watch-b'}),payload({courseId:'course-b'}),payload({teeId:'tee-blue'}),payload({roundId:'round-b'}),payload({holesSnapshotSHA256:hash('8')}),payload({sourceExpiresAt:now-1}),payload({sourceAccessValidUntil:now-1}),payload({expiresAt:now+200000}),payload({watchPersistence:true}),payload({serverCourseDataPersistence:true}),payload({providerRequests:1}),payload({unrecognized:true})])assert.equal(m.inspectDirectCacheV3Authorization(signed(p),context,now),false);});
test('V3 auth parser checks envelope encoding but leaves cryptographic verification to native pin validation',()=>{const m=load();assert.equal(m.inspectDirectCacheV3Authorization({...signed(payload()),signatureBase64:'!'},context,now),false);assert.equal(m.inspectDirectCacheV3Authorization({algorithm:'ECDSA-SHA256',payloadBase64:'%%%bad',signatureBase64:'AA=='},context,now),false);assert.equal(m.inspectDirectCacheV3Authorization(signed(payload()),context,now),true);});
test('V3 orchestration defaults off and never calls authorization or sender without native V3 issuer methods',async()=>{const m=load();const result=await m.runDirectCacheWatchV3({memberId:'member-a',accessToken:'fixture',roundId:'round-a',roundRevision:0,courseId:'course-a',teeId:'tee-white',holesSnapshotSHA256:hash('3'),currentMember:()=> 'member-a',currentRound:()=> 'round-a',currentSelection:()=>true},{native:{},verifyChallenge:async()=>true});assert.equal(result.accepted,false);assert.ok(['feature-gate','native-v3-issuer'].includes(result.stage));});

test('profile renewal uses its independent gate and native call without Watch authorization or delivery',async()=>{
 const m=programVisualSource(390,844,file=>{let text=fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
  if(file==='soulgolf/ownerFieldTest.ts')text=text.replace('export const ownerFieldTestEnabled = isOwnerFieldTestBuild(','export const ownerFieldTestEnabled = true ? true : isOwnerFieldTestBuild(');
  if(file==='soulgolf/directCacheWatchV3.ts')text=text.replace("process.env.EXPO_PUBLIC_SOULGOLF_PROFILE_RENEWAL_ENABLED === 'true'","true");return text;
 }).load('soulgolf/directCacheWatchV3.ts');
 const calls=[],stages=[];
 const result=await m.ensureDevelopmentV3Profile({memberId:'member-a',accessToken:'fixture-token',roundId:'round-a',roundRevision:4,courseId:'3182',teeId:'497961',holesSnapshotSHA256:hash('3'),
  currentMember:()=> 'member-a',currentRound:()=> 'round-a',currentSelection:()=>true},{native:{deviceCacheRenewV3Profile:async value=>{calls.push(value);return{status:'verified'};}},onStage:(...v)=>stages.push(v)});
 assert.equal(result.ready,true);assert.equal(calls.length,1);assert.equal(calls[0].roundId,'round-a');
 assert.equal(stages[0][2],'profile_renewal');assert.equal(stages.at(-1)[2],'profile_renewal');
 assert.equal(m.DIRECT_CACHE_WATCH_V3_BUILD_GATE,'soulgolf.direct-cache-watch-v3.disabled');
});

test('missing V3 request is localized before native transport when selected round preflight fails',async()=>{
 const m=programVisualSource(390,844,file=>{let text=fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');if(file==='soulgolf/ownerFieldTest.ts')text=text.replace('export const ownerFieldTestEnabled = isOwnerFieldTestBuild(','export const ownerFieldTestEnabled = true ? true : isOwnerFieldTestBuild(');if(file==='soulgolf/directCacheWatchV3.ts')text=text.replace("process.env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED === 'true'","true");return text;}).load('soulgolf/directCacheWatchV3.ts'),stages=[],calls=[];
 const native={deviceCacheWatchV3Snapshot:async()=>{calls.push('snapshot');return{holesSnapshotSHA256:hash('3')}},deviceCacheWatchV3Challenge:async()=>{calls.push('challenge');throw Error('must not run')}};
 const result=await m.prepareDirectCacheWatchV3({memberId:'member-a',accessToken:'fixture',roundId:'round-a',roundRevision:0,courseId:'course-a',teeId:'tee-white',holesSnapshotSHA256:hash('3'),currentMember:()=> 'member-a',currentRound:()=> 'round-a',currentSelection:()=>false},{native,onStage:(...event)=>stages.push(event)});
 assert.equal(result.accepted,false);assert.deepEqual(calls,[]);assert.deepEqual(stages,[['round_preflight_rejected','round_or_selection_invalid','none',undefined]]);
});

test('challenge path reports request boundary stages without changing the signed request contract',()=>{
 const source=fs.readFileSync(new URL('../native/SoulGolfDirectCacheWatchV3.swift',import.meta.url),'utf8');
 assert.match(source,/record\(stage:"native_request_created",code:action,route:route\)/);
 assert.match(source,/record\(stage:"native_request_sent",code:action,route:route\)/);
 assert.match(source,/record\(stage:"native_http_response".*httpStatus:http\.statusCode\)/);
 assert.match(source,/native_transport_failed/);
 assert.match(source,/var event:\[String:Any\] = \["stage":stage,"code":code,"route":route,"timestamp":timestamp\]/,'only allowlisted coarse diagnostics are persisted');
 assert.doesNotMatch(source,/event\["(?:member|round|token|signature|payload|authorizationHeader|course|tee)/i);
});
test('V3 client has no durable Watch delivery API and requires a native cache-bound sender',()=>{const src=fs.readFileSync(new URL('../soulgolf/directCacheWatchV3.ts',import.meta.url),'utf8');assert.doesNotMatch(src,/transferUserInfo|updateApplicationContext|transferFile/);assert.match(src,/deviceCacheSendAuthorizedWatchV3/);assert.match(src,/deviceCacheVerifyWatchV3Authorization/);});

test('prepared authorization may be sent from a backgrounded phone only through reachable WCSession',()=>{
 const src=fs.readFileSync(new URL('../soulgolf/directCacheWatchV3.ts',import.meta.url),'utf8');
 const sender=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 const transportModule=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const send=sender.slice(sender.indexOf('func directV3Send('),sender.indexOf('func commit('));
 const transport=transportModule.slice(transportModule.indexOf('enum SoulGolfReachableWatchTransport'),transportModule.indexOf('private final class SoulGolfPingCompletionGate'));
 assert.doesNotMatch(src,/AppState\.currentState!=='active'.*selection-changed-before-direct-send/);
 assert.doesNotMatch(send,/UIApplication\.shared\.applicationState == \.active/);
 assert.doesNotMatch(send,/session\.isReachable/,'native direct sender delegates current reachability to the shared transport');
 assert.match(send,/SoulGolfReachableWatchTransport\.send\(message/);
 assert.match(transport,/session\.activationState == \.activated,[\s\S]*session\.isPaired,[\s\S]*session\.isWatchAppInstalled,[\s\S]*session\.isReachable/);
 assert.match(src,/sendPreparedDirectCacheWatchV3\(input,prepared/);
});

test('native V3 transport and renewal match the stable-host metadata-only contract',()=>{
 const access=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 const module=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientBridge.m',import.meta.url),'utf8');
 const transport=fs.readFileSync(new URL('../native/SoulGolfDirectCacheWatchV3.swift',import.meta.url),'utf8');
 assert.match(transport,/https:\/\/golf-dev\.soulanova\.com/);
 assert.match(transport,/SecTrustEvaluateWithError\(trust, nil\)/);
 assert.doesNotMatch(transport,/origin\.port == 8449|NSURLAuthenticationMethodClientCertificate|setAnchorCertificates\(/);
 assert.match(access,/soulgolf\.device-profile\.renewal-request\.v3/);
 assert.match(transport,/soulgolf\.device-profile\.renewal-proof\.v3/);
 assert.match(transport,/SecKeyCreateSignature\(signingKey,\.ecdsaSignatureMessageX962SHA256/);
 assert.match(access,/com\.soulanova\.golf\.gps\.native-review\.v3/);
 assert.match(access,/kSecAttrAccessibleWhenUnlockedThisDeviceOnly/);
 assert.match(access,/verifyRenewedV3Session\(/);
 assert.match(access,/transport\.post\(action:"renew"/);
 const challenge=access.slice(access.indexOf('func directV3Challenge('),access.indexOf('private func directV3IssueChallenge'));
 assert.match(challenge,/verifyRenewedV3Session/,'an existing signed phone session is reused when it remains valid');
 assert.match(challenge,/if reusable\{issue\(\);return\}/,'profile renewal is not repeated for every round authorization');
 assert.match(challenge,/renewProfileV3\(/,'an invalid/expired signed session follows the existing identity renewal flow');
 assert.match(access,/certificateValidity\(SecCertificateCopyData\(enrolledCertificate\)/,
  'renewal expiry is constrained by the actual retained client certificate, not a field absent from the signed profile');
 assert.match(access,/end<=now\+8\*60\*60\*1000/,
  'the signed renewal session is capped at the issuer contract maximum');
 assert.match(access,/verifyRenewedV3Session\(member:member,installation:identityValue\.installationScope/,
  'V3 challenge issuance is blocked unless the signed member/install/round session verifies');
 const renewal=access.slice(access.indexOf('private func renewProfileV3'),access.indexOf('private func directV3SourceEnvelopes'));
 assert.doesNotMatch(renewal,/courseData/);
 assert.match(renewal,/SoulGolfProfileRenewalDevelopmentEnabled/);
 assert.doesNotMatch(renewal,/SoulGolfDirectCacheWatchV3Enabled/,'profile/session renewal does not inherit the Watch delivery gate');
 assert.match(renewal,/allowProfileRenewal:true/);
 assert.match(access,/func directV3EnsureProfile\(/,'profile renewal is exposed as a separate native member-flow operation');
 assert.match(access,/let pairingState = allowProfileRenewal \? SoulGolfPairedWatch\.readinessState\(requireReachable:false\) : SoulGolfPairedWatch\.readinessState\(\)/,'profile renewal requires a recent signed pair identity but not live Watch reachability; packet delivery uses strict reachability');
 assert.match(module,/SoulGolfProfileRenewalDevelopmentEnabled/);
 assert.match(module,/deviceCache\.directV3EnsureProfile/);
 assert.match(bridge,/deviceCacheRenewV3Profile/);
});
