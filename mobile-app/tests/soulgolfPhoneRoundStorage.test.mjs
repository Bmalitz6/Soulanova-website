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

test('a first-time member with no encrypted rounds initializes as an empty round list',async()=>{
  const{readMemberPhoneRounds}=api();
  const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:[]};}};
  const rounds=await readMemberPhoneRounds(storage,{memberId:'member-new',currentMember:()=> 'member-new',sessionCurrent:()=>true});
  assert.deepEqual(rounds,[]);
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
  assert.ok(source.indexOf('await saveManualHoleBeforeAdvance')<source.indexOf('await selectHole(saved.nextIndex,saved.round)'));
  assert.match(source,/GIR not calculated because par is unverified\. You can still save the score\./);
  assert.match(source,/writeAndVerifyPhoneFieldRounds\(encryptedRounds,memberId,rows/);
});

test('opening an existing round from Rounds uses the journal-read and account-registration resume path once',()=>{
  const source=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  assert.match(source,/initialResumeStarted\.current===initialRoundId/);
  assert.match(source,/initialResumeStarted\.current=initialRoundId;\s*setError\(''\);\s*const saved=roundsRef\.current\.find/);
  assert.match(source,/initialResumeState==='failed'/);
  assert.match(source,/recovered=await readJournal\(recovered\)/);
  assert.match(source,/recovered\.publicId&&startRound&&\(recovered\.sync!==\x27saved\x27\|\|!Number\.isSafeInteger\(recovered\.serverRevision\)\)/);
});

