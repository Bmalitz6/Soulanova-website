import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root=path.resolve(import.meta.dirname,'..');
const cache=new Map();
function load(file){file=path.resolve(file);if(!path.extname(file))file+='.ts';if(cache.has(file))return cache.get(file).exports;const m={exports:{}};cache.set(file,m);const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',js)((id)=>load(path.resolve(path.dirname(file),id)),m,m.exports);return m.exports;}
const {newFieldRound}=load('soulgolf/fieldRound.ts');
const {fieldRoundNextHole,fieldRoundIsFullyScored}=load('soulgolf/fieldRound.ts');
const {saveIndividualHoleScore,startOrResumePhoneCourseRound,registerPhoneCourseRoundForWatch,readActivePhoneCourseRound,readIndividualHoleScore,readMemberPhoneRounds,currentMemberPhoneRound,fieldRoundCurrentHole,phoneRoundPersistenceLabel}=load('soulgolf/phoneRoundStorage.ts');
const {createMemberCourseFlow}=load('soulgolf/memberCourses/flow.ts');
const member='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function fixture({holesToPlay=18,readbackMismatch=false}={}){
 let rounds=[newFieldRound({id:'round-2XS4FGGP-1732464000000-test',memberId:member,publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null),holesToPlay},'2026-11-24T12:00:00.000Z')],events=[];
 const storage={async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:member,rounds:structuredClone(readbackMismatch?rounds.map(r=>({...r,holes:r.holes.map((h,i)=>i===0?{...h,strokes:6}:h)})):rounds)};},async writePhoneFieldRounds(value){rounds=structuredClone(value.rounds);return{saved:true,memberScope:value.memberScope,roundCount:rounds.length};},async readPhoneRoundEvents({roundId}){return{roundId,events:structuredClone(events)};},async appendPhoneRoundEvent({memberScope,event}){events=[...events,event];return{saved:true,memberScope,roundId:event.roundId,events:structuredClone(events)};}};
 return{storage,rounds:()=>rounds,setRounds:value=>{rounds=value;},events:()=>events};
}
const selection={publicId:'2XS4FGGP',courseId:'stony-course',teeId:'blue',hole:1};

test('Android round storage restores a saved score and current hole, with separate snapshots per member',async()=>{
 const {createAndroidPhoneRoundStorage}=load('soulgolf/androidPhoneRoundStorage.ts');
 const {writeAndVerifyPhoneFieldRounds}=load('soulgolf/phoneRoundStorage.ts');
 const {replaceFieldHole,newUnmappedCourseRound}=load('soulgolf/fieldRound.ts');
 const snapshots=new Map();
 const vault={
  readSnapshot:async scope=>snapshots.get(scope)??null,
  replaceSnapshot:async(scope,expected,next)=>{
   if((snapshots.get(scope)??null)!==expected)return false;
   snapshots.set(scope,next);return true;
  },
 };
 const storage=createAndroidPhoneRoundStorage(vault);
 const context={memberId:member,currentMember:()=>member,sessionCurrent:()=>true};
 const initial=newUnmappedCourseRound(member,9,'Samsung test');
 const active=await writeAndVerifyPhoneFieldRounds(storage,member,[initial],()=>true,[]);
 const updated={...replaceFieldHole(active[0],0,{strokes:5,putts:2}),currentHole:2};
 await writeAndVerifyPhoneFieldRounds(storage,member,[updated],()=>true,active);
 const reopened=createAndroidPhoneRoundStorage(vault);
 const restored=await readMemberPhoneRounds(reopened,context);
 assert.equal(restored[0].holes[0].strokes,5);
 assert.equal(restored[0].holes[0].putts,2);
 assert.equal(fieldRoundCurrentHole(restored[0]),2);
 const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 assert.deepEqual(await readMemberPhoneRounds(reopened,{...context,memberId:other,currentMember:()=>other}),[]);
 await assert.rejects(writeAndVerifyPhoneFieldRounds(storage,member,[initial],()=>true,active),/changed before it could be saved/);
 assert.deepEqual(await readMemberPhoneRounds(storage,context),restored);
});

