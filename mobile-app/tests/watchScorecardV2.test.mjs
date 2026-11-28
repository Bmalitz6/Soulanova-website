import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {createRequire} from 'node:module';
const nodeRequire=createRequire(import.meta.url);
const coreSource=fs.readFileSync(new URL('../soulgolf/watchScorecardV2.ts',import.meta.url),'utf8');
const coreModule={exports:{}};
new Function('module','exports',ts.transpileModule(coreSource,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(coreModule,coreModule.exports);
const {emptyWatchScorecardV2State,receiveSyntheticWatchScorecardV2,validateSyntheticWatchScorecardV2}=coreModule.exports;

const now = Date.now();
const memberA = '11111111-1111-4111-8111-111111111111';
const memberB = '22222222-2222-4222-8222-222222222222';
const watch = 'watch-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const pair = 'a'.repeat(64);
const fixture = (changes = {}) => {
  const messageId = changes.messageId ?? 'fixture-message-1';
  const message = {
    type:'soulgolf.watch.scorecard.v2', schemaVersion:2, action:'upsert', sourceClass:'SYNTHETIC_FIXTURE',
    messageId, sequence:1, issuedAt:now, observedAt:now-1000, sourceExpiresAt:now+600000,
    recipient:{memberId:memberA,phoneInstallationScope:'fixture-phone-installation-1',watchInstallationScope:watch,pairingBindingSHA256:pair},
    course:{id:'fixture-course-1',name:'Synthetic Course'}, tee:{id:'fixture-tee-blue',name:'Blue'},
    hole:{id:'fixture-hole-4',number:4,par:4,scorecardDistance:355,distanceUnit:'yd'},
    permission:{mode:'SYNTHETIC_TEST_ONLY',permissionId:`fixture-permission-${messageId}`,recipientMemberId:memberA,
      recipientPhoneInstallationScope:'fixture-phone-installation-1',recipientWatchInstallationScope:watch,recipientPairingBindingSHA256:pair,
      courseId:'fixture-course-1',teeId:'fixture-tee-blue',holeId:'fixture-hole-4',
      allowedFields:['course.name','tee.name','hole.number','hole.par','hole.scorecardDistance'],expiresAt:now+120000}
  };
  return {...message,...changes,recipient:{...message.recipient,...changes.recipient},course:{...message.course,...changes.course},tee:{...message.tee,...changes.tee},hole:{...message.hole,...changes.hole},permission:{...message.permission,...changes.permission}};
};
const opts = (more = {}) => ({now,paired:true,reachable:true,currentMemberId:memberA,currentWatchInstallationScope:watch,...more});

test('V2 accepts a fresh synthetic scorecard snapshot bound to its member, paired Watch, course, tee, and hole',()=>{
 const value=fixture(); assert.equal(validateSyntheticWatchScorecardV2(value,{now,expectedWatchInstallationScope:watch}),true);
 const state=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),value,opts());
 assert.equal(state.status,'active'); assert.equal(state.snapshot.course.name,'Synthetic Course'); assert.equal(state.snapshot.tee.name,'Blue'); assert.equal(state.snapshot.hole.scorecardDistance,355);
});

test('unreachable or unpaired Watch fails closed and holds no scorecard in memory',()=>{
 const valid=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),fixture(),opts());
 for(const override of [{reachable:false},{paired:false}]){const next=receiveSyntheticWatchScorecardV2(valid,fixture({messageId:'fixture-message-2',sequence:2,permission:{permissionId:'fixture-permission-fixture-message-2'}}),opts(override));assert.equal(next.snapshot,null);assert.equal(next.status,'invalidated');}
});

test('expired source or permission, wrong member/Watch, invalid scope, and real provider source clear the snapshot',()=>{
 const base=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),fixture(),opts());
 const cases=[fixture({messageId:'fixture-expired',sourceExpiresAt:now-1,permission:{permissionId:'fixture-permission-fixture-expired',expiresAt:now-1}}),
  fixture({messageId:'fixture-other-member',recipient:{memberId:memberB},permission:{permissionId:'fixture-permission-fixture-other-member',recipientMemberId:memberB}}),
  fixture({messageId:'fixture-other-watch',recipient:{watchInstallationScope:'watch-bbbbcccc-dddd-4eee-8fff-000000000000'},permission:{permissionId:'fixture-permission-fixture-other-watch',recipientWatchInstallationScope:'watch-bbbbcccc-dddd-4eee-8fff-000000000000'}}),
  fixture({messageId:'fixture-real',sourceClass:'STRACKA_INTERNAL',permission:{permissionId:'fixture-permission-fixture-real'}})];
 for(const value of cases){const next=receiveSyntheticWatchScorecardV2(base,value,opts());assert.equal(next.snapshot,null);assert.equal(next.status,'invalidated');}
});