test('Resume keeps the requested round on a restore screen instead of falling through to course selection',()=>{
  const phone=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  const resume=phone.slice(phone.indexOf('const resume=useCallback'),phone.indexOf('\n useEffect(()=>{',phone.indexOf('const resume=useCallback')));
  assert.match(phone,/if\(initialRoundId&&round\?\.id!==initialRoundId\)\{return <View/);
  assert.match(phone,/Restoring the saved course, tee, hole and scores/);
  assert.match(phone,/Try Resume Again/);
  assert.doesNotMatch(phone.slice(phone.indexOf('if(initialRoundId&&round?.id!==initialRoundId)'),phone.indexOf('const saveAndNext=')),/teeOptions\.length\?/,
    'the course/tee picker is not rendered while a requested saved round is unresolved');
  assert.match(resume,/setActiveRound\(recovered\)/);
  assert.ok(resume.indexOf('setActiveRound(recovered)')<resume.indexOf('onResumeRound?.()'),
    'round preparation runs only after the restored identity is published');
  const overview=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
  assert.match(overview,/onResumeRequested=\{onResumeRequested\}/,'the Rounds Resume action must pass its saved round through the explicit-resume callback');
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  assert.match(host,/const onPhoneRoundResumeRequested=useCallback\(\(round:FieldRound\)=>\{\s*if\(round\.memberId!==memberId\|\|currentMemberId\(\)!==memberId\)return;/,
    'Resume validates the existing authenticated member binding without legacy profile migration');
  const watchResume=host.slice(host.indexOf('const resumeWatchRoundDelivery='),host.indexOf('const onPhoneRoundResumeRequested='));
  assert.match(watchResume,/createWatchRoundDeliveryIntent/,'Watch delivery starts from the restored round identity');
  assert.doesNotMatch(watchResume,/renewEnrollmentProfile|deviceCacheEnsureEnrollmentProfile/,
    'the centralized-auth V2 path does not depend on legacy profile migration');
});

test('Stony Ford phone round uses authenticated V2 cache acquisition and direct paired Watch delivery',()=>{
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  const overview=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
  assert.match(host,/prepareMemberCourseV2Watch=useCallback/);
  assert.match(host,/deliverMemberCourseV2Watch=useCallback/);
  assert.match(host,/memberCourseV2SendWatch/);
  assert.match(host,/watchRoundRetry\.setHandlers\(\{prepare:prepareMemberCourseV2Watch,deliver:deliverMemberCourseV2Watch\}\)/);
  assert.match(overview,/watchDeliveryStatus=\{watchDeliveryStatus\}/);
  const retry=fs.readFileSync(path.resolve('soulgolf/watchRoundDeliveryRetry.ts'),'utf8');
  assert.match(retry,/maxDeliveryAttempts/);
  assert.match(retry,/resume\(value:/);
  const native=fs.readFileSync(path.resolve('ios/mobileapp/SoulGolfTransientModule.swift'),'utf8');
  assert.match(native,/func memberCourseV2SendWatch/);
  assert.match(native,/paired-device-direct-volatile/);
  assert.match(native,/session\.isPaired,session\.isWatchAppInstalled,session\.isReachable/);
  assert.match(native,/soulgolf\.member-course-watch-v2-challenge/);
});

test('active round lifecycle preserves Hole 10 start, score, selected hole and current-round identity across background/relaunch reads',async()=>{
  const {newFieldRound,replaceFieldHole,fieldRoundTotals}=model(),{
    startOrResumePhoneCourseRound,persistCurrentMemberPhoneRoundPosition,currentMemberPhoneRound,fieldRoundCurrentHole,readMemberPhoneRounds
  }=api(),memberId='member-a';
  const olderTestRound={...replaceFieldHole(newFieldRound({id:'round-2XS4FGGP-1796000000000-oldtest',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)},'2026-12-04T09:00:00.000Z'),0,{strokes:8,putts:4}),isActive:false,currentHole:2,updatedAt:'2026-12-05T23:59:00.000Z'};
  let vault=[olderTestRound],journals=new Map();
  const storage={
    async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};},
    async writePhoneFieldRounds({memberScope,rounds}){assert.equal(memberScope,memberId);vault=structuredClone(rounds);return{saved:true,memberScope,roundCount:vault.length};},
    async readPhoneRoundEvents({roundId}){return{roundId,events:structuredClone(journals.get(roundId)??[])};},
    async appendPhoneRoundEvent({memberScope,event}){assert.equal(memberScope,memberId);const rows=journals.get(event.roundId)??[];if(!rows.some(value=>value.id===event.id))rows.push(structuredClone(event));journals.set(event.roundId,rows);return{saved:true,memberScope,roundId:event.roundId,events:structuredClone(rows)};},
  };
  const scope={memberId,currentMember:()=>memberId,sessionCurrent:()=>true};
  const selection={publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)};
  const started=await startOrResumePhoneCourseRound(storage,{...scope,selection,currentHole:10,now:'2026-12-05T17:20:00.000Z',randomSuffix:'fresh10'});
  assert.equal(started.resumed,false);assert.equal(started.round.currentHole,10);assert.equal(started.round.isActive,true);
  assert.equal(currentMemberPhoneRound(vault).id,started.round.id,'the newly started round beats an older test round with a later score-edit timestamp');
  const wrongBackTee=await persistCurrentMemberPhoneRoundPosition(storage,{...scope,publicId:selection.publicId,courseId:3182,teeId:497961,backTeeId:999,currentHole:11,expectedRoundId:started.round.id});
  assert.equal(wrongBackTee,null,'list selection must not advance a round with a different back tee');
  assert.equal(fieldRoundCurrentHole(currentMemberPhoneRound(vault)),10);
  await persistCurrentMemberPhoneRoundPosition(storage,{...scope,publicId:selection.publicId,courseId:3182,teeId:497961,currentHole:10});
  const scored=await api().saveIndividualHoleScore(storage,{...scope,selection:{...selection,hole:10},strokes:5,putts:2,fairway:'hit',penalties:0,bunkerShots:0});
  assert.equal(scored.round.currentHole,11);assert.equal(scored.round.isActive,true);
  // Simulate app suspension/background and a fresh process opening the encrypted vault.
  const afterRelaunch=await readMemberPhoneRounds(storage,scope),restored=currentMemberPhoneRound(afterRelaunch);
  assert.equal(restored.id,started.round.id);assert.equal(fieldRoundCurrentHole(restored),11);
  assert.equal(restored.holes[9].strokes,5);assert.equal(restored.holes[9].putts,2);assert.equal(fieldRoundTotals(restored).strokes,5);
  assert.equal(afterRelaunch.find(value=>value.id===olderTestRound.id).holes[0].strokes,8,'the older test round remains intact');
  await persistCurrentMemberPhoneRoundPosition(storage,{...scope,publicId:selection.publicId,courseId:3182,teeId:497961,currentHole:10});
  const lockedAndReopened=await readMemberPhoneRounds(storage,scope);
  assert.equal(fieldRoundCurrentHole(currentMemberPhoneRound(lockedAndReopened)),10,'a deliberate hole jump is durable across another reopen');
  assert.equal(lockedAndReopened.length,2,'active and historical/test records remain preserved');
});

