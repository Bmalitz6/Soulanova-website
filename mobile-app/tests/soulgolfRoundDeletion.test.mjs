import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource().load('soulgolf/roundDeletion.ts');
const roundModel=()=>programVisualSource().load('soulgolf/fieldRound.ts');
function makeRounds(){
 const {newManualFieldRound,replaceFieldHole}=roundModel();
 const one=replaceFieldHole(newManualFieldRound('member-a',9,'2026-11-24T10:00:00.000Z','delete001'),0,{strokes:5,putts:2});
 const two=replaceFieldHole(newManualFieldRound('member-a',9,'2026-11-24T11:00:00.000Z','keep0001'),0,{strokes:4,putts:1});
 return[one,two];
}
function encryptedStore(seed){
 let rows=structuredClone(seed);
 return{get rows(){return structuredClone(rows);},async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(rows)};},async writePhoneFieldRounds({memberScope,rounds:next}){rows=structuredClone(next);return{saved:true,memberScope,roundCount:rows.length};}};
}

test('confirmed delete writes a member-bound pending marker and preserves scores and every other round',async()=>{
 const {markMemberRoundDeleted,visibleMemberRounds,roundDeletionConfirmation}=load(),[target,other]=makeRounds(),store=encryptedStore([target,other]);
 const prompt=roundDeletionConfirmation(target);assert.match(prompt.title,/Delete this round/);assert.match(prompt.message,/Manual round/);assert.match(prompt.message,/5 strokes/);assert.match(prompt.message,/2 putts/);
 assert.match(prompt.message,/hides the round from history on this device/);
 const deleted=await markMemberRoundDeleted(store,{memberId:'member-a',roundId:target.id,currentMember:()=> 'member-a',sessionCurrent:()=>true,now:'2026-11-24T12:00:00.000Z'});
 assert.deepEqual(deleted.deletion,{requestedAt:'2026-11-24T12:00:00.000Z',status:'pending'});
 assert.equal(deleted.holes[0].strokes,5);assert.equal(deleted.holes[0].putts,2);assert.deepEqual(store.rows.find(round=>round.id===other.id),other);
 assert.deepEqual(visibleMemberRounds(store.rows,'member-a').map(round=>round.id),[other.id]);
 assert.equal(store.rows.length,2,'soft deletion retains the original encrypted round record');
});

test('wrong account, changed session, missing round and foreign-member records fail closed',async()=>{
 const {markMemberRoundDeleted}=load(),[target]=makeRounds(),store=encryptedStore([target]);
 await assert.rejects(markMemberRoundDeleted(store,{memberId:'member-b',roundId:target.id,currentMember:()=> 'member-b',sessionCurrent:()=>true}),/Encrypted scorecards could not be verified|not available/);
 await assert.rejects(markMemberRoundDeleted(store,{memberId:'member-a',roundId:target.id,currentMember:()=> 'member-b',sessionCurrent:()=>true}),/account changed/);
 await assert.rejects(markMemberRoundDeleted(store,{memberId:'member-a',roundId:'phone:1795550000000:missing01',currentMember:()=> 'member-a',sessionCurrent:()=>true}),/not available/);
 const foreign=encryptedStore([{...target,memberId:'member-b'}]);
 await assert.rejects(markMemberRoundDeleted(foreign,{memberId:'member-a',roundId:target.id,currentMember:()=> 'member-a',sessionCurrent:()=>true}),/Encrypted scorecards could not be verified/);
 assert.equal(store.rows[0].deletion,undefined);
});