test('course and tee changes replace the old volatile snapshot only on a fresh higher sequence',()=>{
 const first=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),fixture(),opts());
 const second=fixture({messageId:'fixture-message-2',sequence:2,course:{id:'fixture-course-2',name:'Synthetic Course Two'},tee:{id:'fixture-tee-gold',name:'Gold'},permission:{permissionId:'fixture-permission-fixture-message-2',courseId:'fixture-course-2',teeId:'fixture-tee-gold'}});
 const next=receiveSyntheticWatchScorecardV2(first,second,opts());assert.equal(next.status,'active');assert.equal(next.snapshot.course.id,'fixture-course-2');assert.equal(next.snapshot.tee.name,'Gold');
});

test('duplicate and stale/replayed messages are rejected; account switches clear old member data',()=>{
 const first=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),fixture(),opts());
 const duplicate=receiveSyntheticWatchScorecardV2(first,fixture(),opts());assert.equal(duplicate.snapshot,null);
 const later=fixture({messageId:'fixture-message-2',sequence:2,permission:{permissionId:'fixture-permission-fixture-message-2'}});
 const switched=receiveSyntheticWatchScorecardV2(first,later,opts({currentMemberId:memberB}));assert.equal(switched.snapshot,null);assert.equal(switched.status,'invalidated');
});

test('account-change clear message erases the prior member snapshot in memory',()=>{
 const first=receiveSyntheticWatchScorecardV2(emptyWatchScorecardV2State(),fixture(),opts());
 const clear={type:'soulgolf.watch.scorecard.v2',schemaVersion:2,action:'clear',sourceClass:'SYNTHETIC_FIXTURE',messageId:'fixture-clear-account-switch',sequence:2,issuedAt:Date.now(),reason:'account-changed',recipient:{memberId:memberA,phoneInstallationScope:'fixture-phone-clear',watchInstallationScope:watch,pairingBindingSHA256:pair}};
 const next=receiveSyntheticWatchScorecardV2(first,clear,opts({currentMemberId:memberB}));assert.equal(next.snapshot,null);assert.equal(next.status,'invalidated');assert.equal(next.sequence,2);
});

test('reachable transport uses only the new sendMessage bridge and cannot downgrade into existing protocols',async()=>{
 const filename=new URL('../soulgolf/watchScorecardV2Native.tsx',import.meta.url), source=fs.readFileSync(filename,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,jsx:ts.JsxEmit.React}}).outputText;
 let sent=null;const native={readScorecardV2Recipient:async()=>({ready:true,watchInstallationScope:watch,pairingBindingSHA256:pair}),sendGolfScorecardV2:async v=>{sent=v;return{accepted:true};}};
 const module={exports:{}};const req=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{SoulWalkWatchConnectivityModule:native},Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:nodeRequire(id==='./watchScorecardV2'?'../soulgolf/watchScorecardV2.ts':id);
 new Function('require','module','exports','__DEV__',js)(req,module,module.exports,false);
 const result=await module.exports.sendSyntheticWatchScorecardV2({memberId:memberA,sequence:9,messageId:'fixture-native-send',course:{id:'fixture-course-soulanova-18',name:'Fictional Test Course'},tee:{id:'fixture-tee-blue',name:'Blue'},hole:{id:'fixture-hole-1',number:1,par:4,scorecardDistance:325,distanceUnit:'yd'},observedAt:now-1000,sourceExpiresAt:now+300000,phoneInstallationScope:'fixture-phone-installation-1',currentMember:()=>memberA});
 assert.deepEqual(result,{accepted:true});assert.equal(sent.type,'soulgolf.watch.scorecard.v2');assert.equal(sent.sourceClass,'SYNTHETIC_FIXTURE');assert.equal(sent.permission.mode,'SYNTHETIC_TEST_ONLY');
 assert.match(source,/sendGolfScorecardV2/);assert.doesNotMatch(source,/transferUserInfo|applicationContext|sendMessageData/);
});

