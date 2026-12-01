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

test('completed 18-hole round restores journaled putts when snapshot shares the event millisecond after restart',async()=>{
  const{newFieldRound,replaceFieldHole,mergeRoundEvents}=model(),{makePhoneRoundEvent}=programVisualSource().load('soulgolf/roundSync.ts'),{readMemberPhoneRounds}=api();
  const roundId='round-2XS4FGGP-1795550000000-puttrestore',memberId='member-a';
  let snapshot=newFieldRound({id:roundId,memberId,publicId:'2XS4FGGP',courseId:'stony-ford',courseName:'Stony Ford Golf Course',teeId:'white',teeName:'White',pars:[5,...Array(17).fill(4)]},'2026-11-24T09:00:00.000Z');
  const events=[],putts=Array.from({length:18},(_,index)=>index===0?0:index===1?1:2),strokes=Array.from({length:18},(_,index)=>index===0?7:6);
  for(let index=0;index<18;index++){
    const occurredAt=Date.parse('2026-11-24T10:00:00.000Z')+index;
    const scored=replaceFieldHole(snapshot,index,{strokes:strokes[index],putts:putts[index]},new Date(occurredAt).toISOString());
    events.push(makePhoneRoundEvent(scored,index+1,'score',occurredAt,(index+1)*2));
    snapshot={...snapshot,holes:snapshot.holes.map((hole,holeIndex)=>holeIndex===index?{...hole,strokes:strokes[index],putts:null,editedAt:occurredAt}:hole),updatedAt:new Date(occurredAt).toISOString()};
  }
  const endRound=makePhoneRoundEvent(snapshot,18,'endRound',Date.parse('2026-11-24T10:01:00.000Z'),38);events.push(endRound);
  snapshot={...snapshot,completedAt:'2026-11-24T10:01:00.000Z',updatedAt:'2026-11-24T10:01:00.000Z',pendingEvents:[],sync:'pending'};
  const storage={async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:memberId,rounds:[structuredClone(snapshot)]};},async readPhoneRoundEvents({roundId:requested}){assert.equal(requested,roundId);return{roundId:requested,events:structuredClone(events)};}};
  const [restored]=await readMemberPhoneRounds(storage,{memberId,currentMember:()=>memberId,sessionCurrent:()=>true});
  const{fieldRoundTotals,validateFieldRound}=model();validateFieldRound(restored,memberId);
  assert.equal(restored.completedAt,snapshot.completedAt);assert.equal(restored.holes.length,18);
  assert.deepEqual(restored.holes.map(hole=>hole.putts),putts);assert.equal(fieldRoundTotals(restored).strokes,109);assert.equal(fieldRoundTotals(restored).putts,33);
  assert.equal(restored.holes[0].putts,0,'a recorded zero remains different from missing');assert.equal(restored.pendingEvents.length,19);
  const{roundScorecardFacts}=programVisualSource().load('soulgolf/roundHistoryModel.ts');assert.equal(roundScorecardFacts(restored).puttsTotal,33);assert.deepEqual(roundScorecardFacts(restored).puttsMissingHoles,[]);
  const laterExplicitEdit={...restored,holes:restored.holes.map((hole,index)=>index===0?{...hole,putts:null,editedAt:hole.editedAt+1}:hole)};
  assert.equal(mergeRoundEvents(laterExplicitEdit,events).holes[0].putts,null,'a strictly newer explicit clear remains authoritative');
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

test('opening an existing round from Rounds uses the journal-read and account-registration resume path once',()=>{
  const source=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  assert.match(source,/initialResumeStarted\.current===initialRoundId/);
  assert.match(source,/initialResumeStarted\.current=initialRoundId;setError\(''\);const saved=roundsRef\.current\.find/);
  assert.match(source,/initialResumeState==='failed'/);
  assert.match(source,/recovered=await readJournal\(r\)/);
  assert.match(source,/recovered\.publicId&&startRound&&\(recovered\.sync!==\x27saved\x27\|\|!Number\.isSafeInteger\(recovered\.serverRevision\)\)/);
});

