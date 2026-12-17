import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource().load('soulgolf/roundHistoryModel.ts');
const rounds=()=>programVisualSource().load('soulgolf/fieldRound.ts');
function completeRound({count=18,base=4,offset=0}={}){
 const {newFieldRound,replaceFieldHole,validateFieldRound}=rounds();let value=newFieldRound({id:`round-2XS4FGGP-1795550000000-hist${offset}`,memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array.from({length:18},(_,i)=>i<count?4:null),holesToPlay:count},'2026-11-24T09:00:00.000Z');
 for(let i=0;i<count;i++)value=replaceFieldHole(value,i,{strokes:base+(i%2),putts:2,fairway:i%2?'left':'hit'});
 return validateFieldRound({...value,completedAt:'2026-11-24T12:00:00.000Z',updatedAt:'2026-11-24T12:00:00.000Z'},'member-a');
}

test('round history separates saved final hole from a completed round',()=>{
 const {roundScorecardFacts}=load(),{newFieldRound,replaceFieldHole}=rounds();let value=newFieldRound({id:'round-2XS4FGGP-1795550000000-final',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)});
 for(let i=0;i<18;i++)value=replaceFieldHole(value,i,{strokes:5,putts:2});
 const facts=roundScorecardFacts(value);assert.equal(facts.readyToComplete,true);assert.equal(facts.complete,false);assert.equal(value.completedAt,null);
});

test('encrypted endRound event restores completion only when every selected hole has a saved score',()=>{
 const {newFieldRound,replaceFieldHole,mergeRoundEvents}=rounds(),{makePhoneRoundEvent}=programVisualSource().load('soulgolf/roundSync.ts');let full=newFieldRound({id:'round-2XS4FGGP-1795550000000-restore',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)},'2026-11-24T09:00:00.000Z');
 for(let i=0;i<18;i++)full=replaceFieldHole(full,i,{strokes:5,putts:2});
 const marker=makePhoneRoundEvent(full,18,'endRound',Date.parse('2026-11-24T12:00:00.000Z'),38);assert.ok(marker);
 const restored=mergeRoundEvents({...full,completedAt:null,pendingEvents:[]},[marker]);assert.equal(restored.completedAt,'2026-11-24T12:00:00.000Z');assert.equal(restored.holes[17].strokes,5);assert.ok(restored.pendingEvents?.some(event=>event.kind==='endRound'));
 const partial={...full,completedAt:null,holes:full.holes.map((hole,index)=>index===17?{...hole,strokes:null,putts:null}:hole)};const stillActive=mergeRoundEvents(partial,[marker]);assert.equal(stillActive.completedAt,null);assert.equal(stillActive.holes[17].strokes,null);
});

test('journal retransmission is idempotent across native property ordering and preserves the original event identity',()=>{
 const {newFieldRound,replaceFieldHole,mergeRoundEvents}=rounds(),{makePhoneRoundEvent}=programVisualSource().load('soulgolf/roundSync.ts');
 let value=newFieldRound({id:'round-2XS4FGGP-1795550000000-idempotent',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)},'2026-11-24T09:00:00.000Z');
 value=replaceFieldHole(value,0,{strokes:5,putts:2});
 const event=makePhoneRoundEvent(value,1,'score',Date.parse('2026-11-24T09:05:00.000Z'),2),reordered=Object.fromEntries(Object.entries(event).reverse());
 const restored=mergeRoundEvents(value,[event,reordered]);
 assert.equal(restored.holes[0].strokes,5);assert.equal(restored.holes[0].putts,2);assert.deepEqual(restored.pendingEvents?.map(row=>row.id),[event.id]);assert.equal(restored.nextSequence,4);assert.equal(restored.courseId,'stony');assert.equal(restored.teeId,'blue');
 assert.throws(()=>mergeRoundEvents(value,[event,{...reordered,strokes:6}]),/Conflicting duplicate/);
});