test('unavailable native Watch authorization is reported separately from an invalid synthetic fixture',async()=>{
 const filename=new URL('../soulgolf/watchScorecardV2Native.tsx',import.meta.url), source=fs.readFileSync(filename,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,jsx:ts.JsxEmit.React}}).outputText;
 let sendCount=0;const native={readScorecardV2Recipient:async()=>({ready:false,reason:'watch-authorization-unavailable'}),sendGolfScorecardV2:async()=>{sendCount++;return{accepted:true};}};
 const module={exports:{}};const req=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{SoulWalkWatchConnectivityModule:native},Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:nodeRequire(id==='./watchScorecardV2'?'../soulgolf/watchScorecardV2.ts':id);
 new Function('require','module','exports','__DEV__',js)(req,module,module.exports,false);
 const result=await module.exports.sendSyntheticWatchScorecardV2({memberId:memberA,sequence:10,messageId:'fixture-watch-unavailable',course:{id:'fixture-course-soulanova-18',name:'Fictional Test Course'},tee:{id:'fixture-tee-blue',name:'Blue'},hole:{id:'fixture-hole-1',number:1,par:4,scorecardDistance:325,distanceUnit:'yd'},observedAt:now-1000,sourceExpiresAt:now+300000,phoneInstallationScope:'fixture-phone-installation-1',currentMember:()=>memberA});
 assert.deepEqual(result,{accepted:false,reason:'watch-authorization-unavailable'});assert.equal(sendCount,0);
});

test('synthetic sender rejects caller-supplied course facts before consulting or sending to Watch',async()=>{
 const filename=new URL('../soulgolf/watchScorecardV2Native.tsx',import.meta.url), source=fs.readFileSync(filename,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,jsx:ts.JsxEmit.React}}).outputText;
 let nativeCalls=0;const native={readScorecardV2Recipient:async()=>{nativeCalls++;return{ready:true,watchInstallationScope:watch,pairingBindingSHA256:pair};},sendGolfScorecardV2:async()=>{nativeCalls++;return{accepted:true};}};
 const module={exports:{}};const req=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{SoulWalkWatchConnectivityModule:native},Platform:{OS:'ios'}}:id==='react'?{default:{},useEffect(){},useState(){return['',()=>{}]}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:nodeRequire(id==='./watchScorecardV2'?'../soulgolf/watchScorecardV2.ts':id);
 new Function('require','module','exports','__DEV__',js)(req,module,module.exports,false);
 const result=await module.exports.sendSyntheticWatchScorecardV2({memberId:memberA,sequence:11,messageId:'fixture-attempt-real-course',course:{id:'fixture-course-soulanova-18',name:'Stony Ford'},tee:{id:'fixture-tee-blue',name:'Blue'},hole:{id:'fixture-hole-1',number:1,par:4,scorecardDistance:412,distanceUnit:'yd'},observedAt:now,sourceExpiresAt:now+60_000,phoneInstallationScope:'fixture-phone-installation-1',currentMember:()=>memberA});
 assert.deepEqual(result,{accepted:false,reason:'synthetic-fixture-only'});assert.equal(nativeCalls,0);
});

test('18-hole synthetic scorecard sends eighteen ordered fixture messages over the existing native transport',async()=>{
 const filename=new URL('../soulgolf/watchScorecardV2Native.tsx',import.meta.url), source=fs.readFileSync(filename,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,jsx:ts.JsxEmit.React}}).outputText;
 const sent=[];const native={readScorecardV2Recipient:async()=>({ready:true,watchInstallationScope:watch,pairingBindingSHA256:pair}),sendGolfScorecardV2:async v=>{sent.push(v);return{accepted:true};}};
 const module={exports:{}};const req=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{SoulWalkWatchConnectivityModule:native},Platform:{OS:'ios'}}:id==='react'?{default:{},useEffect(){},useState(){return['',()=>{}]}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:nodeRequire(id==='./watchScorecardV2'?'../soulgolf/watchScorecardV2.ts':id);
 new Function('require','module','exports','__DEV__',js)(req,module,module.exports,false);
 const result=await module.exports.sendSyntheticWatchScorecardV2Round({memberId:memberA,phoneInstallationScope:'fixture-phone-installation-1',currentMember:()=>memberA});
 assert.deepEqual(result,{accepted:true});assert.equal(sent.length,18);assert.deepEqual(sent.map(x=>x.hole.number),Array.from({length:18},(_,i)=>i+1));
 assert.ok(sent.every(x=>x.sourceClass==='SYNTHETIC_FIXTURE'&&x.course.id.startsWith('fixture-')&&x.permission.mode==='SYNTHETIC_TEST_ONLY'));
 assert.deepEqual(sent.map(x=>x.sequence).slice(0,3).sort((a,b)=>a-b),sent.slice(0,3).map(x=>x.sequence));
});