test('Resume keeps the requested round on a restore screen instead of falling through to course selection',()=>{
  const phone=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  const resume=phone.slice(phone.indexOf('const resume=useCallback'),phone.indexOf('\n useEffect(()=>{if(!ready||!initialRoundId',phone.indexOf('const resume=useCallback')));
  assert.match(phone,/if\(initialRoundId&&round\?\.id!==initialRoundId\)\{return <View/);
  assert.match(phone,/Restoring the saved course, tee, hole and scores/);
  assert.match(phone,/Try Resume Again/);
  assert.doesNotMatch(phone.slice(phone.indexOf('if(initialRoundId&&round?.id!==initialRoundId)'),phone.indexOf('const saveAndNext=')),/teeOptions\.length\?/,
    'the course/tee picker is not rendered while a requested saved round is unresolved');
  assert.ok(resume.indexOf('onResumeRequested?.(r)')>=0&&resume.indexOf('onResumeRequested?.(r)')<resume.indexOf('recovered=await readJournal(r)'),
    'the profile-only renewal trigger starts before journal readback');
  assert.ok(resume.indexOf('setActiveRound(recovered)')<resume.indexOf('onResumeRound?.()'),
    'Watch preparation runs only after the restored identity is published');
  const overview=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
  assert.match(overview,/onResumeRequested=\{onResumeRequested\}/,'the Rounds Resume action must pass its saved round through the explicit-resume callback');
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  assert.match(host,/const onPhoneRoundResumeRequested=useCallback\(\(round:FieldRound\)=>\{if\(round\.memberId===memberId&&currentMemberId\(\)===memberId\)void renewEnrollmentProfile\(\);/,
    'profile enrollment/renewal runs for any authenticated member round, not only the historic Stony Ford identifier');
  const watchResume=host.slice(host.indexOf('const resumeWatchRoundDelivery='),host.indexOf('const onPhoneRoundResumeRequested='));
  assert.ok(watchResume.indexOf('await renewEnrollmentProfile()')<watchResume.indexOf('createWatchRoundDeliveryIntent'),
    'the independent profile migration is not gated on Watch intent eligibility');
  assert.match(host,/profileRenewalRef\.current=state/,'concurrent Resume and Watch preparation share one profile renewal request');
});

test('Stony Ford phone round reports the V3 authorization gate and never queues licensed data',()=>{
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  const overview=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
  const sender=fs.readFileSync(path.resolve('soulgolf/licensedWatchScorecardV2.ts'),'utf8');
  assert.match(host,/Your round is saved on this iPhone\. Sync it to your account before starting the Watch round\./);
  assert.match(host,/account-round-revision-unavailable/);
  assert.match(host,/watchRoundRetry\.setIntent\(\{memberId,roundId:round\.id,roundRevision:Number\(round\.serverRevision\),courseId:String\(round\.courseId\),teeId:String\(round\.teeId\)\}\)/);
  const retry=fs.readFileSync(path.resolve('soulgolf/watchRoundDeliveryRetry.ts'),'utf8');
  assert.match(retry,/Course access is ready\. Waiting for your Watch to reconnect/);
  assert.match(retry,/authorizationCycles/);
  assert.match(retry,/maxDeliveryAttempts/);
  assert.match(host,/current member session is not verified/);
  assert.match(host,/current verified course receipt does not match this course and tee/);
  assert.match(overview,/watchDeliveryStatus=\{watchDeliveryStatus\}/);
  assert.match(sender,/licensedWatchV2Enabled=ownerFieldTestEnabled&&process\.env\.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED==='true'/);
  assert.match(sender,/reason:'licensed-watch-v2-disabled'/);
  assert.match(host,/direct-cache-v3-disabled/);
  const native=fs.readFileSync(path.resolve('ios/mobileapp/SoulGolfTransientModule.swift'),'utf8');
  assert.match(native,/guard publicId != "2XS4FGGP" else\{reject\("GOLF_WATCH_PROTOCOL_UNAVAILABLE"/);
});

test('Watch reports no received Stony Ford packet and identifies a disabled build gate',()=>{
  const watch=fs.readFileSync(path.resolve('../watchos/SoulWalkWatchConnectivity.swift'),'utf8');
  assert.match(watch,/No signed Stony Ford round packet has been received from iPhone/);
  assert.match(watch,/No Stony Ford course packet was accepted: licensed Watch V2 is disabled in this build/);
  assert.match(watch,/"licensed-watch-v2-disabled"/);
});