test('offline deletion remains pending and excluded from local history/statistics after encrypted reload',async()=>{
 const {markMemberRoundDeleted,visibleMemberRounds}=load(),[target]=makeRounds(),store=encryptedStore([target]),identity={memberId:'member-a',currentMember:()=> 'member-a',sessionCurrent:()=>true};
 await markMemberRoundDeleted(store,{...identity,roundId:target.id,now:'2026-11-24T12:00:00.000Z'});
 const reloaded=await programVisualSource().load('soulgolf/phoneRoundStorage.ts').readMemberPhoneRounds(store,identity);
 assert.equal(reloaded[0].deletion.status,'pending');
 assert.equal(visibleMemberRounds(reloaded,'member-a').length,0);
 const helper=fs.readFileSync(path.resolve('soulgolf/roundDeletion.ts'),'utf8');
 assert.doesNotMatch(helper,/status:\s*['"]synced/,'client cannot claim server deletion without a server contract');
});

test('pending member tombstones suppress matching rounds from later server history without hiding another account',()=>{
 const {visibleCloudRounds,visibleMemberRounds}=load(),[target,other]=makeRounds(),tombstone={...target,deletion:{requestedAt:'2026-11-24T12:00:00.000Z',status:'pending'}},remote=[{round:{roundId:target.id}},{round:{roundId:other.id}}];
 assert.deepEqual(visibleCloudRounds(remote,[tombstone], 'member-a'),[remote[1]]);
 assert.deepEqual(visibleCloudRounds(remote,[{...tombstone,memberId:'member-b'}], 'member-a'),remote);
 assert.deepEqual(visibleMemberRounds([tombstone,other],'member-a'),[other]);
 const screen=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');assert.match(screen,/visibleCloudRounds\(cloudHistory\.value\.rounds,roundsState,memberId\)/);
});

test('repeated delete is idempotent and does not change its marker timestamp',async()=>{
 const {markMemberRoundDeleted}=load(),[target]=makeRounds(),store=encryptedStore([target]),identity={memberId:'member-a',roundId:target.id,currentMember:()=> 'member-a',sessionCurrent:()=>true};
 const first=await markMemberRoundDeleted(store,{...identity,now:'2026-11-24T12:00:00.000Z'}),again=await markMemberRoundDeleted(store,{...identity,now:'2026-11-25T12:00:00.000Z'});
 assert.deepEqual(again.deletion,first.deletion);assert.equal(store.rows.length,1);
});

test('deleted course round cannot be resumed or edited; selecting its course starts a fresh identity',async()=>{
 const {newFieldRound}=roundModel(),{markMemberRoundDeleted}=load(),storageApi=programVisualSource().load('soulgolf/phoneRoundStorage.ts');
 const round=newFieldRound({id:'round-2XS4FGGP-1795550000000-deleteold',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony-ford',courseName:'Stony Ford Golf Course',teeId:'white',teeName:'White',pars:Array(18).fill(4)},'2026-11-24T10:00:00.000Z'),store=encryptedStore([round]),identity={memberId:'member-a',currentMember:()=> 'member-a',sessionCurrent:()=>true};
 await markMemberRoundDeleted(store,{...identity,roundId:round.id,now:'2026-11-24T12:00:00.000Z'});
 const selection={publicId:'2XS4FGGP',courseId:'stony-ford',courseName:'Stony Ford Golf Course',teeId:'white',teeName:'White',pars:Array(18).fill(4)};
 const started=await storageApi.startOrResumePhoneCourseRound(store,{...identity,selection,now:'2026-11-24T13:00:00.000Z',randomSuffix:'fresh001'});
 assert.equal(started.resumed,false);assert.notEqual(started.round.id,round.id);assert.equal(store.rows.find(row=>row.id===round.id).deletion.status,'pending');
 await storageApi.saveIndividualHoleScore(store,{...identity,selection:{...selection,hole:1},strokes:5,putts:2});
 const preserved=store.rows.find(row=>row.id===round.id);assert.equal(preserved.deletion.status,'pending');assert.equal(preserved.holes[0].strokes,null);
 assert.equal(store.rows.find(row=>row.id===started.round.id).holes[0].strokes,5,'new scoring applies only to the replacement round identity');
});

test('round detail is the only delete entry point and Cancel has no mutation callback',()=>{
 const source=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
 assert.match(source,/Delete Round/);assert.match(source,/‹ Back to Rounds/);assert.match(fs.readFileSync(path.resolve('soulgolf/roundDeletion.ts'),'utf8'),/Delete this round\?/);
 assert.match(source,/courseName[\s\S]*No saved strokes|facts\.totals\.strokes/);
 assert.match(source,/\{text:'Cancel',style:'cancel'\}/);assert.match(source,/\{text:'Delete Round',style:'destructive',onPress:/);
 assert.match(source,/markMemberRoundDeleted\(phoneRoundsStorage/);
 assert.match(source,/visibleMemberRounds\(rounds,memberId\)/);
 const action=source.slice(source.indexOf('Delete Round'),source.indexOf('</ScrollView>',source.indexOf('Delete Round')));
 assert.ok(action.includes("{text:'Cancel',style:'cancel'}"));
});

test('deletion markers survive journal reconciliation and cannot be silently synced as score events',()=>{
 const {mergeRoundEvents}=roundModel(),[target]=makeRounds(),marked={...target,deletion:{requestedAt:'2026-11-24T12:00:00.000Z',status:'pending'}};
 const restored=mergeRoundEvents(marked,[]);assert.deepEqual(restored.deletion,marked.deletion);assert.deepEqual(restored.pendingEvents,[]);
 const sync=programVisualSource().load('soulgolf/roundSync.ts');
 assert.doesNotMatch(sync.createPhoneRoundSyncClient.toString(),/action:\s*['"]delete/,'current sync client must not send an unsupported delete request');
});
