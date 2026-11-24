import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const api=()=>programVisualSource().load('soulgolf/phoneRoundStorage.ts');
const model=()=>programVisualSource().load('soulgolf/fieldRound.ts');
const makeManual=()=>model().newManualFieldRound('member-a',18,'2026-11-24T12:00:00.000Z','manual123');
const reorder=(value)=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().reverse().map(key=>[key,reorder(value[key])])):value;

test('manual 5-stroke/2-putt save verifies reordered native JSON and advances only after readback',async()=>{
  const{replaceFieldHole}=model(),{writeAndVerifyPhoneFieldRounds,saveManualHoleBeforeAdvance}=api();
  const initial=makeManual(),scored=replaceFieldHole(initial,0,{strokes:5,putts:2,penalties:0,bunkerShots:0,fairway:'na'});
  let persisted=[];
  const store={
    async writePhoneFieldRounds({memberScope,rounds}){assert.equal(memberScope,'member-a');persisted=JSON.parse(JSON.stringify(rounds));return{saved:true,memberScope,roundCount:rounds.length};},
    async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:reorder(persisted)};},
  };
  const step=await saveManualHoleBeforeAdvance(scored,0,[],async round=>{await writeAndVerifyPhoneFieldRounds(store,'member-a',[round],()=>true);return true;});
  assert.equal(step.nextIndex,1);assert.equal(step.completed,false);assert.equal(step.round.holes[0].par,null);
  assert.equal(persisted[0].holes[0].strokes,5);assert.equal(persisted[0].holes[0].putts,2);
});

test('manual round survives a new scorecard instance after verified encrypted write',async()=>{
  const{replaceFieldHole,validateFieldRound}=model(),{writeAndVerifyPhoneFieldRounds}=api();
  let vault=[];const writeStore={async writePhoneFieldRounds({memberScope,rounds}){vault=JSON.parse(JSON.stringify(rounds));return{saved:true,memberScope,roundCount:rounds.length};},async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:vault};}};
  const scored=replaceFieldHole(makeManual(),0,{strokes:5,putts:2});await writeAndVerifyPhoneFieldRounds(writeStore,'member-a',[scored],()=>true);
  const reopened={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:JSON.parse(JSON.stringify(vault))};}};
  const restored=await reopened.readPhoneFieldRounds({memberScope:'member-a'});
  assert.equal(validateFieldRound(restored.rounds[0],'member-a').holes[0].strokes,5);assert.equal(restored.rounds[0].holes[0].putts,2);assert.equal(restored.rounds[0].holes[0].par,null);
});

test('member-scoped round readback reconciles the same journal event despite native JSON key ordering',async()=>{
  const{newFieldRound,replaceFieldHole,validateFieldRound}=model(),{makePhoneRoundEvent,queuePhoneRoundEvent}=programVisualSource().load('soulgolf/roundSync.ts'),{readMemberPhoneRounds}=api();
  let round=newFieldRound({id:'round-2XS4FGGP-1795550000000-journalread',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony-ford',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)},'2026-11-24T09:00:00.000Z');
  round=replaceFieldHole(round,0,{strokes:5,putts:2});const event=makePhoneRoundEvent(round,1,'score',Date.parse('2026-11-24T09:05:00.000Z'),2);round=queuePhoneRoundEvent(round,event);round={...round,serverRevision:7};
  const storage={async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[round]};},async readPhoneRoundEvents(){return{roundId:round.id,events:[reorder(event)]};}};
  const [restored]=await readMemberPhoneRounds(storage,{memberId:'member-a',currentMember:()=> 'member-a',sessionCurrent:()=>true});
  validateFieldRound(restored,'member-a');assert.equal(restored.holes[0].strokes,5);assert.equal(restored.holes[0].putts,2);assert.equal(restored.pendingEvents.length,1);assert.equal(restored.pendingEvents[0].id,event.id);assert.equal(restored.serverRevision,7);assert.equal(restored.courseId,'stony-ford');assert.equal(restored.teeId,'blue');
});

test('failed encrypted readback is actionable and manual Save & Next does not advance',async()=>{
  const{replaceFieldHole}=model(),{writeAndVerifyPhoneFieldRounds,saveManualHoleBeforeAdvance}=api();
  const scored=replaceFieldHole(makeManual(),0,{strokes:5,putts:2}),badStore={async writePhoneFieldRounds({memberScope,rounds}){return{saved:true,memberScope,roundCount:rounds.length};},async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:[]};}};
  await assert.rejects(saveManualHoleBeforeAdvance(scored,0,[],async round=>{await writeAndVerifyPhoneFieldRounds(badStore,'member-a',[round],()=>true);return true;}),/Encrypted on-device readback could not be verified.*hole did not advance/);
});

test('phone UI keeps GIR informational, saves before advancing and exposes the verified round writer',()=>{
  const source=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  assert.match(source,/saveManualHoleBeforeAdvance\(current,indexRef\.current,orderedPuttFeet,persistAndSet\)/);
  assert.ok(source.indexOf('await saveManualHoleBeforeAdvance')<source.indexOf('selectHole(saved.nextIndex)'));
  assert.match(source,/GIR not calculated because par is unverified\. You can still save the score\./);
  assert.match(source,/writeAndVerifyPhoneFieldRounds\(encryptedRounds,memberId,next/);
});

test('Stony Ford phone round reports why no Watch packet was sent and never queues licensed data',()=>{
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  const overview=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
  const sender=fs.readFileSync(path.resolve('soulgolf/licensedWatchScorecardV2.ts'),'utf8');
  assert.match(host,/No signed Stony Ford Watch packet is available; this build does not queue licensed course data/);
  assert.match(host,/Stony Ford has no signed Watch packet in this session; no background delivery is queued/);
  assert.match(host,/current member session is not verified/);
  assert.match(host,/current verified course receipt does not match this course and tee/);
  assert.match(overview,/watchDeliveryStatus=\{watchDeliveryStatus\}/);
  assert.match(sender,/licensedWatchV2Enabled=ownerFieldTestEnabled&&process\.env\.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED==='true'/);
  assert.match(sender,/reason:'licensed-watch-v2-disabled'/);
  const native=fs.readFileSync(path.resolve('ios/mobileapp/SoulGolfTransientModule.swift'),'utf8');
  assert.match(native,/guard publicId != "2XS4FGGP" else\{reject\("GOLF_WATCH_PROTOCOL_UNAVAILABLE"/);
});

test('Watch reports no received Stony Ford packet and identifies a disabled build gate',()=>{
  const watch=fs.readFileSync(path.resolve('../watchos/SoulWalkWatchConnectivity.swift'),'utf8');
  assert.match(watch,/No signed Stony Ford round packet has been received from iPhone/);
  assert.match(watch,/No Stony Ford course packet was accepted: licensed Watch V2 is disabled in this build/);
  assert.match(watch,/"licensed-watch-v2-disabled"/);
});
