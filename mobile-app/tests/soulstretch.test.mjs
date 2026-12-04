import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const root=path.resolve(import.meta.dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'stretchingMediaManifest.json'),'utf8'));
const source=fs.readFileSync(path.join(root,'stretchingCatalog.ts'),'utf8');
const narration=JSON.parse(fs.readFileSync(path.join(root,'stretchingNarrationManifest.json'),'utf8'));
const narrationSource=fs.readFileSync(path.join(root,'stretchingNarration.ts'),'utf8');
const playback=fs.readFileSync(path.join(root,'stretchingPlayback.ts'),'utf8');
const screen=fs.readFileSync(path.join(root,'SoulStretchScreen.tsx'),'utf8');
const require=createRequire(import.meta.url);

function parseRoutines(){
 const marker='export const STRETCH_ROUTINES: StretchRoutine[] = ';
 const start=source.indexOf(marker)+marker.length;
 let depth=0,inString=false,escape=false,end=-1;
 for(let i=start;i<source.length;i++){
  const c=source[i];
  if(inString){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')inString=false;continue;}
  if(c==='"'){inString=true;continue;}
  if(c==='[')depth++;
  if(c===']'){depth--;if(depth===0){end=i+1;break;}}
 }
 return JSON.parse(source.slice(start,end));
}
function roundSequences(routine){
 return routine.roundMovementIds??Array.from({length:routine.rounds},()=>routine.movementIds);
}

test('all 22 exact owner-approved clips match mobile media and Production approval record',()=>{
 assert.equal(manifest.assets.length,22);
 const catalogEntries=[...source.matchAll(/\{id:'([^']+)',name:'([^']+)',category:'([^']+)',file:'([^']+)'/g)];
 const catalogNamesByFile=new Map(catalogEntries.map(match=>[match[4],match[2]]));
 assert.equal(manifest.approval_status,'Owner-approved for Production — exact reviewed filenames, movement mappings, and SHA-256 values');
 assert.equal(manifest.owner_approval.record_filename,'SOULSTRETCH_OWNER_APPROVAL_2026-11-08.json');
 assert.match(manifest.owner_approval.record_sha256,/^[a-f0-9]{64}$/);
 for(const asset of manifest.assets){
  const bytes=fs.readFileSync(path.join(root,`assets/stretching/videos/${asset.filename}`));
  assert.equal(bytes.length,asset.size_bytes,asset.filename+' size');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),asset.sha256,asset.filename+' SHA-256');
  assert.match(source,new RegExp("'"+asset.filename.replace('.','\\.')+"':require\\("));
  assert.equal(asset.approval_status,'Owner-approved for Production — exact reviewed SHA-256');
  assert.equal(catalogNamesByFile.get(asset.filename),asset.owner_approved_movement);
 }
});