test('sequence collisions are rejected even when one event ID is already acknowledged',()=>{
 const {newFieldRound,replaceFieldHole,mergeRoundEvents}=rounds(),{makePhoneRoundEvent}=programVisualSource().load('soulgolf/roundSync.ts');
 let value=newFieldRound({id:'round-2XS4FGGP-1795550000000-sequence',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)});value=replaceFieldHole(value,0,{strokes:5,putts:2});
 const prior=makePhoneRoundEvent(value,1,'score',Date.now(),2),other={...prior,id:'11111111-1111-4111-8111-111111111111',strokes:6};
 assert.throws(()=>mergeRoundEvents({...value,syncedEventIds:[prior.id]},[prior,other]),/sequence conflict/);
});

test('round completion event rejects malformed or mismatched bindings',()=>{
 const {newFieldRound,mergeRoundEvents}=rounds(),base=newFieldRound({id:'round-2XS4FGGP-1795550000000-malformed',memberId:'member-a',publicId:'2XS4FGGP',courseId:'stony',courseName:'Stony Ford',teeId:'blue',teeName:'Blue',pars:Array(18).fill(4)});
 assert.throws(()=>mergeRoundEvents(base,[{schemaVersion:1,id:'11111111-1111-4111-8111-111111111111',roundId:base.id,publicId:base.publicId,sequence:2,kind:'endRound',hole:1,strokes:null,putts:null,puttFeet:[],teeClubId:'',fairway:null,bunkerShots:0,penalties:0,occurredAt:Date.now()}]),/completion event is malformed/);
});

test('statistics include completed rounds only and keep 9/18 averages separate',()=>{
 const {roundHistoryStatistics}=load(),full=completeRound({count:18,base:4,offset:1}),nine=completeRound({count:9,base:3,offset:2}),partial={...completeRound({count:18,base:10,offset:3}),completedAt:null};
 const stats=roundHistoryStatistics([full,nine,partial]);assert.equal(stats.roundsCompleted,2);assert.equal(stats.average18Strokes,81);assert.equal(stats.average9Strokes,31);assert.equal(stats.average18Putts,36);assert.equal(stats.average9Putts,18);assert.equal(stats.fairwayAccuracy,52);assert.equal(stats.girOpportunities,27);assert.equal(stats.trends.length,2);
 assert.equal(roundHistoryStatistics([full,nine],'round',nine.id).roundsCompleted,1);
});

test('partial-round summaries total putts from played holes and preserve unknown versus zero',()=>{
 const {roundScorecardFacts}=load(),complete=completeRound({count:18,base:4,offset:6});
 const partial={...complete,completedAt:null,holes:complete.holes.map((hole,index)=>index<10?hole:{...hole,strokes:null,putts:null})};
 const facts=roundScorecardFacts(partial);assert.equal(facts.totals.played,10);assert.equal(facts.totals.putts,20);assert.equal(facts.puttsTotal,20);
 const missing={...partial,holes:partial.holes.map((hole,index)=>index===4?{...hole,putts:null}:hole)};
 assert.equal(roundScorecardFacts(missing).puttsTotal,null);assert.deepEqual(roundScorecardFacts(missing).puttsMissingHoles,[5]);
 const zero={...partial,holes:partial.holes.map((hole,index)=>index===0?{...hole,putts:0}:hole)};
 assert.equal(roundScorecardFacts(zero).puttsTotal,18);
});

test('readback mismatch classifier identifies score-count disagreement without changing local scores',()=>{
 const {roundReadbackMismatch}=load(),local=completeRound({offset:7});
 const remote={round:{roundId:local.id,selection:{publicId:local.publicId,courseId:String(local.courseId),teeId:String(local.teeId)},revision:1,status:'completed'},scores:local.holes.slice(0,9).map(hole=>({hole:hole.number,strokes:hole.strokes,putts:hole.putts,penalties:hole.penalties,bunkerShots:hole.bunkerShots}))};
 assert.equal(roundReadbackMismatch(local,remote),'score-count');assert.equal(local.holes.filter(hole=>hole.strokes!==null).length,18);
 assert.equal(roundReadbackMismatch(local,{...remote,scores:[...local.holes.map(hole=>({hole:hole.number,strokes:hole.strokes,putts:hole.putts,penalties:hole.penalties,bunkerShots:hole.bunkerShots})),remote.scores[0]]}),'score-count');
});