test('manual round account upload mirrors scores and excludes licensed course metadata',()=>{
 const {manualRoundAccountPayload}=load('soulgolf/manualRoundAccount.ts');
 const {newManualFieldRound,replaceFieldHole}=load('soulgolf/fieldRound.ts');
 const round=newManualFieldRound(member,9,'2026-11-24T13:00:00.000Z','cloudtest');
 assert.equal(manualRoundAccountPayload(round),null);
 assert.equal(manualRoundAccountPayload(fixture().rounds()[0]),null);
 const scoring=replaceFieldHole(round,3,{strokes:5,putts:2},'2026-11-24T13:02:00.000Z');
 const payload=manualRoundAccountPayload(scoring);
 assert.deepEqual(payload.p_scorecard.scores.map(({hole,strokes,putts})=>({hole,strokes,putts})),[{hole:4,strokes:5,putts:2}]);
 assert.ok(!JSON.stringify(payload).includes(member));
 assert.ok(!JSON.stringify(payload).includes('courseId'));
 assert.ok(!JSON.stringify(payload).includes('pars'));
 assert.deepEqual(manualRoundAccountPayload({...scoring,deletion:{status:'pending',requestedAt:scoring.updatedAt}}).p_scorecard,{scores:[]});
});

test('Android course scoring commits strokes, resume hole and offline event together through compare-and-write',async()=>{
 const {createAndroidPhoneRoundStorage}=load('soulgolf/androidPhoneRoundStorage.ts');
 const f=fixture();
 let raw=JSON.stringify({schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:member,rounds:f.rounds()});
 let writes=0;
 const storage=createAndroidPhoneRoundStorage({
  readSnapshot:async()=>raw,
  replaceSnapshot:async(_scope,expected,next)=>{
   assert.equal(expected,raw);
   writes++;raw=next;return true;
  },
 });
 await saveIndividualHoleScore(storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:6,putts:2});
 const [saved]=JSON.parse(raw).rounds;
 assert.equal(writes,1);
 assert.equal(saved.holes[0].strokes,6);
 assert.equal(saved.currentHole,2);
 assert.equal(saved.pendingEvents[0].strokes,6);
});

test('individual-hole score saves par-less strokes and putts through encrypted round and event journal before returning',async()=>{
 const f=fixture();let syncPayload=null;
 const saved=await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2,sync:async(round,hole)=>{syncPayload={round,hole};return{ok:true,revision:1,acceptedEvents:1};}});
 assert.equal(saved.round.holes[0].strokes,5);assert.equal(saved.round.holes[0].putts,2);assert.equal(saved.round.pars[0],null);assert.equal(saved.round.sync,'saved');
 assert.equal(f.rounds()[0].holes[0].strokes,5);assert.equal(f.rounds()[0].holes[0].putts,2);assert.equal(f.events().length,1);assert.equal(syncPayload.hole,1);assert.equal(syncPayload.round.pendingEvents[0].strokes,5);
 const reread=await readIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection});assert.equal(reread.strokes,5);assert.equal(reread.putts,2);
});

test('Stony Ford hole screen starts and verifies the exact selected course and tee round',async()=>{
 const f=fixture();f.setRounds([]);const started=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:[5,null,...Array(16).fill(null)]},now:'2026-11-24T14:00:00.000Z',randomSuffix:'build44'});
 assert.equal(started.resumed,false);assert.equal(started.round.courseName,'Stony Ford');assert.equal(started.round.teeName,'Blue');assert.equal(started.round.pars[0],5);assert.equal(started.round.pars[1],null);assert.equal(f.rounds().length,1);
 const resumed=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)},now:'2026-11-24T15:00:00.000Z',randomSuffix:'another'});
 assert.equal(resumed.resumed,true);assert.equal(resumed.round.id,started.round.id);assert.equal(f.rounds().length,1);
});

