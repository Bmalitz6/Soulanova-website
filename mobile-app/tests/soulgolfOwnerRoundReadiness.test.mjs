import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';

const source=()=>programVisualSource();
const makeRound=(model,overrides={})=>({
  ...model.newFieldRound({id:'round-2XS4FGGP-1795550000000-readiness',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony-ford',courseName:'Stony Ford Golf Course',teeId:'white',teeName:'White',pars:Array(18).fill(null)},'2026-11-26T12:00:00.000Z'),
  sync:'saved',serverRevision:11,...overrides,
});

test('readiness diagnostic rereads the member-scoped encrypted round and journal then applies the real predicate',async()=>{
  const modules=source(),model=modules.load('soulgolf/fieldRound.ts'),{readOwnerStonyFordReadiness}=modules.load('soulgolf/ownerRoundReadiness.ts');
  const round=makeRound(model),reads=[],writes=[];
  const nativeReader={
    async readPhoneFieldRounds(input){reads.push(['rounds',input]);return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[round]};},
    async readPhoneRoundEvents(input){reads.push(['events',input]);return{roundId:round.id,events:[]};},
    async writePhoneFieldRounds(value){writes.push(value);throw Error('diagnostic must never write');},
    async appendPhoneRoundEvent(value){writes.push(value);throw Error('diagnostic must never append');},
  };
  const result=await readOwnerStonyFordReadiness(nativeReader,{memberId:'member-a',currentMember:()=>'member-a',sessionCurrent:()=>true,selectedRoundId:round.id});
  assert.deepEqual(reads,[['rounds',{memberScope:'member-a'}],['events',{memberScope:'member-a',roundId:round.id}]]);
  assert.equal(writes.length,0);
  assert.deepEqual(result,{course:'Stony Ford Golf Course',tee:'White',activeIncomplete:true,serverRevisionValid:true,pendingScoreEventCount:0,ready:true});
});

test('pending journal events make readiness NOT READY and the displayed count comes from the merged encrypted records',async()=>{
  const modules=source(),model=modules.load('soulgolf/fieldRound.ts'),sync=modules.load('soulgolf/roundSync.ts'),{readOwnerStonyFordReadiness}=modules.load('soulgolf/ownerRoundReadiness.ts');
  const round=makeRound(model),event=sync.makePhoneRoundEvent(model.replaceFieldHole(round,0,{strokes:5,putts:2}),1,'score',1795694400000,2),withPending={...sync.queuePhoneRoundEvent(round,event),sync:'saved'};
  const nativeReader={async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[withPending]};},async readPhoneRoundEvents(){return{roundId:round.id,events:[event]};}};
  const result=await readOwnerStonyFordReadiness(nativeReader,{memberId:'member-a',currentMember:()=>'member-a',sessionCurrent:()=>true});
  assert.equal(result.pendingScoreEventCount,1);assert.equal(result.serverRevisionValid,false);assert.equal(result.ready,false);
});

test('readiness rejects stale identity, wrong course/tee and invalid server revision without changing stored data',async()=>{
  const modules=source(),model=modules.load('soulgolf/fieldRound.ts'),{readOwnerStonyFordReadiness}=modules.load('soulgolf/ownerRoundReadiness.ts');
  const sourceRound=makeRound(model),snapshot=JSON.stringify(sourceRound);
  const read=async round=>readOwnerStonyFordReadiness({async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[round]};},async readPhoneRoundEvents(){return{roundId:round.id,events:[]};}},{memberId:'member-a',currentMember:()=>'member-a',sessionCurrent:()=>true});
  const invalid=await read({...sourceRound,serverRevision:undefined,sync:'pending'});
  assert.equal(invalid.serverRevisionValid,false);assert.equal(invalid.ready,false);
  const wrongTee=await read({...sourceRound,teeName:'Blue'});
  assert.equal(wrongTee.course,'Unavailable');assert.equal(wrongTee.pendingScoreEventCount,null);assert.equal(wrongTee.ready,false);
  await assert.rejects(()=>readOwnerStonyFordReadiness({async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-b',rounds:[sourceRound]};}},{memberId:'member-a',currentMember:()=>'member-a',sessionCurrent:()=>true}),/Encrypted scorecards could not be verified/);
  assert.equal(JSON.stringify(sourceRound),snapshot);
});

test('round readiness uses the exact active Stony course/tee IDs like Watch recovery, not provider display-label spelling',async()=>{
  const modules=source(),model=modules.load('soulgolf/fieldRound.ts'),{readOwnerStonyFordReadiness}=modules.load('soulgolf/ownerRoundReadiness.ts'),{readReadyStonyFordRoundForWatch}=modules.load('soulgolf/watchRoundRecovery.ts'),{createWatchRoundDeliveryIntent}=modules.load('soulgolf/watchRoundIntent.ts');
  const round=makeRound(model,{courseName:'STONY FORD · OWNER CACHE',teeName:'WHT'}),reads=[];
  const nativeReader={async readPhoneFieldRounds(input){reads.push(['rounds',input]);return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[round]};},async readPhoneRoundEvents(input){reads.push(['events',input]);return{roundId:round.id,events:[]};}};
  const context={memberId:'member-a',currentMember:()=>'member-a',sessionCurrent:()=>true};
  const recovered=await readReadyStonyFordRoundForWatch(nativeReader,{...context,roundId:round.id});
  assert.equal(recovered?.id,round.id,'Watch recovery identifies the exact saved round by its Stony provider ID and account readiness');
  const intent=createWatchRoundDeliveryIntent({memberId:round.memberId,roundId:round.id,publicId:round.publicId,courseId:round.courseId,teeId:round.teeId,hole:1,serverReady:true,serverRevision:round.serverRevision},'member-a');
  assert.equal(intent.eligible,true,JSON.stringify(intent));
  const readiness=await readOwnerStonyFordReadiness(nativeReader,{...context,selectedRoundId:round.id,selectedCourseId:round.courseId,selectedTeeId:round.teeId});
  assert.deepEqual(readiness,{course:'STONY FORD · OWNER CACHE',tee:'WHT',activeIncomplete:true,serverRevisionValid:true,pendingScoreEventCount:0,ready:true});
  assert.ok(reads.every(([,input])=>input.memberScope==='member-a'),'both readers stay member-scoped');
  const mismatched=await readOwnerStonyFordReadiness(nativeReader,{...context,selectedRoundId:round.id,selectedCourseId:'other-course',selectedTeeId:round.teeId});
  assert.equal(mismatched.ready,false,'the readiness diagnostic still rejects a selected course ID mismatch');
  const mismatchedTee=await readOwnerStonyFordReadiness(nativeReader,{...context,selectedRoundId:round.id,selectedCourseId:round.courseId,selectedTeeId:'other-tee'});
  assert.equal(mismatchedTee.ready,false,'the readiness diagnostic still rejects a selected tee ID mismatch');
});