test('Watch status is explicit while authorization is unavailable and legacy synthetic protocols stay separate',()=>{
 const watchSource=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const receiverSource=fs.readFileSync(new URL('../../watchos/WorkoutTimeline.swift',import.meta.url),'utf8');
 const ui=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 assert.match(watchSource,/Awaiting recipient-bound Watch authorization/);assert.match(watchSource,/sourceClass.*SYNTHETIC_FIXTURE/);
 assert.match(watchSource,/GolfRoundMessage\.decode\(message/);assert.match(watchSource,/GolfWatchPayload\.decode\(message/);
 assert.match(ui,/GolfScorecardV2WatchCard/);assert.match(ui,/Scorecard distance · not live GPS/);
 assert.match(watchSource,/GolfScorecardV2Snapshot\.appending\(value, to: scorecardV2Round\)/);
 assert.match(receiverSource,/courseId == "fixture-course-soulanova-18"/);
 assert.match(receiverSource,/courseName == "Fictional Test Course"/);
 assert.match(ui,/GolfSyntheticScorecardV2WatchCard/);assert.match(ui,/Synthetic fixture · not licensed course data or live GPS/);
});

test('Watch synthetic receiver keeps fresh challenge validation but compares the packet to the stable paired-key binding',()=>{
 const watchSource=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const installation=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 const timeline=fs.readFileSync(new URL('../../watchos/WorkoutTimeline.swift',import.meta.url),'utf8');
 const receiver=watchSource.slice(watchSource.indexOf('private func receiveScorecardV2('),watchSource.indexOf('private func acceptDerivedChunk('));
 assert.match(receiver,/pendingChallenge\(\)/);assert.match(receiver,/pairingBindingSHA256\(\)/);
 assert.match(receiver,/expectedPairingBindingSHA256: pairingBinding/);
 assert.doesNotMatch(receiver,/expectedPairingBindingSHA256: pairing\.sha|\["pairingBindingSHA256"\] as\? String == pairing\.sha/);
 assert.match(installation,/static func pairingBindingSHA256\(\) -> String\?/);
 assert.match(installation,/SecItemCopyMatching\(query as CFDictionary, &item\) == errSecSuccess/);
 assert.match(timeline,/soulgolf\.watch-pair-binding\.v1\\n/);
 assert.match(timeline,/publicKeyX963\.count == 65, publicKeyX963\.first == 0x04/);
});

test('all 18 received synthetic holes survive normal WatchConnectivity callbacks until explicit dismissal',()=>{
 const watchSource=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const timeline=fs.readFileSync(new URL('../../watchos/WorkoutTimeline.swift',import.meta.url),'utf8');
 const ui=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const reachStart=watchSource.indexOf('func sessionReachabilityDidChange('), reachEnd=watchSource.indexOf('func session(_ session: WCSession, activationDidCompleteWith',reachStart);
 const activationStart=reachEnd, activationEnd=watchSource.indexOf('func session(_ session: WCSession, didReceiveMessage message:',activationStart);
 const reachability=watchSource.slice(reachStart,reachEnd), activation=watchSource.slice(activationStart,activationEnd);
 assert.match(timeline,/enum GolfScorecardV2PairingBinding/);
 assert.match(timeline,/static func changed\(stored: String\?, current: String\?\)/);
 for(const callback of [reachability,activation]){
  assert.match(callback,/currentPairingBinding = SoulGolfWatchInstallation\.pairingBindingSHA256\(\)/);
  assert.match(callback,/GolfScorecardV2PairingBinding\.changed\(stored:/);
  assert.doesNotMatch(callback,/pendingChallenge\(\)\?\.sha/);
 }
 assert.match(ui,/golf\.syntheticScorecardRoundForDisplay\.count == 18/);
 assert.match(ui,/GolfSyntheticScorecardV2WatchCard\(snapshots: golf\.syntheticScorecardRoundForDisplay/);
 assert.match(ui,/onSoulWalk: \{ showingGolf = false \}/);
});