test('shotgun starts retain the selected hole and saving Hole 18 wraps without prematurely finishing',async()=>{
 const f=fixture();f.setRounds([]);
 const started=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'white',teeName:'White',pars:Array(18).fill(4)},currentHole:10,now:'2026-12-06T12:00:00.000Z',randomSuffix:'shotgun'});
 assert.equal(started.round.currentHole,10);assert.equal(fieldRoundCurrentHole(started.round),10);
 assert.equal(fieldRoundNextHole(started.round,18),1,'the course order wraps after Hole 18');
 const saved=await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{...selection,teeId:'white',hole:18},strokes:5,putts:2});
 assert.equal(saved.round.holes[17].strokes,5);assert.equal(saved.round.currentHole,1,'Hole 18 advances to Hole 1 when the shotgun round is incomplete');
 assert.equal(saved.round.completedAt,null);assert.equal(saved.round.isActive,true);assert.equal(fieldRoundIsFullyScored(saved.round),false);
 assert.equal(f.events().length,1,'the score journal contains one event');
});

test('saving the final missing hole exposes explicit completion and completed history is not resumable',async()=>{
 const f=fixture();const round={...f.rounds()[0],holes:f.rounds()[0].holes.map((hole,index)=>index===17?hole:{...hole,strokes:4,putts:2})};f.setRounds([round]);
 const last=await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{...selection,hole:18},strokes:4,putts:2});
 assert.equal(fieldRoundIsFullyScored(last.round),true);assert.equal(last.round.currentHole,18);assert.equal(last.round.completedAt,null,'saving Hole 18 alone does not erase the explicit Finish Round step');
 const {completePhoneCourseRound}=load('soulgolf/phoneRoundStorage.ts');
 const completed=await completePhoneCourseRound(f.storage,{memberId:member,roundId:last.round.id,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',teeId:'blue'},now:'2026-12-06T13:00:00.000Z'});
 assert.ok(completed.round.completedAt);assert.equal(completed.round.isActive,false);assert.equal(currentMemberPhoneRound(await readMemberPhoneRounds(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true})),null);
 assert.equal(completed.round.holes[17].strokes,4);assert.equal(completed.round.holes.slice(0,18).reduce((sum,hole)=>sum+hole.strokes,0),72);
 assert.equal(f.events().filter(event=>event.kind==='endRound').length,1);
});

test('starting a course round preserves separate manual rounds and does not select another tee round',async()=>{
 const f=fixture(),manual=load('soulgolf/fieldRound.ts').newManualFieldRound(member,9,'2026-11-24T13:00:00.000Z','manualtest');f.setRounds([manual]);
 const selected={publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)};
 const first=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:selected,now:'2026-11-24T14:00:00.000Z',randomSuffix:'first'});
 const otherTee=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{...selected,teeId:'white',teeName:'White'},now:'2026-11-24T14:01:00.000Z',randomSuffix:'second'});
 assert.notEqual(first.round.id,otherTee.round.id);assert.equal(f.rounds().length,3);assert.equal(f.rounds().find(round=>round.id===manual.id)?.publicId,undefined);assert.equal(f.rounds().find(round=>round.id===manual.id)?.holesToPlay,9);
});

test('Courses preserves an existing server-ready Stony Ford round identity instead of demoting it',async()=>{
 const f=fixture(),ready={...f.rounds()[0],serverRevision:8,sync:'saved',pendingEvents:[]};f.setRounds([ready]);
 const selected=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)}});
 let registrations=0;const readiness=await registerPhoneCourseRoundForWatch(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,round:selected.round,currentHole:1,startRound:async()=>{registrations++;return{ok:true,revision:9};}});
 assert.equal(selected.resumed,true);assert.equal(readiness.ready,true);assert.equal(readiness.attempted,false);assert.equal(readiness.round.id,ready.id);assert.equal(readiness.round.serverRevision,8);assert.equal(registrations,0);
});