test('round edits leave one authoritative active identity and completion never falls back to an older round',()=>{
  const {newFieldRound,replaceFieldHole,mergeRoundEvents}=model(),{currentMemberPhoneRound,phoneRoundSetAfterWrite}=api(),memberId='member-a';
  const prior=newFieldRound({id:'round-2XS4FGGP-1796000000000-prior',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497962,teeName:'White',pars:Array(18).fill(4)},'2026-12-04T09:00:00.000Z');
  const active=newFieldRound({id:'round-2XS4FGGP-1796500000000-today',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4),currentHole:10},'2026-12-05T12:00:00.000Z');
  const priorEvent={schemaVersion:1,id:'11111111-1111-4111-8111-111111111111',roundId:prior.id,publicId:prior.publicId,sequence:2,kind:'score',hole:11,strokes:6,putts:3,puttFeet:[],teeClubId:'',fairway:'na',bunkerShots:0,penalties:0,occurredAt:1796472000000};
  const activeEvent={...priorEvent,id:'22222222-2222-4222-8222-222222222222',roundId:active.id,sequence:2,hole:10,occurredAt:1796475600000};
  const withEvents=[mergeRoundEvents(prior,[priorEvent]),mergeRoundEvents(active,[activeEvent])];
  assert.throws(()=>mergeRoundEvents(active,[priorEvent]),/Round event binding changed/,'the recovered events cannot be reattached to a different pre-existing round ID');
  const afterEdit=phoneRoundSetAfterWrite(withEvents,withEvents[1],memberId);
  assert.equal(afterEdit.filter(round=>round.isActive===true).length,1);
  assert.equal(currentMemberPhoneRound(afterEdit).id,active.id);
  assert.equal(afterEdit.find(round=>round.id===prior.id).pendingEvents[0].id,priorEvent.id,'older server-bound event remains untouched');
  const currentRound=afterEdit.find(round=>round.id===active.id),completed={...currentRound,holes:currentRound.holes.map(hole=>({...hole,strokes:hole.strokes??5,putts:hole.putts??2})),completedAt:'2026-12-05T22:00:00.000Z'};
  const afterFinish=phoneRoundSetAfterWrite(afterEdit,completed,memberId);
  assert.ok(afterFinish.every(round=>round.isActive===false),'completion clears stale active flags without deleting history');
  assert.equal(currentMemberPhoneRound(afterFinish),null,'Resume does not silently switch to an older test round');
  assert.equal(afterFinish.find(round=>round.id===active.id).pendingEvents[0].id,activeEvent.id,'the active round event remains attached to its original round');
});

test('map Finish Round commits one durable completion event, clears active identity and synchronizes completed history',async()=>{
  const{newFieldRound}=model(),{completePhoneCourseRound,currentMemberPhoneRound,readMemberPhoneRounds}=api(),memberId='member-finish';
  const id='round-2XS4FGGP-1796500000000-finish';let rounds=[newFieldRound({id,memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)},'2026-12-05T12:00:00.000Z')],events=[];
  rounds=[{...rounds[0],holes:rounds[0].holes.map(hole=>({...hole,strokes:5,putts:2})),currentHole:18,isActive:true}];
  const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(rounds)};},async writePhoneFieldRounds({memberScope,rounds:value}){rounds=structuredClone(value);return{saved:true,memberScope,roundCount:rounds.length};},async readPhoneRoundEvents({roundId}){return{roundId,events:structuredClone(events)};},async appendPhoneRoundEvent({memberScope,event}){if(!events.some(row=>row.id===event.id))events.push(structuredClone(event));return{saved:true,memberScope,roundId:event.roundId,events:structuredClone(events)};}};
  const scope={memberId,currentMember:()=>memberId,sessionCurrent:()=>true},selection={publicId:'2XS4FGGP',courseId:3182,teeId:497961};let submitted=0;
  const complete=await completePhoneCourseRound(storage,{...scope,roundId:id,selection,now:'2026-12-06T12:00:00.000Z',sync:async(round)=>{submitted++;return{ok:true,revision:4,acceptedEventIds:round.pendingEvents.map(event=>event.id)};}});
  assert.equal(complete.round.completedAt,'2026-12-06T12:00:00.000Z');assert.equal(complete.round.isActive,false);assert.equal(complete.round.holes[17].strokes,5);assert.equal(complete.synced,true);assert.equal(complete.round.pendingEvents.length,0);assert.equal(events.filter(event=>event.kind==='endRound').length,1);assert.equal(currentMemberPhoneRound(await readMemberPhoneRounds(storage,scope)),null);
  const repeated=await completePhoneCourseRound(storage,{...scope,roundId:id,selection,now:'2026-12-06T12:01:00.000Z',sync:async()=>{submitted++;return{ok:true,revision:5,acceptedEvents:0};}});
  assert.equal(repeated.round.completedAt,'2026-12-06T12:00:00.000Z');assert.equal(events.filter(event=>event.kind==='endRound').length,1);assert.equal(submitted,1);assert.equal(rounds[0].holes[0].strokes,5);
});

