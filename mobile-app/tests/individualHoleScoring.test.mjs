import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root=path.resolve(import.meta.dirname,'..');
const cache=new Map();
function load(file){file=path.resolve(file);if(!path.extname(file))file+='.ts';if(cache.has(file))return cache.get(file).exports;const m={exports:{}};cache.set(file,m);const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',js)((id)=>load(path.resolve(path.dirname(file),id)),m,m.exports);return m.exports;}
const {newFieldRound}=load('soulgolf/fieldRound.ts');
const {saveIndividualHoleScore,readIndividualHoleScore,readMemberPhoneRounds,phoneRoundPersistenceLabel}=load('soulgolf/phoneRoundStorage.ts');
const member='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function fixture({holesToPlay=18,readbackMismatch=false}={}){
 let rounds=[newFieldRound({id:'round-2XS4FGGP-1732464000000-test',memberId:member,publicId:'2XS4FGGP',courseId:'stony-course',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(null),holesToPlay},'2026-11-24T12:00:00.000Z')],events=[];
 const storage={async readPhoneFieldRounds(){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:member,rounds:structuredClone(readbackMismatch?rounds.map(r=>({...r,holes:r.holes.map((h,i)=>i===0?{...h,strokes:6}:h)})):rounds)};},async writePhoneFieldRounds(value){rounds=structuredClone(value.rounds);return{saved:true,memberScope:value.memberScope,roundCount:rounds.length};},async readPhoneRoundEvents({roundId}){return{roundId,events:structuredClone(events)};},async appendPhoneRoundEvent({memberScope,event}){events=[...events,event];return{saved:true,memberScope,roundId:event.roundId,events:structuredClone(events)};}};
 return{storage,rounds:()=>rounds,setRounds:value=>{rounds=value;},events:()=>events};
}
const selection={publicId:'2XS4FGGP',courseId:'stony-course',teeId:'blue',hole:1};

test('individual-hole score saves par-less strokes and putts through encrypted round and event journal before returning',async()=>{
 const f=fixture();let syncPayload=null;
 const saved=await saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection,strokes:5,putts:2,sync:async(round,hole)=>{syncPayload={round,hole};return{ok:true,revision:1,acceptedEvents:1};}});
 assert.equal(saved.round.holes[0].strokes,5);assert.equal(saved.round.holes[0].putts,2);assert.equal(saved.round.pars[0],null);assert.equal(saved.round.sync,'saved');
 assert.equal(f.rounds()[0].holes[0].strokes,5);assert.equal(f.rounds()[0].holes[0].putts,2);assert.equal(f.events().length,1);assert.equal(syncPayload.hole,1);assert.equal(syncPayload.round.pendingEvents[0].strokes,5);
 const reread=await readIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection});assert.equal(reread.strokes,5);assert.equal(reread.putts,2);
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

test('9-hole round cannot save an out-of-range hole',async()=>{
 const f=fixture({holesToPlay:9});await assert.rejects(()=>saveIndividualHoleScore(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true,selection:{...selection,hole:10},strokes:5,putts:2}),/outside the active 9-hole round/i);
});

test('Rounds reads local encrypted rounds and labels manual data separately from server-confirmed account sync',async()=>{
 const f=fixture(),manual=load('soulgolf/fieldRound.ts').newManualFieldRound(member,18,'2026-11-24T13:00:00.000Z','manualtest');
 f.setRounds([{...manual,holes:manual.holes.map((hole,index)=>index===0?{...hole,strokes:5,putts:2}:hole)},f.rounds()[0]]);
 const rounds=await readMemberPhoneRounds(f.storage,{memberId:member,currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(rounds.length,2);assert.equal(rounds[0].id,manual.id);assert.equal(rounds[0].holes[0].strokes,5);assert.equal(phoneRoundPersistenceLabel(rounds[0]),'Manual · saved on this iPhone');
 assert.equal(phoneRoundPersistenceLabel({...rounds[1],sync:'saved',serverRevision:4}),'Saved to your account');
 assert.equal(phoneRoundPersistenceLabel({...rounds[1],sync:'pending'}),'Saved on this iPhone · sync pending');
});

test('hole screen exposes compact score inputs, verified-save action, and keeps map/GPS modes above the canvas',()=>{
 const source=fs.readFileSync(path.join(root,'soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
 assert.match(source,/testID="hole-score-entry"/);assert.match(source,/\['Strokes','Putts'\]/);assert.match(source,/accessibilityLabel=\{label\}/);assert.match(source,/saveIndividualHoleScore\(phoneRoundsStorage/);assert.match(source,/testID="save-hole-score-next"/);
 assert.match(source,/testID="hole-map-mode-controls"[\s\S]*?testID="hole-map-row"/);assert.match(source,/Save & Next Hole/);assert.match(source,/testID="hole-map-canvas"/);assert.match(source,/Previous Hole/);assert.match(source,/Next Hole/);assert.match(source,/scoreDraftCache\.current\.set\(scoreScope/);
 assert.match(source,/readIndividualHoleScore\(phoneRoundsStorage/);assert.match(source,/value\.strokes===null\?'':String\(value\.strokes\)/);assert.match(source,/value\.putts===null\?'':String\(value\.putts\)/);
 const saveStart=source.indexOf('const saveHoleScore=async()=>'),persist=source.indexOf('saveIndividualHoleScore(phoneRoundsStorage',saveStart),advance=source.indexOf('if(next){if(map?.selectHole(next))',saveStart);
 assert.ok(saveStart>=0&&persist>saveStart&&advance>persist,'hole navigation must happen only after the shared score writer resolves its encrypted readback');
 assert.match(source,/catch\(error\)\{setScoreMessage\(error instanceof Error\?error\.message/);assert.ok(source.includes("accessibilityRole={/(failed|unavailable|could not|changed|start or resume|invalid)/i.test(scoreMessage)?'alert':'text'}"));
 const storage=fs.readFileSync(path.join(root,'soulgolf/phoneRoundStorage.ts'),'utf8');assert.match(storage,/writeAndVerifyPhoneFieldRounds\(storage/);assert.doesNotMatch(source,/GIR[\s\S]{0,120}saveIndividualHoleScore/);
 const overview=fs.readFileSync(path.join(root,'soulgolf/SoulGolfRoundOverview.tsx'),'utf8');assert.match(overview,/readMemberPhoneRounds\(phoneRoundsStorage/);assert.match(overview,/phoneRoundPersistenceLabel\(localMostRecent\)/);assert.match(overview,/Resume Phone Scorecard/);assert.ok(overview.indexOf('localMostRecent?')>=0&&overview.indexOf('localMostRecent?')<overview.indexOf('No active round selected.'),'Rounds must render verified local rounds before its empty-state message');
 const host=fs.readFileSync(path.join(root,'soulgolf/SoulGolfHostScreen.tsx'),'utf8');assert.match(host,/RoundOverview:[\s\S]*?memberSessionCurrent=\{phoneScoreSessionCurrent\}/);assert.doesNotMatch(host,/RoundOverview:[\s\S]*?memberSessionCurrent=\{\(\)=>runtime\.auth\.isCurrent\(\)/);
});