test('resume Stony Ford White → READY → browse Courses → return remains READY; explicit tee start registers separately',async()=>{
 const f=fixture(),ready={...f.rounds()[0],teeId:'white',teeName:'White',serverRevision:8,sync:'saved',pendingEvents:[]};f.setRounds([ready]);
 const memberContext={memberId:member,currentMember:()=>member,sessionCurrent:()=>true};
 // Resume the existing White round, then run the same registration/readiness
 // predicate used by Start/Resume. A server-confirmed revision must be reused.
 const resumed=await startOrResumePhoneCourseRound(f.storage,{...memberContext,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'white',teeName:'White',pars:Array(18).fill(null)}});
 assert.equal(resumed.resumed,true);assert.equal(resumed.round.id,ready.id);
 let registrations=0;
 const beforeBrowse=await registerPhoneCourseRoundForWatch(f.storage,{...memberContext,round:resumed.round,currentHole:1,startRound:async()=>{registrations++;return{ok:true,revision:9};}});
 assert.equal(beforeBrowse.ready,true);assert.equal(beforeBrowse.attempted,false);assert.equal(beforeBrowse.round.serverRevision,8);
 const course={key:'stony-ford-preview',name:'Stony Ford Golf Course',city:'Fictional City',state:'NY',source:'verified-directory',course:{id:'stony-course'}};
 let courseReceives=0;
 const courseFlow=createMemberCourseFlow({member,currentMember:()=>member,verify:async()=>{},foreground:()=>true,
  provider:{id:'course-discovery-official-links',directory:()=>({courses:[course],note:'Existing directory fixture'}),search:async()=>({courses:[],note:''})},
  nearby:async()=>({latitude:0,longitude:0}),geometry:{customerReceive:false,selectionIdentity:value=>String(value.course?.id),clear(){},dispose(){},readiness:async()=>{courseReceives++;return{ready:false,reason:'not requested'};},receive:async()=>{courseReceives++;throw Error('passive preview must not receive course data');}}});
 assert.equal(await courseFlow.preview(course),true,'opening the Stony Ford result follows the existing passive preview action');
 assert.equal(courseFlow.getSnapshot().selected,course);assert.equal(courseReceives,0,'browsing does not request or receive course data');
 courseFlow.back();assert.equal(courseFlow.getSnapshot().view,'results');courseFlow.dispose();
 const identity={publicId:'2XS4FGGP',courseId:'stony-course'};
 const inspected=await readActivePhoneCourseRound(f.storage,{...memberContext,selection:identity});
 assert.equal(inspected.id,ready.id);assert.equal(inspected.teeId,'white');assert.equal(f.rounds().length,1);assert.equal(f.rounds()[0].id,ready.id);assert.equal(f.rounds()[0].serverRevision,8);
 // Returning from Courses refreshes the active round from the same encrypted
 // store and reevaluates, rather than re-registering, it.
 const returned=await readActivePhoneCourseRound(f.storage,{...memberContext,selection:identity});
 const afterBrowse=await registerPhoneCourseRoundForWatch(f.storage,{...memberContext,round:returned,currentHole:1,startRound:async()=>{registrations++;return{ok:true,revision:9};}});
 assert.equal(afterBrowse.ready,true);assert.equal(afterBrowse.attempted,false);assert.equal(afterBrowse.round.id,ready.id);assert.equal(afterBrowse.round.serverRevision,8);assert.equal(registrations,0);
 const otherTee={publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'white',teeName:'White',pars:Array(18).fill(null)};
 const started=await startOrResumePhoneCourseRound(f.storage,{...memberContext,selection:{...otherTee,teeId:'blue',teeName:'Blue'},now:'2026-11-24T16:00:00.000Z',randomSuffix:'explicit'});
 assert.equal(started.resumed,false);assert.notEqual(started.round.id,ready.id);assert.equal(f.rounds().find(round=>round.id===ready.id).serverRevision,8);assert.equal(f.rounds().length,2);
 const newReadiness=await registerPhoneCourseRoundForWatch(f.storage,{...memberContext,round:started.round,currentHole:1,startRound:async(round,hole)=>{assert.equal(round.id,started.round.id);assert.equal(hole,1);return{ok:true,revision:1,acceptedEventIds:[]};}});
 assert.equal(newReadiness.ready,true);assert.equal(newReadiness.attempted,true);assert.equal(newReadiness.round.serverRevision,1);assert.equal(newReadiness.round.sync,'saved');
});