test('Finish Round rejects incomplete scorecards without changing saved round data',async()=>{
  const{newFieldRound}=model(),{completePhoneCourseRound}=api(),memberId='member-incomplete';let writes=0;
  const round=newFieldRound({id:'round-2XS4FGGP-1796500000000-incomplete',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)},'2026-12-05T12:00:00.000Z');
  const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:[round]};},async writePhoneFieldRounds(){writes++;throw Error('must not write');}};
  await assert.rejects(completePhoneCourseRound(storage,{memberId,roundId:round.id,currentMember:()=>memberId,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:3182,teeId:497961}}),/all 18 holes/);assert.equal(writes,0);assert.equal(round.completedAt,null);assert.equal(round.isActive,true);
});

test('hole field edits are durably serialized through the sole-active-round writer',()=>{
  const phone=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
  assert.match(phone,/const update=\(patch:Partial<FieldHole>\)=>\{const current=roundRef\.current;if\(!current\)return;const next=replaceFieldHole\(current,indexRef\.current,patch\);setActiveRound\(next\);void persistAndSet\(next\);\}/,
    'tee club/fairway edits remain responsive while their durable write enforces the single-active-round invariant');
  assert.match(phone,/phoneRoundSetAfterWrite\(roundsRef\.current,next,memberId\)/,
    'score saves, sync acknowledgments and completion share the same active-round invariant');
});

test('phone scorecard saves the score event and next-hole resume position as one durable unit',async()=>{
  const {newFieldRound,replaceFieldHole}=model(),{queuePhoneRoundScore,writeAndVerifyPhoneFieldRounds,readMemberPhoneRounds,currentMemberPhoneRound}=api();
  const memberId='member-a',round=newFieldRound({id:'round-2XS4FGGP-1796500000000-hole10',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4),currentHole:10},'2026-12-05T17:20:00.000Z');
  let vault=[round];const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};},async writePhoneFieldRounds({memberScope,rounds}){vault=structuredClone(rounds);return{saved:true,memberScope,roundCount:vault.length};},async readPhoneRoundEvents({roundId}){return{roundId,events:[]};}};
  const scored=replaceFieldHole(round,9,{strokes:5,putts:2,fairway:'hit',penalties:1,bunkerShots:0});
  const queued=queuePhoneRoundScore(scored,9,Date.parse('2026-12-05T17:35:00.000Z'));
  await writeAndVerifyPhoneFieldRounds(storage,memberId,[queued],()=>true);
  const [restored]=await readMemberPhoneRounds(storage,{memberId,currentMember:()=>memberId,sessionCurrent:()=>true});
  assert.equal(currentMemberPhoneRound([restored]).id,round.id);assert.equal(restored.currentHole,11);assert.equal(restored.isActive,true);
  assert.equal(restored.holes[9].strokes,5);assert.equal(restored.holes[9].putts,2);assert.equal(restored.pendingEvents.length,1);
  assert.equal(restored.pendingEvents[0].hole,10);assert.equal(restored.pendingEvents[0].strokes,5);assert.equal(restored.pendingEvents[0].putts,2);
  assert.equal(restored.pendingEvents[0].id,queued.pendingEvents[0].id,'relaunch retains the original event ID so sync remains idempotent');
});