test('owner-verified physical identities update labels while preserving original approval provenance',()=>{
 const expected={
  'overhead-reach':['IMG_4098.mov','Standing overhead triceps stretch — left arm','Overhead reach'],
  'shoulder-a':['IMG_4107.mp4','Standing wrist stretch — right wrist (variation A)','Cross-body shoulder stretch, variation A'],
  'shoulder-b':['IMG_4108.mov','Standing wrist stretch — left wrist (variation B)','Cross-body shoulder stretch, variation B'],
  'calf-a':['IMG_4111.mp4','Standing ankle circles — right ankle (variation A)','Standing calf stretch, variation A'],
  'calf-b':['IMG_4112.mp4','Standing ankle circles — left ankle (variation B)','Standing calf stretch, variation B'],
 };
 const movementSource=source.split('export const STRETCH_ROUTINES')[0];
 const movements=new Map([...movementSource.matchAll(/\{id:'([^']+)',name:'([^']+)',category:'([^']+)',file:'([^']+)'[^\n]*identitySource:'owner-confirmed'[^\n]*/g)].map(m=>[m[1],{name:m[2],file:m[4],displayName:m[0].match(/displayName:'([^']+)'/)?.[1]}]));
 for(const [id,[filename,current,original]] of Object.entries(expected)){
  const movement=movements.get(id),asset=manifest.assets.find(item=>item.filename===filename);
  assert.equal(movement?.name,current,id+' current visible label');
  assert.equal(movement?.displayName,({
   'overhead-reach':'Left-Arm Overhead Triceps Stretch',
   'shoulder-a':'Right Wrist Stretch',
   'shoulder-b':'Left Wrist Stretch',
   'calf-a':'Right Ankle Circles',
   'calf-b':'Left Ankle Circles',
  })[id],id+' concise member-facing display label');
  assert.equal(movement?.file,filename,id+' approved file mapping');
  assert.equal(asset?.movement_identification,current,id+' verified manifest identity');
  assert.equal(asset?.movement_identity_review?.current_verified_movement,current,id+' review record');
  assert.equal(asset?.movement_identity_review?.previous_owner_approved_movement,original,id+' original approval provenance');
  assert.equal(asset?.owner_approved_movement,current,id+' updated owner-verified identity');
  assert.equal(asset?.movement_identity_review?.previous_owner_approved_movement,original,id+' original approval provenance preserved');
 }
 const routines=parseRoutines();
 assert.equal(routines.length,24);
 for(const routine of routines)for(const id of ['overhead-reach','shoulder-a','shoulder-b','calf-a','calf-b']){
  if(routine.movementIds.includes(id))assert.ok(movements.has(id),`${routine.title} resolves ${id} to corrected metadata`);
 }
});

test('all 24 routines and every player label resolve through corrected movement display metadata',()=>{
 const displayNames={
  'overhead-reach':'Left-Arm Overhead Triceps Stretch',
  'shoulder-a':'Right Wrist Stretch',
  'shoulder-b':'Left Wrist Stretch',
  'calf-a':'Right Ankle Circles',
  'calf-b':'Left Ankle Circles',
  'hip-flexor-a':'Right Hip Flexor Stretch',
  'hip-flexor-b':'Left Hip Flexor Stretch',
  'hamstring-a':'Right Hamstring Stretch',
 };
 const movements=new Map([...source.matchAll(/\{id:'([^']+)',name:'([^']+)'([^\n]*)/g)].map(m=>[m[1],{name:m[2],displayName:m[3].match(/displayName:'([^']+)'/)?.[1]??null}]));
 for(const [id,label] of Object.entries(displayNames))assert.equal(movements.get(id)?.displayName,label,id+' canonical display name');
 const routines=parseRoutines();assert.equal(routines.length,24);
 for(const routine of routines)for(const id of roundSequences(routine).flat()){
  const movement=movements.get(id);
  assert.ok(movement,`${routine.title} resolves ${id}`);
  assert.ok(movement.displayName||movement.name,`${routine.title} has a member-facing label for ${id}`);
 }
 assert.match(screen,/currentDisplayName/);
 assert.match(screen,/upcomingDisplayName/);
 assert.match(screen,/accessibilityLabel=\{`\$\{item\.displayName\?\?item\.name/);
 assert.match(screen,/item\.displayName\?\?item\.name/);
 assert.match(screen,/movement\.displayName\?\?movement\.name/);
 assert.doesNotMatch(screen,/Cross-body shoulder stretch, variation A|Cross-body shoulder stretch, variation B|Standing calf stretch, variation A|Standing calf stretch, variation B/);
});

test('verified hip and hamstring sides use clear labels without changing neutral narration',()=>{
 const displayNames={'hip-flexor-a':'Right Hip Flexor Stretch','hip-flexor-b':'Left Hip Flexor Stretch','hamstring-a':'Right Hamstring Stretch'};
 for(const [id,label] of Object.entries(displayNames)){
  const movement=source.match(new RegExp(`\\{id:'${id}',[^\\n]+`))?.[0];
  assert.ok(movement,`${id} catalog entry`);
  assert.ok(movement.includes(`displayName:'${label}'`),`${id} verified member label`);
  const audio=narration.assets.find(item=>item.movementId===id);
  assert.equal(audio?.approvalStatus,'owner-approved',`${id} existing narration approval`);
  assert.doesNotMatch(audio?.script??'',/\b(left|right)\b/i,`${id} matching narration remains side-neutral`);
 }
 for(const id of ['figure-four-a','figure-four-b','wide-stance-a','wide-stance-b']){
  const movement=source.match(new RegExp(`\\{id:'${id}',[^\\n]+`))?.[0];
  assert.ok(movement,`${id} catalog entry`);
  assert.doesNotMatch(movement,/displayName:/,`${id} side remains unlabeled pending verification`);
 }
});

test('five owner-approved movement corrections use the matching Miriam script and installed audio hash',()=>{
 const expected={
  'overhead-reach':{filename:'overhead-reach.mp3',movementName:'Left-Arm Overhead Triceps Stretch',sha256:'af17aca902ea40f7f92e50adc956fc83a95b324e6cc071702a76fa3e2028a146',script:'Stand tall and lift your left arm overhead. Bend your elbow, resting your hand behind your head. Gently support the elbow with your right hand. Relax your shoulders, keep your core steady, and breathe slowly. Release with control.'},
  'shoulder-a':{filename:'shoulder-a.mp3',movementName:'Right Wrist Stretch',sha256:'d94519a27e386f80d1a2ce1c4f72b19385bb3e1ec1322d7062efd4746b513621',script:'Extend your right arm forward. Use your left hand to gently guide your wrist into a comfortable stretch. Keep your shoulder relaxed and avoid forcing the movement. Breathe slowly, then release.'},
  'shoulder-b':{filename:'shoulder-b.mp3',movementName:'Left Wrist Stretch',sha256:'77d2d6b49ef40ce9496e864ee42dcbbbfd8a3201dd25f740aa119148c4a3a5f1',script:'Extend your left arm forward. Use your right hand to gently guide your wrist into a comfortable stretch. Keep your shoulder relaxed and avoid forcing the movement. Breathe slowly, then release.'},
  'calf-a':{filename:'calf-a.mp3',movementName:'Right Ankle Circles',sha256:'78e1a3444062d750bfab1334c51fb67b6fb258f9f84d579e0c2c6ae02c4826c2',script:'Stand beside a stable support. Lift your right foot slightly and slowly circle your ankle. Keep the movement smooth and comfortable. Maintain your balance, breathe naturally, and gently lower your foot.'},
  'calf-b':{filename:'calf-b.mp3',movementName:'Left Ankle Circles',sha256:'962db26fcd07ef221ac3b55fd4e917537b668fd5e6b1e5e3e7950e601a42e29a',script:'Stand beside a stable support. Lift your left foot slightly and slowly circle your ankle. Keep the movement smooth and comfortable. Maintain your balance, breathe naturally, and gently lower your foot.'},
 };
 for(const [id,expectedItem] of Object.entries(expected)){
  const item=narration.assets.find(asset=>asset.movementId===id);
  assert.equal(item?.filename,expectedItem.filename,id+' stable MP3 filename');
  assert.equal(item?.movementName,expectedItem.movementName,id+' corrected narration identity');
  assert.equal(item?.script,expectedItem.script,id+' owner-approved script');
  assert.equal(item?.sha256,expectedItem.sha256,id+' approved review hash');
  assert.equal(item?.ownerApprovalDate,'2026-11-11',id+' approval date');
  assert.equal(item?.approvalStatus,'owner-approved',id+' approval gate');
  assert.ok(item.durationSeconds>0&&item.durationSeconds<=29,id+' fits the 29-second movement window');
  const bytes=fs.readFileSync(path.join(root,'assets/stretching/narration/miriam',expectedItem.filename));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),expectedItem.sha256,id+' installed MP3 hash');
  assert.ok(narrationSource.includes(`'${id}': require('./assets/stretching/narration/miriam/${expectedItem.filename}')`),id+' playback mapping');
 }
});

test('22 approved movements are accessible and all 24 programs reference valid IDs',()=>{
 const movementSource=source.split('export const STRETCH_ROUTINES')[0];
 const entries=[...movementSource.matchAll(/\{id:'([^']+)',name:'([^']+)'[^\n]+file:'([^']+)'[^\n]+status:'([^']+)'([^\n]*)/g)];
 const ids=entries.map(m=>m[1]);
 assert.equal(entries.length,22);
 assert.ok(entries.every(m=>m[4]==='identified'));
 const routines=parseRoutines();
 assert.equal(routines.length,24);
 for(const routine of routines)for(const id of routine.movementIds)assert.ok(ids.includes(id));
 for(const id of ['overhead-reset','standing-reset-4113','standing-reset-4114','side-bend','hip-abduction','standing-reset-4123'])assert.ok(routines.some(item=>item.movementIds.includes(id)),id+' included');
 for(const [file,name] of [['IMG_4096.mov','Shoulder Stretch'],['IMG_4113.mov','Calf Raises'],['IMG_4114.mp4','Toe Raises'],['IMG_4115.mp4','Hip Rotations'],['IMG_4117.mp4','Hip Flexor'],['IMG_4123.mp4','Chest Stretch']]){
  const asset=manifest.assets.find(item=>item.filename===file);
  assert.equal(asset?.movement_identification,name);
  assert.equal(asset?.movement_identity_source,'Owner-confirmed');
 }
});

test('approved progression contains six programs at each level and six body-area programs',()=>{
 const routines=parseRoutines();
 for(const level of ['Beginner','Intermediate','Advanced']){
  const items=routines.filter(item=>item.level===level);
  assert.equal(items.length,6,`${level} count`);
  for(const item of items){
   assert.equal(item.collection,'level');
   assert.equal(item.segmentCount,item.movementIds.length*item.rounds,item.id+' segments');
   assert.equal(item.uniqueMovementCount,new Set(item.movementIds).size,item.id+' unique movement count');
  }
 }
 assert.equal(routines.filter(item=>item.collection==='body-area').length,6);
 assert.ok(routines.filter(item=>item.level==='Beginner').every(item=>item.movementIds.length>=5&&item.movementIds.length<=6&&item.rounds===2));
 assert.ok(routines.filter(item=>item.level==='Intermediate').every(item=>item.movementIds.length===10&&item.rounds===2));
 assert.ok(routines.filter(item=>item.level==='Advanced').every(item=>item.movementIds.length===17&&item.rounds===2));
});

test('owner-approved Round 2 alternations and Body Area additions are exact',()=>{
 const byId=Object.fromEntries(parseRoutines().map(item=>[item.id,item]));
 const approvedRounds={
  'full-body-gentle':[['overhead-reach','shoulder-a','hip-flexor-a','hamstring-a','calf-a'],{'shoulder-a':'shoulder-b','hip-flexor-a':'hip-flexor-b','calf-a':'calf-b'}],
  'easy-chest-and-shoulders':[['overhead-reach','overhead-shoulder','hamstring-a','hip-flexor-b','knee-chest','standing-reset-4114'],{'hip-flexor-b':'hip-flexor-a'}],
  'hips-and-legs':[['hip-flexor-a','hip-flexor-b','figure-four-a','figure-four-b','hamstring-a','calf-a','calf-b','knee-chest','adductor','wide-stance-a'],{'wide-stance-a':'wide-stance-b'}],
  'balanced-full-body-flow':[['overhead-reset','overhead-reach','shoulder-a','shoulder-b','standing-reset-4123','hip-flexor-a','hip-flexor-b','side-bend','forward-fold','calf-a'],{'calf-a':'calf-b'}],
  'posterior-chain-mobility':[['forward-fold','hamstring-a','wide-stance-a','wide-stance-b','hip-flexor-b','adductor','calf-a','calf-b','side-bend','standing-reset-4114'],{'hip-flexor-b':'hip-flexor-a'}],
  'lateral-hip-flow':[['figure-four-a','figure-four-b','knee-chest','hip-abduction','hip-flexor-a','hip-flexor-b','wide-stance-a','wide-stance-b','calf-b','hamstring-a'],{'calf-b':'calf-a'}],
  'standing-mobility-circuit':[['overhead-reach','shoulder-a','side-bend','hip-flexor-a','hip-flexor-b','figure-four-a','figure-four-b','adductor','wide-stance-a','forward-fold'],{'shoulder-a':'shoulder-b','wide-stance-a':'wide-stance-b'}],
 };
 for(const [id,[round1,changes]] of Object.entries(approvedRounds)){
  const routine=byId[id],expectedRound2=round1.map(movement=>changes[movement]??movement);
  assert.deepEqual(routine.movementIds,round1,`${id} Round 1 baseline`);
  assert.deepEqual(routine.roundMovementIds,[round1,expectedRound2],`${id} rounds`);
  assert.equal(expectedRound2.length,round1.length,`${id} segment count preserved`);
  assert.equal(routine.segmentCount,round1.length*2,`${id} total segments`);
 }
 assert.equal(Object.keys(approvedRounds).length,7);
 const approvedBody={
  'quick-shoulders-chest':['overhead-shoulder','shoulder-b','shoulder-a','standing-reset-4123'],
  'quick-hips':['hip-flexor-a','hip-flexor-b','side-bend','knee-chest'],
  'quick-supported-balance':['figure-four-b','figure-four-a','knee-chest','hip-abduction'],
  'quick-hamstrings':['forward-fold','hamstring-a','calf-a','calf-b'],
  'quick-inner-thighs':['adductor','wide-stance-b','wide-stance-a','hip-flexor-a','hip-flexor-b'],
 };
 const expectedSeconds={'quick-shoulders-chest':130.775,'quick-hips':131,'quick-supported-balance':127.066,'quick-hamstrings':137.042,'quick-inner-thighs':165};
 for(const [id,sequence] of Object.entries(approvedBody)){
  const routine=byId[id];
  assert.deepEqual(routine.movementIds,sequence,`${id} order`);
  assert.equal(routine.rounds,1,id+' one round');
  assert.equal(routine.segmentCount,sequence.length,id+' segment count');
  assert.equal(routine.seconds,expectedSeconds[id],id+' duration metadata');
  assert.equal(routine.uniqueMovementCount,new Set(sequence).size,id+' unique movement count');
 }
 assert.equal(Object.keys(approvedBody).length,5);
});

test('all changed segments resolve to their approved video and matching Miriam narration',()=>{
 const movementSource=source.split('export const STRETCH_ROUTINES')[0];
 const movements=new Map([...movementSource.matchAll(/\{id:'([^']+)',name:'([^']+)',category:'([^']+)',file:'([^']+)'/g)].map(m=>[m[1],{name:m[2],file:m[4]}]));
 const changedIds=new Set(['shoulder-a','shoulder-b','hip-flexor-a','hip-flexor-b','calf-a','calf-b','wide-stance-a','wide-stance-b','figure-four-a','figure-four-b']);
 for(const id of changedIds){
  const movement=movements.get(id);
  assert.ok(movement,id+' catalog entry');
  const video=manifest.assets.find(asset=>asset.filename===movement.file);
  assert.equal(video?.movement_identity_review?.current_verified_movement??video?.owner_approved_movement,movement.name,id+' verified video identity');
  const audio=narration.assets.find(asset=>asset.movementId===id);
  assert.ok(audio,id+' Miriam audio mapping');
  assert.equal(audio.approvalStatus,'owner-approved',id+' narration approval');
  assert.ok(narrationSource.includes(`'${id}': require('./assets/stretching/narration/miriam/${audio.filename}')`),id+' narration source');
 }
});

test('22 approved Miriam narrations are bundled unchanged and mapped by movement ID',()=>{
 assert.equal(narration.assets.length,22);
 assert.equal(narration.voice.voice,'Miriam');
 assert.equal(narration.voice.model,'eleven_multilingual_v2');
 assert.equal(narration.voice.speed,0.75);
 for(const asset of narration.assets){
  const bytes=fs.readFileSync(path.join(root,'assets/stretching/narration/miriam',asset.filename));
  assert.equal(bytes.length,asset.bytes,asset.filename+' bytes');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),asset.sha256,asset.filename+' SHA-256');
  assert.equal(asset.approvalStatus,'owner-approved');
  assert.ok(narrationSource.includes(`'${asset.movementId}': require('./assets/stretching/narration/miriam/${asset.filename}')`));
 }
 assert.match(narrationSource,/item\.approvalStatus !== 'owner-approved'/);
 assert.match(narrationSource,/\^\[a-f0-9\]\{64\}\$/);
});

test('program durations match exact clips and five-second segment transitions',()=>{
 const {calculateStretchProgramSeconds}=require(path.join(root,'stretchingPlayback.ts'));
 const durations=Object.fromEntries([...source.matchAll(/\{id:'([^']+)'[^\n]*durationSeconds:([0-9.]+)/g)].map(m=>[m[1],Number(m[2])]));
 assert.match(playback,/export const STRETCH_TRANSITION_SECONDS = 5/);
 for(const item of parseRoutines()){
  const rounds=roundSequences(item);
  const segments=rounds.reduce((sum,ids)=>sum+ids.length,0);
  const seconds=rounds.flat().reduce((sum,id)=>sum+durations[id],0)+Math.max(0,segments-1)*5;
  assert.ok(Math.abs(seconds-item.seconds)<0.01,item.id);
  assert.ok(Math.abs(calculateStretchProgramSeconds(item,durations)-seconds)<0.01,item.id+' playback duration calculation');
 }
});

test('repeated rounds resolve in order and stop cleanly at both ends',()=>{
 const {resolveStretchSegment,nextStretchSegmentIndex,stretchProgramSegmentCount,stretchProgramMovementIds}=require(path.join(root,'stretchingPlayback.ts'));
 const program={movementIds:['left','right','center'],rounds:2};
 assert.equal(stretchProgramSegmentCount(program),6);
 assert.deepEqual(Array.from({length:6},(_,index)=>resolveStretchSegment(program,index).movementId),['left','right','center','left','right','center']);
 assert.equal(resolveStretchSegment(program,3).round,2);
 assert.equal(resolveStretchSegment(program,6),null);
 assert.equal(nextStretchSegmentIndex(program,0,-1),null);
 assert.equal(nextStretchSegmentIndex(program,5,1),null);
 assert.equal(nextStretchSegmentIndex(program,4,1),5);
 const alternating={movementIds:['upper','calf-a'],roundMovementIds:[['upper','calf-a'],['upper','calf-b']],rounds:2};
 assert.deepEqual(stretchProgramMovementIds(alternating),['upper','calf-a','upper','calf-b']);
 assert.deepEqual(resolveStretchSegment(alternating,1),{movementId:'calf-a',movementIndex:1,round:1,segmentNumber:2,totalSegments:4,remainingSegments:2});
 assert.deepEqual(resolveStretchSegment(alternating,3),{movementId:'calf-b',movementIndex:1,round:2,segmentNumber:4,totalSegments:4,remainingSegments:0});
});

test('approved timeline advances by schedule without relying on video-ended events',()=>{
 const {createStretchTimeline,startStretchTimeline,tickStretchTimeline}=require(path.join(root,'stretchingPlayback.ts'));
 let timeline=startStretchTimeline(createStretchTimeline([1000,2000],5000));
 timeline=tickStretchTimeline(timeline,900);
 assert.equal(timeline.status,'playing');assert.equal(timeline.remainingMs,100);
 // A short clip is replayed by the native player's loop while this same schedule remains authoritative.
 assert.match(screen,/p\.loop=true/);
 timeline=tickStretchTimeline(timeline,100);
 assert.equal(timeline.status,'transition');assert.equal(timeline.transitionRemainingMs,5000);
 timeline=tickStretchTimeline(timeline,2500);
 assert.equal(timeline.status,'transition');assert.equal(timeline.transitionRemainingMs,2500);
 // A long clip does not extend the approved segment duration; the timeline advances at its deadline.
 timeline=tickStretchTimeline(timeline,2500);
 assert.equal(timeline.status,'playing');assert.equal(timeline.segmentIndex,1);assert.equal(timeline.remainingMs,2000);
 timeline=tickStretchTimeline(timeline,2000);
 assert.equal(timeline.status,'complete');
 assert.match(screen,/addListener\('playToEnd'/);
 assert.doesNotMatch(screen,/playToEnd[\s\S]{0,180}tickStretchTimeline/);
});

test('timeline pause/resume, manual navigation, restart, transition hold and completion are deterministic',()=>{
 const {createStretchTimeline,startStretchTimeline,tickStretchTimeline,pauseStretchTimeline,resumeStretchTimeline,nextStretchTimelineSegment,previousStretchTimelineSegment,restartStretchTimeline}=require(path.join(root,'stretchingPlayback.ts'));
 let state=startStretchTimeline(createStretchTimeline([10000,12000,14000],5000));
 state=tickStretchTimeline(state,3000);state=pauseStretchTimeline(state);
 assert.equal(state.remainingMs,7000);assert.equal(tickStretchTimeline(state,9000).remainingMs,7000);
 state=resumeStretchTimeline(state);assert.equal(state.status,'playing');assert.equal(state.remainingMs,7000);
 state=nextStretchTimelineSegment(state);assert.equal(state.segmentIndex,1);assert.equal(state.remainingMs,12000);
 state=previousStretchTimelineSegment(state);assert.equal(state.segmentIndex,0);assert.equal(state.remainingMs,10000);
 state=restartStretchTimeline(state);assert.equal(state.segmentIndex,0);assert.equal(state.remainingMs,10000);
 state=tickStretchTimeline(state,10000);assert.equal(state.status,'transition');
 state=pauseStretchTimeline(state);assert.equal(tickStretchTimeline(state,6000).transitionRemainingMs,5000);
 state=resumeStretchTimeline(state);state=tickStretchTimeline(state,5000);assert.equal(state.segmentIndex,1);assert.equal(state.status,'playing');
 state=nextStretchTimelineSegment({...state,segmentIndex:2,remainingMs:100});assert.equal(state.segmentIndex,2);assert.equal(state.remainingMs,100);
 assert.equal(nextStretchTimelineSegment(state),state,'manual Next on final segment cannot mark completion');
});

test('every routine timeline preserves approved movement order and repeat-round durations',()=>{
 const {createStretchTimeline,resolveStretchSegment}=require(path.join(root,'stretchingPlayback.ts'));
 const durationById=Object.fromEntries([...source.matchAll(/\{id:'([^']+)'[^\n]*durationSeconds:([0-9.]+)/g)].map(match=>[match[1],Number(match[2])*1000]));
 for(const item of parseRoutines()){
  const rounds=roundSequences(item);
  const orderedIds=rounds.flat();
  const timeline=createStretchTimeline(orderedIds.map(id=>durationById[id]));
  assert.deepEqual(timeline.segmentDurationsMs,orderedIds.map(id=>durationById[id]),item.id+' duration order');
  orderedIds.forEach((id,index)=>assert.equal(resolveStretchSegment(item,index)?.movementId,id,item.id+' movement order'));
 }
});

test('timeline, coordinated player actions and member history are wired',()=>{
 assert.match(playback,/resolveStretchSegment/);
 assert.match(playback,/export function stretchProgramMovementIds/);
 assert.match(screen,/stretchProgramMovementIds\(item\)/);
 assert.match(screen,/resolveStretchSegment\(routine,timeline\.segmentIndex\+1\)/);
 assert.match(playback,/round: roundIndex \+ 1/);
 assert.match(screen,/tickStretchTimeline/);
 assert.match(screen,/setInterval\([\s\S]*?500\)/);
 assert.match(screen,/timelineRef\.current\.status==='playing'/);
 assert.match(screen,/player\.addListener\('statusChange'/);
 assert.match(screen,/player\.addListener\('playingChange'/);
 assert.match(screen,/addListener\('timeUpdate'/);
 assert.match(screen,/timeUpdateEventInterval=__DEV__\?1:0/);
 assert.doesNotMatch(screen,/nativeControls/);
 assert.match(screen,/useAudioPlayer/);
 assert.match(screen,/audioRef\.current\.pause\(\)/);
 assert.match(screen,/audioRef\.current\.seekTo\(0\)/);
 assert.match(screen,/narrationVolume/);
 assert.match(screen,/Narration unavailable for this movement/);
 assert.match(screen,/appendStretchCompletion/);
 assert.match(screen,/timelineRef\.current\.status!=='complete'\)return/);
 assert.match(screen,/usePauseWorkoutOnAppExit/);
 assert.match(screen,/updateTimeline\(pauseStretchTimeline/);
 assert.match(screen,/waitForStretchVideoReady/);
 assert.match(screen,/await videoRef\.current\.replaceAsync\(stretchVideoSources\[currentFile\]\)/);
 assert.doesNotMatch(screen,/videoRef\.current\.replace\(/);
 assert.match(screen,/expectedStatus:'readyToPlay'/);
 assert.match(screen,/readyMediaGeneration\.current!==generation/);
 assert.match(screen,/mediaGeneration\.current\+\+;readyMediaGeneration\.current=-1;expectedNarrationPlaying\.current=false;setMediaPlaying\(false\);videoRef\.current\.pause\(\);audioRef\.current\.pause\(\)/);
 assert.match(screen,/videoSourceId:diagnosticMovement\?\.file/);
 assert.match(screen,/video\.statusChange/);
 assert.match(screen,/video\.playingChange/);
 assert.match(screen,/video\.sourceChange/);
 assert.match(screen,/mediaPlaying\)\)return/);
 assert.match(screen,/STRETCH_DIAGNOSTIC_LIMIT=240/);
 assert.match(screen,/video\.playToEnd/);
 assert.match(screen,/video\.position/);
 assert.match(screen,/audio\.seek\.complete/);
 assert.match(screen,/video\.sourceLoad/);
 assert.match(screen,/audio\.status/);
 assert.match(screen,/soulanova-stretch-history-v1:\$\{memberId\?\?'guest'\}/);
});

test('SoulStretch narration cannot deactivate the shared iOS session at track end',()=>{
 // Expo Audio defaults keepAudioSessionActive to false, which deactivates
 // AVAudioSession after narration completes and can stop the muted video.
 assert.match(screen,/useAudioPlayer\(null,\{updateInterval:500,keepAudioSessionActive:true,allowsExternalPlayback:false\}\)/);
});

test('SoulStretch user pause blocks delayed native auto-start and can resume explicitly',()=>{
 const {shouldAutoStartStretchMedia}=require(path.join(root,'stretchingPlayback.ts'));
 assert.equal(shouldAutoStartStretchMedia('playing',true),false,'explicit pause remains authoritative');
 assert.equal(shouldAutoStartStretchMedia('paused',false),false,'timeline pause remains authoritative');
 assert.equal(shouldAutoStartStretchMedia('playing',false),true,'intentional resume can start media');
 assert.match(screen,/pauseIntent\.current=true;expectedNarrationPlaying\.current=false;setMediaPlaying\(false\);videoRef\.current\.pause\(\);audioRef\.current\.pause\(\)/);
 assert.match(screen,/shouldAutoStartStretchMedia\(timelineRef\.current\.status,pauseIntent\.current\)/);
 assert.match(screen,/pauseIntent\.current=false;diagnostic\('control\.resume'/);
});

test('SoulStretch uses compact playback, progress, complete titles and shared AirPlay guidance',()=>{
 assert.match(screen,/VideoOutputControls player=\{player\}/);
 assert.match(screen,/allowsExternalPlayback=true/);
 assert.match(screen,/IconButton title="Full screen video"/);
 assert.match(screen,/accessibilityLabel="SoulStretch workout progress"/);
 assert.match(screen,/summaryLabel}>NOW/);
 assert.match(screen,/summaryLabel}>UP NEXT/);
 assert.match(screen,/<Text style=\{s\.title\}>\{routine\.title\}<\/Text>/);
 assert.match(screen,/Browse movement library · 22/);
 assert.doesNotMatch(screen,/routine\.title\}[^<]{0,80}numberOfLines/);
});

test('Expo audio seeks use the method API and no audio time getter is assigned',()=>{
 assert.doesNotMatch(screen,/audioRef\.current\.currentTime\s*=/);
 assert.doesNotMatch(screen,/audio\.currentTime\s*=/);
 assert.match(screen,/await audioRef\.current\.seekTo\(0\)/);
 assert.doesNotMatch(screen,/audioRef\.current\.seekTo\(event\.currentTime\)/);
 // Expo Video documents currentTime as a writable seek property; Audio uses seekTo().
 assert.match(screen,/videoRef\.current\.currentTime=0/);
 assert.match(screen,/audioRef\.current\.replace\(narrationSource\)/);
 assert.match(screen,/mediaGeneration\.current\+\+/);
 assert.match(screen,/useVideoPlayer\(stretchVideoSources\['IMG_4097\.mov'\]/);
 assert.doesNotMatch(screen,/APPROVED DEMO|APPROVED MOVEMENT DEMONSTRATION|APPROVED MASTER/);
});

test('queued player commands serialize and discard stale movement work',async()=>{
 const {createPlaybackOperationQueue}=require(path.join(root,'stretchingPlayback.ts'));
 const queue=createPlaybackOperationQueue();
 let generation=1;
 const calls=[];
 let markStarted;
 const started=new Promise(resolve=>{markStarted=resolve});
 const first=queue(()=>generation===1,async()=>{calls.push('first-start');markStarted();await new Promise(resolve=>setTimeout(resolve,5));calls.push('first-end')});
 await started;
 const stale=queue(()=>generation===1,()=>calls.push('stale'));
 generation=2;
 const current=queue(()=>generation===2,()=>calls.push('current'));
 await Promise.all([first,stale,current]);
 assert.deepEqual(calls,['first-start','first-end','current']);
});

test('native video readiness waits for a delayed readyToPlay event before timeline playback',async()=>{
 const {waitForStretchVideoReady}=require(path.join(root,'stretchingPlayback.ts'));
 let status='loading',listener;
 let removed=false;
 const player={get status(){return status},addListener(_event,callback){listener=callback;return{remove(){removed=true}}}};
 let current=true;
 const waiting=waitForStretchVideoReady(player,()=>current,1000);
 await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(status,'loading');
 status='readyToPlay';listener({status});
 assert.equal(await waiting,true);
 assert.equal(removed,true);
});

test('late readiness from a stale source is ignored and does not unlock playback',async()=>{
 const {waitForStretchVideoReady}=require(path.join(root,'stretchingPlayback.ts'));
 let status='loading',listener,removed=false,current=true;
 const player={get status(){return status},addListener(_event,callback){listener=callback;return{remove(){removed=true}}}};
 const waiting=waitForStretchVideoReady(player,()=>current,1000);
 current=false;status='readyToPlay';listener({status});
 assert.equal(await waiting,false);
 assert.equal(removed,true);
});

test('native video readiness errors and timeouts fail closed',async()=>{
 const {waitForStretchVideoReady}=require(path.join(root,'stretchingPlayback.ts'));
 let listener;
 const errored={status:'loading',addListener(_event,callback){listener=callback;return{remove(){}}}};
 const errorWait=waitForStretchVideoReady(errored,()=>true,1000);
 errored.status='error';listener({status:'error'});
 assert.equal(await errorWait,false);
 const stalled={status:'loading',addListener(){return{remove(){}}}};
 assert.equal(await waitForStretchVideoReady(stalled,()=>true,5),false);
});

test('narration interruption pauses synchronized playback only after unexpected audio stop',()=>{
 const {shouldPauseStretchForNarrationInterruption}=require(path.join(root,'stretchingPlayback.ts'));
 const active={expectedNarrationPlaying:true,narrationHasStarted:true,timelineStatus:'playing',videoPlaying:true,audioLoaded:true,audioBuffering:false,audioDuration:24,audioCurrentTime:4};
 assert.equal(shouldPauseStretchForNarrationInterruption(active),true);
 assert.equal(shouldPauseStretchForNarrationInterruption({...active,audioBuffering:true}),false);
 assert.equal(shouldPauseStretchForNarrationInterruption({...active,timelineStatus:'paused'}),false);
 assert.equal(shouldPauseStretchForNarrationInterruption({...active,expectedNarrationPlaying:false}),false);
 assert.equal(shouldPauseStretchForNarrationInterruption({...active,audioCurrentTime:24}),false);
});

test('Stretching remains active in the lineup and navigates from Programs',()=>{
 const lineup=fs.readFileSync(path.join(root,'programLineup.ts'),'utf8');
 assert.match(lineup,/title:'Stretching'[\s\S]*?screen:'stretching'/);
 const app=fs.readFileSync(path.join(root,'App.tsx'),'utf8');
 assert.match(app,/screen === 'stretching'[\s\S]*?SoulStretchScreen/);
});