test('Courses registers a newly selected round before publishing it as Watch-ready',async()=>{
 const f=fixture();f.setRounds([]);const selected=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)}});
 assert.equal(selected.resumed,false);assert.equal(selected.round.serverRevision,0);assert.notEqual(selected.round.sync,'saved');
 const readiness=await registerPhoneCourseRoundForWatch(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,round:selected.round,currentHole:1,startRound:async(round,hole)=>{assert.equal(round.id,selected.round.id);assert.equal(hole,1);return{ok:true,revision:3,acceptedEventIds:[]};}});
 assert.equal(readiness.ready,true);assert.equal(readiness.attempted,true);assert.equal(readiness.round.serverRevision,3);assert.equal(readiness.round.sync,'saved');assert.equal(f.rounds()[0].serverRevision,3);
});

test('Courses registration cannot turn a round with queued score events into Watch-ready',async()=>{
 const f=fixture();f.setRounds([]);const selected=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)}});
 await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2});const before=f.rounds()[0],ids=before.pendingEvents.map(event=>event.id);
 const readiness=await registerPhoneCourseRoundForWatch(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,round:before,currentHole:2,startRound:async()=>({ok:true,revision:3,acceptedEventIds:[]})});
 assert.equal(readiness.ready,false);assert.deepEqual(readiness.round.pendingEvents.map(event=>event.id),ids);assert.equal(readiness.round.serverRevision,3);assert.equal(readiness.round.holes[0].strokes,5);assert.equal(readiness.round.holes[0].putts,2);
});

test('failed Courses registration keeps the local round and does not falsely enable Watch readiness',async()=>{
 const f=fixture();f.setRounds([]);const selected=await startOrResumePhoneCourseRound(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)}});
 const readiness=await registerPhoneCourseRoundForWatch(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,round:selected.round,currentHole:1,startRound:async()=>({ok:false,reason:'unavailable'})});
 assert.equal(readiness.ready,false);assert.equal(readiness.attempted,true);assert.equal(readiness.round.id,selected.round.id);assert.equal(f.rounds()[0].id,selected.round.id);assert.equal(f.rounds()[0].serverRevision,0);assert.notEqual(f.rounds()[0].sync,'saved');
});

test('course round creation refuses account changes and failed encrypted readback',async()=>{
 const f=fixture();f.setRounds([]);const input={memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null)},now:'2026-11-24T14:00:00.000Z',randomSuffix:'build44'};
 await assert.rejects(()=>startOrResumePhoneCourseRound(f.storage,{...input,currentMember:()=>null}),/account changed/i);
 const fail=fixture({readbackMismatch:true});fail.setRounds([]);await assert.rejects(()=>startOrResumePhoneCourseRound(fail.storage,{...input,currentMember:()=>member}),/readback/i);
});

test('save fails closed on account switch and does not write another member round',async()=>{
 const f=fixture();await assert.rejects(()=>saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=> 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',sessionCurrent:()=>true,selection,strokes:5,putts:2}),/account changed/i);assert.equal(f.events().length,0);
});

test('encrypted readback mismatch rejects save before the UI may advance',async()=>{
 const f=fixture({readbackMismatch:true});await assert.rejects(()=>saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2}),/readback/i);assert.equal(f.events().length,0);
});

test('hole-screen save promotes an already-entered round draft into the shared score journal',async()=>{
 const f=fixture();const preentered={...f.rounds()[0],holes:f.rounds()[0].holes.map((hole,index)=>index===0?{...hole,strokes:5,putts:2}:hole)};f.setRounds([preentered]);
 const saved=await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2});
 assert.equal(saved.round.holes[0].strokes,5);assert.equal(f.events().length,1);assert.equal(f.events()[0].strokes,5);
});

test('repeated save of the same score reuses journal state without duplicating its event',async()=>{
 const f=fixture();const input={memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2};
 await saveIndividualHoleScore(f.storage,input);const first=f.events()[0].id;await saveIndividualHoleScore(f.storage,input);
 assert.equal(f.events().length,1);assert.equal(f.events()[0].id,first);
});