test('app foreground recovery uses persisted active identity and hole instead of most recently edited round',()=>{
  const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8'),map=fs.readFileSync(path.resolve('soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
  assert.match(host,/const round=currentMemberPhoneRound\(rounds,current\?\.roundId\)/);
  assert.match(host,/const hole=fieldRoundCurrentHole\(round\)/);
  assert.match(host,/reason==='host-ready'\|\|reason==='phone-foreground'.*showRestoredRoundOnMap\(round,hole\)/);
  assert.doesNotMatch(host,/rounds\.filter\(value=>!value\.completedAt&&!value\.deletion\)\.sort\(\(a,b\)=>Date\.parse\(b\.updatedAt\)/);
  assert.match(map,/persistCurrentMemberPhoneRoundPosition\(phoneRoundsStorage/,'GPS hole selection writes only the matching active round position');
  assert.match(map,/currentHole:number/,'Start Round stores the selected hole, including Hole 10');
  assert.match(map,/CURRENT DISTANCE TO GREEN CENTER/);
  assert.match(map,/const panelOrigin=play\.mode==='live'\?\(play\.position\?\?touch\.point\):touch\.point\?\?play\.position/,'live front/center/back distances stay anchored to the blue GPS fix before the separate target');
});

test('Watch starts in a course-neutral state before any course is selected',()=>{
  const watch=fs.readFileSync(path.resolve('../watchos/SoulWalkWatchConnectivity.swift'),'utf8');
  assert.match(watch,/No authorized course received from iPhone/);
  assert.match(watch,/Select a course and start a round on iPhone to see it here/);
  assert.doesNotMatch(watch,/No signed Stony Ford round packet has been received/);
  assert.doesNotMatch(watch,/No Stony Ford course packet was accepted/);
});


test('release Watch can open the paired scorecard without exposing beta dashboards',()=>{
 const watch=fs.readFileSync(path.resolve('../watchos/SoulWalkWatchView.swift'),'utf8');
 assert.match(watch,/#else\s+if GolfWatchLanding\.showGolf\([\s\S]*?\{\s+pairedGolfScreen\s+\} else \{\s+walkingScreen/);
 const paired=watch.split('private var pairedGolfScreen: some View {')[1].split('private var walkingScreen: some View {')[0];
 assert.match(paired,/if let card = golf.manualGolfCard/);
 assert.match(paired,/manualWatchRound\(card\)/);
 assert.match(watch,/func manualWatchRound[\s\S]*?SoulGolfManualWatchScreen/);
 assert.match(paired,/requestManualGolfCard/);
 assert.doesNotMatch(paired,/synthetic|licensed|derivedGolf|publicHoleMap|golfDashboard/);
 const ready=watch.split('struct SoulWalkReadyContent: View {')[1].split('struct SoulWatchModePicker: View {')[0];
 assert.match(ready,/Button\(action: onGolf\)[\s\S]*?accessibilityLabel\("SoulGolf"\)/);
 assert.doesNotMatch(ready,/#if/);
});

test('front/back tee cards remain one active 18-hole round across Hole 9 to Hole 10 and score save',async()=>{
 const{newFieldRound,fieldRoundTeeForHole}=model(),{startOrResumePhoneCourseRound,saveIndividualHoleScore,readMemberPhoneRounds,currentMemberPhoneRound}=api();
 const memberId='member-paired-nine',now='2026-12-06T16:00:00.000Z';
 const original=newFieldRound({id:'round-2XS4FGGP-1796572800000-paired9',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,backTeeId:497962,teeName:'White',pars:Array(18).fill(4),currentHole:9},now);
 let vault=[original];
 const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};},async writePhoneFieldRounds({memberScope,rounds}){vault=structuredClone(rounds);return{saved:true,memberScope,roundCount:vault.length};}};
 const currentMember=()=>memberId,sessionCurrent=()=>true,selection={publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,backTeeId:497962,teeName:'White',pars:Array(18).fill(4)};
 const resumed=await startOrResumePhoneCourseRound(storage,{memberId,currentMember,sessionCurrent,selection,currentHole:10,now,randomSuffix:'resume10'});
 assert.equal(resumed.resumed,true);assert.equal(resumed.round.id,original.id);assert.equal(resumed.round.currentHole,10);assert.equal(resumed.round.teeId,497961);assert.equal(resumed.round.backTeeId,497962);
 assert.equal(fieldRoundTeeForHole(resumed.round,9),497961);assert.equal(fieldRoundTeeForHole(resumed.round,10),497962);
 const saved=await saveIndividualHoleScore(storage,{memberId,currentMember,sessionCurrent,selection:{publicId:'2XS4FGGP',courseId:3182,teeId:497961,backTeeId:497962,holeTeeId:497962,hole:10},strokes:5,putts:2});
 assert.equal(saved.round.id,original.id);assert.equal(saved.round.currentHole,11);assert.equal(saved.round.holes[9].strokes,5);assert.equal(saved.round.teeId,497961);assert.equal(saved.round.backTeeId,497962);
 const rounds=await readMemberPhoneRounds(storage,{memberId,currentMember,sessionCurrent});assert.equal(currentMemberPhoneRound(rounds).id,original.id);assert.equal(rounds.length,1);
});

test('legacy active round gains its verified back-nine tee without creating a second round',async()=>{
 const{newFieldRound}=model(),{startOrResumePhoneCourseRound}=api();const memberId='member-legacy-pair';
 const legacy=newFieldRound({id:'round-2XS4FGGP-1796572800000-legacy9',memberId,publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4),currentHole:9});let vault=[legacy];
 const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};},async writePhoneFieldRounds({memberScope,rounds}){vault=structuredClone(rounds);return{saved:true,memberScope,roundCount:rounds.length};}};
 const result=await startOrResumePhoneCourseRound(storage,{memberId,currentMember:()=>memberId,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,backTeeId:497962,teeName:'White',pars:Array(18).fill(4)},currentHole:10});
 assert.equal(result.resumed,true);assert.equal(result.round.id,legacy.id);assert.equal(result.round.backTeeId,497962);assert.equal(vault.length,1);
});