test('physical Development diagnostic uses native readers and remains absent from Production/TestFlight routes',()=>{
  const root=path.resolve('.'),component=fs.readFileSync(path.join(root,'soulgolf/OwnerWatchReadinessDiagnostic.tsx'),'utf8'),host=fs.readFileSync(path.join(root,'soulgolf/SoulGolfHostScreen.tsx'),'utf8'),native=fs.readFileSync(path.join(root,'ios/mobileapp/SoulWalkWatchConnectivityModule.swift'),'utf8'),vault=fs.readFileSync(path.join(root,'native/SoulGolfWatchVault.swift'),'utf8'),journal=fs.readFileSync(path.join(root,'native/SoulGolfRoundJournal.swift'),'utf8'),nav=fs.readFileSync(path.join(root,'soulgolf/SoulGolfBetaNavigator.tsx'),'utf8');
  assert.match(component,/NativeModules\.SoulWalkWatchConnectivityModule/);assert.match(component,/readOwnerStonyFordReadiness\(native/);assert.match(component,/Refresh Readiness/);assert.doesNotMatch(component,/writePhoneFieldRounds|appendPhoneRoundEvent|\.sync\(/);
  assert.match(host,/ownerFieldTestEnabled&&ownerLayoutsAllowed&&<OwnerWatchReadinessDiagnostic/);assert.match(host,/selectedRoundId=/);
  assert.match(host,/selectedCourseId=\{phoneRoundIdentity[\s\S]{0,180}selectedTeeId=\{phoneRoundIdentity/,'readiness diagnostics receive the current round’s course and tee IDs');
  const scorecardStorage=native.slice(native.indexOf('func readPhoneFieldRounds'),native.indexOf('func readGolfRoundEvents'));
  assert.match(scorecardStorage,/func readPhoneFieldRounds[\s\S]*func writePhoneFieldRounds/);
  assert.doesNotMatch(scorecardStorage,/#if|Encrypted phone scorecard storage is unavailable/);
  assert.match(native,/@objc\(readPhoneRoundEvents:resolver:rejecter:\)[\s\S]*?#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST/);
  assert.match(native,/readPhoneFieldRounds[\s\S]*?phoneRoundVault\(memberScope: memberScope, createDirectory: false\)/);assert.match(native,/phoneRoundJournal\(memberScope: memberScope, readOnly: true\)/);assert.match(vault,/prepareStorage:Bool=true/);assert.match(journal,/readOnly: Bool = false/);
  assert.match(nav,/developmentAvailable\?renderers\.Development\?\.\(\):<Text>Development tools unavailable\.<\/Text>/);
});

test('native vault and event-journal read-only constructors do not create missing storage or Keychain keys',()=>{
  const root=path.resolve('.'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'soulanova-readonly-round-')),binary=path.join(dir,'verify');
  const main=path.join(root,'tests/native-read-only-round-storage/main.swift');
  execFileSync('/usr/bin/swiftc',['native/SoulGolfWatchVault.swift','native/SoulGolfRoundEvent.swift','native/SoulGolfRoundJournal.swift',main,'-o',binary],{cwd:root,stdio:'pipe'});
  assert.match(execFileSync(binary,{encoding:'utf8'}),/PASS read-only round storage/);
  fs.rmSync(dir,{recursive:true,force:true});
});