test('map scoring persists every scorecard field and corrections without duplicate journal events',async()=>{
 const f=fixture(),input={memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:6,putts:2,fairway:'left',penalties:1,bunkerShots:2,teeClubId:'driver'};
 const first=await saveIndividualHoleScore(f.storage,input);
 assert.deepEqual({strokes:first.round.holes[0].strokes,putts:first.round.holes[0].putts,fairway:first.round.holes[0].fairway,penalties:first.round.holes[0].penalties,bunkerShots:first.round.holes[0].bunkerShots,teeClubId:first.round.holes[0].teeClubId},{strokes:6,putts:2,fairway:'left',penalties:1,bunkerShots:2,teeClubId:'driver'});
 assert.equal(f.events().length,1);assert.equal(f.events()[0].penalties,1);assert.equal(f.events()[0].bunkerShots,2);assert.equal(f.events()[0].teeClubId,'driver');
 const retry=await saveIndividualHoleScore(f.storage,input);assert.equal(retry.round.pendingEvents.length,1);assert.equal(f.events().length,1,'same complete score submission is idempotent');
 const corrected=await saveIndividualHoleScore(f.storage,{...input,penalties:0});assert.equal(corrected.round.holes[0].penalties,0);assert.equal(corrected.round.pendingEvents.length,2,'a real correction receives a distinct journal event');
 const reread=await readIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection});assert.equal(reread.penalties,0);assert.equal(reread.bunkerShots,2);assert.equal(reread.fairway,'left');assert.equal(reread.teeClubId,'driver');
});

test('9-hole round cannot save an out-of-range hole',async()=>{
 const f=fixture({holesToPlay:9});await assert.rejects(()=>saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{...selection,hole:10},strokes:5,putts:2}),/outside the active 9-hole round/i);
});