test('Resume scoring binding reports a different local record and canonical tee equality without exposing IDs',async()=>{
 const {readIndividualHoleScore}=api(), {newFieldRound}=model();
 const make=(suffix,teeId,backTeeId,startedAt)=>({...newFieldRound({id:'round-PROVIDER-'+Date.parse(startedAt)+'-'+suffix,
  memberId:'member-a',publicId:'PROVIDER',courseId:'901234',teeId,backTeeId,courseName:'Fixture',teeName:'White',pars:Array(18).fill(4)},startedAt),isActive:true,currentHole:18});
 const saved=make('saved',101001,101002,'2026-11-24T12:00:00.000Z');
 const active=make('other',101003,101002,'2026-11-25T12:00:00.000Z');
 const codes=[];
 const result=await readIndividualHoleScore({readPhoneFieldRounds:async()=>({schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:'member-a',rounds:[saved,active]})},{
  memberId:'member-a',currentMember:()=> 'member-a',sessionCurrent:()=>true,expectedRoundId:saved.id,
  selection:{publicId:'PROVIDER',courseId:'901234',teeId:'101001',backTeeId:'101002',holeTeeId:'101002',hole:18},
  resumeBinding:{saved,source:'pair',report:code=>codes.push(code)},onCheck:code=>codes.push(code),
 });
 assert.equal(result.round,null);
 assert.deepEqual(codes,['bind_pair_rx_me_pe_ce_fx_be_mfc_mbc_afx_abc_hc','score_front_tee_id_mismatch']);
});

test('Watch manual score changes only the selected active hole and rejects stale or licensed input',()=>{
 const {newManualFieldRound}=model(),{applyManualWatchScore}=api();
 const manual={...newManualFieldRound('member-a',9),isActive:true,currentHole:3};
 const event={hole:3,strokes:5,putts:2,penalties:1};
 const saved=applyManualWatchScore(manual,event);
 assert.equal(saved.currentHole,4);
 assert.equal(saved.holes[2].strokes,5);
 assert.equal(saved.holes[2].putts,2);
 assert.equal(saved.holes[2].penalties,1);
 assert.deepEqual(saved.holes[1],manual.holes[1]);
 assert.equal(manual.holes[2].strokes,null);
 assert.equal(applyManualWatchScore(saved,event),null);
 assert.equal(applyManualWatchScore({...manual,publicId:'LICENSED-ID'},event),null);
 assert.equal(applyManualWatchScore(manual,{...event,strokes:0}),null);
});