test('statistics suppress unverified GIR and score-to-par facts',()=>{
 const {roundHistoryStatistics,roundScorecardFacts}=load(),round=completeRound({offset:4}),unknown={...round,pars:Array(18).fill(null),holes:round.holes.map(hole=>({...hole,par:null}))};
 assert.equal(roundHistoryStatistics([unknown]).girRate,null);assert.equal(roundHistoryStatistics([unknown]).girOpportunities,0);assert.equal(roundScorecardFacts(unknown).relativeToPar,null);
});

test('server readback requires identity, current revision, round state and matching saved scores',()=>{
 const {roundReadbackState}=load(),local=completeRound({offset:5}),remote={round:{roundId:local.id,selection:{publicId:local.publicId,courseId:String(local.courseId),teeId:String(local.teeId)},revision:1,status:'completed'},scores:local.holes.slice(0,18).map(hole=>({hole:hole.number,strokes:hole.strokes,putts:hole.putts,penalties:hole.penalties,bunkerShots:hole.bunkerShots}))};
 assert.equal(roundReadbackState(local,undefined),'not-read');assert.equal(roundReadbackState(local,remote),'verified');assert.equal(roundReadbackState({...local,serverRevision:2},remote),'mismatch');assert.equal(roundReadbackState(local,{...remote,round:{...remote.round,status:'in_progress'}}),'mismatch');assert.equal(roundReadbackState(local,{...remote,scores:[]}), 'mismatch');
});

test('premium rounds exposes completion state, click-through scorecards and distinct sync/readback labels',()=>{
 const source=fs.readFileSync(path.resolve('soulgolf/SoulGolfRoundOverview.tsx'),'utf8');
 assert.match(source,/Round history/);assert.match(source,/Hole-by-hole scorecard/);assert.match(source,/Account copy verified/);assert.match(source,/Account copy not confirmed yet/);assert.match(source,/ready to complete/);assert.match(source,/paddingBottom:132/);assert.match(source,/All rounds/);assert.match(source,/Fairway accuracy/);assert.match(source,/Greens in regulation/);
});

test('Home active-round summary is not inferred from a selected course preview',()=>{
 const host=fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'),'utf8');assert.match(host,/selected\/authorized course is not itself an active round/);assert.doesNotMatch(host,/deliveredRound\?\{courseName:deliveredRound/);
});

