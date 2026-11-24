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

test('statistics include completed rounds only and keep 9/18 averages separate',()=>{
 const {roundHistoryStatistics}=load(),full=completeRound({count:18,base:4,offset:1}),nine=completeRound({count:9,base:3,offset:2}),partial={...completeRound({count:18,base:10,offset:3}),completedAt:null};
 const stats=roundHistoryStatistics([full,nine,partial]);assert.equal(stats.roundsCompleted,2);assert.equal(stats.average18Strokes,81);assert.equal(stats.average9Strokes,31);assert.equal(stats.average18Putts,36);assert.equal(stats.average9Putts,18);assert.equal(stats.fairwayAccuracy,52);assert.equal(stats.girOpportunities,27);assert.equal(stats.trends.length,2);
 assert.equal(roundHistoryStatistics([full,nine],'round',nine.id).roundsCompleted,1);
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
 assert.match(source,/Round history/);assert.match(source,/Hole-by-hole scorecard/);assert.match(source,/Server readback verified/);assert.match(source,/Server readback not confirmed/);assert.match(source,/ready to complete/);assert.match(source,/paddingBottom:132/);assert.match(source,/All rounds/);assert.match(source,/Fairway accuracy/);assert.match(source,/Greens in regulation/);
});