test('Riverbend, Blue Hill and a named unmapped course start, score and resume on the iPhone',async()=>{
 const {newLocalCourseRound,newUnmappedCourseRound,replaceFieldHole}=model();
 const {activatePhoneRoundAtHole,fieldRoundCurrentHole,phoneRoundSetAfterWrite,readMemberPhoneRounds,
  saveManualHoleBeforeAdvance,writeAndVerifyPhoneFieldRounds}=api();
 const memberId='member-a';
 const currentMember=()=>memberId, sessionCurrent=()=>true;
 const riverbend=JSON.parse(fs.readFileSync(new URL('../soulgolf/satellite/riverbendGolfbertSandbox.json',import.meta.url)));
 const blueHillYards=[161,510,330,323,162,416,317,346,449,451,463,284,354,156,449,255,149,400];
 const blueHillPars=[3,5,4,4,3,4,4,4,5,4,5,4,4,3,5,4,3,4];
 const cases=[
  newLocalCourseRound(memberId,{courseId:'golfbert-sandbox-4803',courseName:'Riverbend Golf Complex',
   teeName:'White',holes:riverbend.holes},18),
  newLocalCourseRound(memberId,{courseId:'blue-hill-lakeside-pines-pearl-river',courseName:'Blue Hill Lakeside/Pines',
   teeName:'White',holes:blueHillYards.map((yards,index)=>({number:index+1,yards,par:blueHillPars[index]}))},18),
  newUnmappedCourseRound(memberId,9,'  Local Course Without Provider Data  '),
 ];
 assert.equal(cases[2].courseName,'Local Course Without Provider Data');
 let vault=[];
 const store={
  async writePhoneFieldRounds({memberScope,rounds}){
   vault=structuredClone(rounds);
   return {saved:true,memberScope,roundCount:rounds.length};
  },
  async readPhoneFieldRounds({memberScope}){
   return {schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};
  },
 };
 const write=rows=>writeAndVerifyPhoneFieldRounds(store,memberId,rows,sessionCurrent);
 const reopen=()=>readMemberPhoneRounds(store,{memberId,currentMember,sessionCurrent});
 for(const round of cases){
  assert.equal(round.publicId,undefined);
  const hole=round.holesToPlay===18?10:1;
  await write(activatePhoneRoundAtHole([...vault,round],round.id,hole));
  const [started]=await reopen();
  assert.equal(started.id,round.id);
  assert.equal(fieldRoundCurrentHole(started),hole);
  const scored=replaceFieldHole(started,hole-1,{strokes:5,putts:2});
  await saveManualHoleBeforeAdvance({...scored,currentHole:hole+1},hole-1,[],async updated=>{
   await write(phoneRoundSetAfterWrite(vault,updated,memberId));
   return true;
  });
  const [restored]=await reopen();
  assert.equal(restored.id,round.id);
  assert.equal(fieldRoundCurrentHole(restored),hole+1);
  assert.equal(restored.holes[hole-1].strokes,5);
  assert.equal(restored.holes[hole-1].putts,2);
  assert.equal(restored.holes[hole-1].par,round.holes[hole-1].par);
  assert.equal(restored.holes[hole-1].yards,round.holes[hole-1].yards);
 }
 assert.equal(vault.length,3);
 assert.equal(vault.filter(round=>round.isActive).length,1);
});