test('completed scorecard offers explicit Finish Round after all score saves',()=>{
 const source=fs.readFileSync(path.resolve('soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');assert.match(source,/All hole scores are saved\. Finish Round when you are ready to add it to completed history\./);assert.match(source,/testID="finish-course-round"[\s\S]*?Finish Round · Save to History/);assert.doesNotMatch(source,/Final hole saved and synced/);
});

for(const holeCount of [9,18]){
 test(`a stale Resume opens the ${holeCount}-hole Watch scorecard and keeps it editable`,async()=>{
  const memberId='member-watch-finish',startedAt=Date.now()-60_000,id=`phone:${startedAt}:restore1`;
  let vault,watchReads=0,writes=0,requestedResumeRoundId=id;
  let releaseWatchScores;
  const awaitingWatch=new Promise(resolve=>{releaseWatchScores=resolve;});
  const storage={
   async readPhoneFieldRounds({memberScope}){
    return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(vault)};
   },
   async readManualWatchScorecards({memberScope,roundIds}){
    assert.equal(memberScope,memberId);
    assert.deepEqual([...roundIds],[id]);
    watchReads++;
    return awaitingWatch;
   },
   async writePhoneFieldRounds({memberScope,rounds,expectedRounds}){
    assert.equal(memberScope,memberId);
    if(!writes)assert.equal(JSON.stringify(expectedRounds),JSON.stringify(vault));
    writes++;
    vault=structuredClone(rounds);
    return{saved:true,memberScope,roundCount:vault.length};
   },
  };
  const makeRenderer=()=>programVisualSource(390,844,undefined,{
   effects:true,fontScale:holeCount===18?2:1,
   nativeOverrides:{NativeModules:{SoulWalkWatchConnectivityModule:storage}},
   timers:{setTimeout:()=>0,setInterval:()=>0},
  });
  let renderer=makeRenderer();
  const {newFieldRound,replaceFieldHole}=renderer.load('soulgolf/fieldRound.ts');
  const start=newFieldRound({
   id,memberId,courseId:'local',courseName:'Fixture Course',teeId:'white',teeName:'White',
   pars:Array(18).fill(4),holesToPlay:holeCount,currentHole:2,
  },new Date(startedAt).toISOString());
  vault=[replaceFieldHole(start,0,{strokes:4,putts:0},new Date(startedAt+1).toISOString())];

  const props={
   memberId,currentMember:()=>memberId,memberSessionCurrent:()=>true,
   onResumeRequested:()=>assert.fail('The finished round must never enter active play.'),
   onResumeRound:()=>assert.fail('The finished round must never restart the Watch session.'),
   onResumeRequestHandled(roundId){assert.equal(roundId,id);requestedResumeRoundId=null;},
  };
  function nodes(tree){
   if(Array.isArray(tree))return tree.flatMap(nodes);
   return tree&&typeof tree==='object'?[tree,...nodes(tree.props?.children)]:[];
  }
  const label=node=>[node.props?.children].flat(Infinity).filter(child=>typeof child!=='object').join('');
  const button=(tree,title)=>tree.find(node=>node.type==='Pressable'&&nodes(node).some(child=>child.type==='Text'&&label(child)===title));
  async function renderUntil(predicate){
   const {SoulGolfRoundOverview}=renderer.load('soulgolf/SoulGolfRoundOverview.tsx');
   for(let attempt=0;attempt<20;attempt++){
    const tree=nodes(renderer.expand({type:SoulGolfRoundOverview,props:{...props,requestedResumeRoundId}}));
    renderer.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
    if(predicate(tree))return tree;
   }
   assert.fail('The expected Rounds screen did not arrive.');
  }

  await renderUntil(()=>watchReads>0);
  assert.equal(writes,0,'wait for the Watch before activating the round');
  releaseWatchScores([{roundId:id,holeCount,scores:Array.from({length:holeCount-1},(_,index)=>({
   hole:index+2,strokes:5,putts:2,penalties:0,editedAt:startedAt+100+index,
  }))}]);
  const lastLabel=`Hole ${holeCount}, Par 4, 5 strokes, 2 putts`;
  let tree=await renderUntil(nodes=>nodes.some(node=>node.props?.accessibilityLabel===lastLabel));
  assert.equal(requestedResumeRoundId,null);
  const completion=vault[0].completedAt;
  assert.ok(completion);
  assert.equal(vault[0].isActive,false);
  assert.equal(vault[0].holes[0].putts,0);
  assert.equal(writes,1,'the only write is the merged Watch scorecard');
  const row=tree.find(node=>node.props?.accessibilityLabel===lastLabel);
  assert.deepEqual(nodes(row).filter(node=>node.type==='Text').map(label),
   holeCount===18?[ `Hole ${holeCount}`,'Par 4','5 strokes','2 putts']:[String(holeCount),'4','5','2']);
  // Reopen Rounds with fresh component state. The store is shared across both visits.
  renderer=makeRenderer();
  const historyCard=tree=>tree.find(node=>node.props?.accessibilityLabel?.startsWith('Fixture Course, Completed,'));
  tree=await renderUntil(historyCard);
  historyCard(tree).props.onPress();
  tree=await renderUntil(tree=>button(tree,'Edit Round'));
  button(tree,'Edit Round').props.onPress();
  const input=tree=>tree.find(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Strokes');
  tree=await renderUntil(tree=>input(tree)?.props.value==='4');
  input(tree).props.onChangeText('6');
  tree=await renderUntil(tree=>input(tree)?.props.value==='6');
  button(tree,'Save Changes').props.onPress();
  tree=await renderUntil(tree=>vault[0].holes[0].strokes===6&&!button(tree,'Save Changes')?.props.disabled);
  button(tree,'Close · Keep Round').props.onPress();
  await renderUntil(tree=>tree.some(node=>node.props?.accessibilityLabel==='Hole 1, Par 4, 6 strokes, 0 putts'));
  assert.equal(vault[0].completedAt,completion);
  assert.equal(vault[0].isActive,false);
 });
}