test('Rounds reads local encrypted rounds and labels manual data separately from server-confirmed account sync',async()=>{
 const f=fixture(),manual=load('soulgolf/fieldRound.ts').newManualFieldRound(member,18,'2026-11-24T13:00:00.000Z','manualtest');
 f.setRounds([{...manual,holes:manual.holes.map((hole,index)=>index===0?{...hole,strokes:5,putts:2}:hole)},f.rounds()[0]]);
 const rounds=await readMemberPhoneRounds(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(rounds.length,2);assert.equal(rounds[0].id,manual.id);assert.equal(rounds[0].holes[0].strokes,5);assert.equal(phoneRoundPersistenceLabel(rounds[0]),'Manual · saved on this iPhone');
 assert.equal(phoneRoundPersistenceLabel({...rounds[1],sync:'saved',serverRevision:4,pendingEvents:[]}),'Saved to your Soulanova account.');
 assert.equal(phoneRoundPersistenceLabel({...rounds[1],sync:'pending'}),'Saved on this iPhone. Account sync is pending.');
 assert.equal(phoneRoundPersistenceLabel({...rounds[1],sync:'saved',serverRevision:4,pendingEvents:[{id:'pending-event'}]}),'Saved on this iPhone. Account sync is pending.');
});

test('hole screen exposes compact score inputs, verified-save action, and keeps map/GPS modes above the canvas',()=>{
 const source=fs.readFileSync(path.join(root,'soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
 assert.match(source,/testID="hole-score-entry"/);assert.match(source,/\['Strokes','Putts'\]/);assert.match(source,/Penalty strokes/);assert.match(source,/Sand shots/);assert.match(source,/Fairway/);assert.match(source,/hole-score-tee-club/);assert.match(source,/accessibilityLabel=\{label\}/);assert.match(source,/saveIndividualHoleScore\(phoneRoundsStorage/);assert.match(source,/testID="save-hole-score-next"/);
 const courseStart=source.indexOf('const startCourseRound=useCallback(async function startCourseRound'),readActive=source.indexOf('readActivePhoneCourseRound(phoneRoundsStorage',courseStart),startExisting=source.indexOf('startOrResumePhoneCourseRound(phoneRoundsStorage',courseStart),confirm=source.indexOf('Start separate round',courseStart);
 assert.ok(courseStart>=0&&readActive>courseStart&&startExisting>readActive&&confirm>readActive,'an active course round must be read before a different-tee round can replace the selected Watch identity');
 const courseList=fs.readFileSync(path.join(root,'soulgolf/memberCourses/CourseSelectionView.tsx'),'utf8');assert.match(courseList,/const preview=\(course:DiscoveryCourse\)=>\{Keyboard\.dismiss\(\);void flow\.preview\(course\);\}[\s\S]*?onPress=\{\(\)=>group\?setExpanded\(open\?undefined:course\.key\):openCourse\(course\)\}/,'opening a course is a preview action, never a round start');
 assert.match(source,/testID="hole-map-mode-controls"[\s\S]*?testID="hole-map-row"/);assert.match(source,/Save & Next Hole/);assert.match(source,/testID="hole-map-canvas"/);assert.match(source,/Previous hole/);assert.match(source,/Next hole/);assert.match(source,/scoreDraftCache\.current\.set\(scoreScope/);
 assert.match(source,/readIndividualHoleScore\(phoneRoundsStorage/);assert.match(source,/value\.strokes===null\?'':String\(value\.strokes\)/);assert.match(source,/value\.putts===null\?'':String\(value\.putts\)/);
 const saveStart=source.indexOf('const saveHoleScore=async()=>'),persist=source.indexOf('saveIndividualHoleScore(phoneRoundsStorage',saveStart),advance=source.indexOf('if(allScored){setScoreMessage(',persist),navigate=source.indexOf('map?.selectHole(nextHole)',persist);
 assert.ok(saveStart>=0&&persist>saveStart&&advance>persist&&navigate>persist,'the score writer resolves before all-scored completion state or next-hole navigation');
 assert.match(source,/testID="finish-course-round"[\s\S]*?Finish Round · Save to History/,'complete scorecards expose an explicit Finish Round action');
 assert.match(source,/catch\(error\)\{setScoreMessage\(error instanceof Error\?error\.message/);assert.ok(source.includes("accessibilityRole={/(failed|unavailable|could not|changed|start or resume|invalid)/i.test(scoreMessage)?'alert':'text'}"));
 const storage=fs.readFileSync(path.join(root,'soulgolf/phoneRoundStorage.ts'),'utf8');assert.match(storage,/writeAndVerifyPhoneFieldRounds\(storage/);assert.doesNotMatch(source,/GIR[\s\S]{0,120}saveIndividualHoleScore/);
 const overview=fs.readFileSync(path.join(root,'soulgolf/SoulGolfRoundOverview.tsx'),'utf8');assert.match(overview,/readMemberPhoneRounds\(phoneRoundsStorage/);assert.match(overview,/phoneRoundPersistenceLabel\(round,scoreStorageDevice\)/);assert.match(overview,/title="Edit Round" onPress=\{\(\)=>restoreRound\(selected.id\)\}/);assert.match(overview,/orderedRounds\.length\?orderedRounds\.map\(renderRoundCard\)/,'Rounds must display the readable local round history before its empty state');assert.doesNotMatch(overview,/No active round selected\./);
 const host=fs.readFileSync(path.join(root,'soulgolf/SoulGolfHostScreen.tsx'),'utf8');assert.match(host,/RoundOverview:[\s\S]*?memberSessionCurrent=\{phoneScoreSessionCurrent\}/);assert.doesNotMatch(host,/RoundOverview:[\s\S]*?memberSessionCurrent=\{\(\)=>runtime\.auth\.isCurrent\(\)/);
 assert.match(host,/NearbyCourses:[\s\S]*?startPhoneRound=\{startPhoneRound\}/);const courses=fs.readFileSync(path.join(root,'soulgolf/memberCourses/MemberCoursesScreen.tsx'),'utf8');assert.match(courses,/startPhoneRound=\{startPhoneRound\}/);
 assert.match(source,/testID="start-resume-course-round"/);assert.match(source,/startOrResumePhoneCourseRound\(phoneRoundsStorage/);assert.match(source,/registerPhoneCourseRoundForWatch\(phoneRoundsStorage/);assert.match(source,/startRound:startPhoneRound/);assert.match(source,/testID="soulgolf-hole-keyboard-safe"/);assert.match(source,/testID="soulgolf-hole-scroll"/);assert.match(source,/keyboardShouldPersistTaps="handled"/);assert.match(source,/paddingBottom:132/);assert.match(source,/height:holeCanvasHeight/);
});