test('starting a mapped round preserves a full 100-round history and verifies round 101',async()=>{
 const memberId='member-a';
 const {newManualFieldRound,newLocalCourseRound,upsertFieldRound,replaceFieldHole}=model();
 const {activatePhoneRoundAtHole,readMemberPhoneRounds,writeAndVerifyPhoneFieldRounds}=api();
 const archived=Array.from({length:100},(_,index)=>({
  ...replaceFieldHole(newManualFieldRound(memberId,18,'2026-11-24T12:00:00.000Z',`round${index}`),0,{strokes:5}),
  isActive:false,
 }));
 const round=newLocalCourseRound(memberId,{
  courseId:'golfbert-preview-1234',courseName:'Example Club',teeName:'White',
  holes:Array.from({length:18},(_,index)=>({number:index+1,par:4,yards:350})),
 },18,4);
 let saved=structuredClone(archived);
 const storage={
  async writePhoneFieldRounds({memberScope,rounds}){
   saved=structuredClone(rounds);
   return{saved:true,memberScope,roundCount:saved.length};
  },
  async readPhoneFieldRounds({memberScope}){
   return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(saved)};
  },
 };
 await writeAndVerifyPhoneFieldRounds(storage,memberId,
  activatePhoneRoundAtHole(upsertFieldRound(archived,round,memberId),round.id,4),()=>true);
 const reopened=await readMemberPhoneRounds(storage,{memberId,currentMember:()=>memberId,sessionCurrent:()=>true});
 assert.equal(reopened.length,101);
 assert.equal(reopened[0].id,round.id);
 assert.equal(reopened[0].currentHole,4);
 for(const previous of archived)assert.deepEqual(reopened.find(value=>value.id===previous.id),previous);

 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const snapshotMethods=bridge.slice(bridge.indexOf('func readPhoneFieldRounds'),bridge.indexOf('func readGolfRoundEvents'));
 assert.doesNotMatch(snapshotMethods,/rounds\.count\s*<=\s*100/);
 assert.match(snapshotMethods,/GOLF_PHONE_ROUNDS_CAPACITY/);
});

test('final Watch score completes an 18-hole card before successful encrypted readback',async()=>{
 const {newLocalCourseRound,replaceFieldHole}=model();
 const {applyManualWatchScore,writeAndVerifyPhoneFieldRounds}=api();
 const memberId='member-a';
 const initial=newLocalCourseRound(memberId,{courseId:'golfbert-preview-1234',courseName:'Example Club',
  teeName:'White',holes:Array.from({length:18},(_,index)=>({number:index+1,par:4,yards:350}))},18,18);
 const almost=Array.from({length:17},(_,index)=>index).reduce((r,index)=>replaceFieldHole(r,index,{strokes:4}),initial);
 const event={hole:18,strokes:5,putts:2,penalties:0};
 const completed=applyManualWatchScore(almost,event);
 assert.ok(completed?.completedAt);
 assert.equal(completed.isActive,false);
 assert.equal(completed.holes[17].strokes,5);
 assert.equal(applyManualWatchScore(completed,event),null);
 const missing=applyManualWatchScore(replaceFieldHole(almost,2,{strokes:null}),event);
 assert.equal(missing.completedAt,null);
 assert.equal(missing.currentHole,3);
 assert.equal(missing.holes[17].strokes,5);
 let entries=[];
 const store={
  async writePhoneFieldRounds({memberScope,rounds}){
   entries=structuredClone(rounds);
   return{saved:true,memberScope,roundCount:entries.length};
  },
  async readPhoneFieldRounds({memberScope}){
   return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(entries)};
  },
 };
 const [restored]=await writeAndVerifyPhoneFieldRounds(store,memberId,[completed],()=>true);
 assert.deepEqual(restored,completed);
});

test('a full Watch round syncs in one pass after disconnect and duplicate pulls do not change it',()=>{
 const {newManualFieldRound,replaceFieldHole}=model();
 const {mergeManualWatchScorecards}=api();
 const now=Date.now(), member='member-watch-offline';
 for(const count of [9,18]){
  const round={...newManualFieldRound(member,count,new Date(now-100_000).toISOString()),isActive:true,currentHole:count};
  const scores=Array.from({length:count},(_,index)=>({hole:index+1,strokes:5,putts:2,penalties:0,editedAt:now-3_000+index}));
  const card={roundId:round.id,holeCount:count,scores};
  const rows=mergeManualWatchScorecards([round],[card]);
  assert.ok(rows[0].completedAt);
  assert.equal(rows[0].isActive,false);
  assert.deepEqual(rows[0].holes.slice(0,count).map(hole=>hole.strokes),Array(count).fill(5));
  assert.equal(mergeManualWatchScorecards(rows,[card]),rows);
  const newer=replaceFieldHole(rows[0],0,{strokes:4},new Date(now).toISOString());
  const withPhoneEdit=[newer];
  assert.equal(mergeManualWatchScorecards(withPhoneEdit,[card]),withPhoneEdit);
  const emptyRound=[round];
  assert.equal(mergeManualWatchScorecards(emptyRound,[{...card,roundId:round.id+'other'}]),emptyRound);
 }
});
