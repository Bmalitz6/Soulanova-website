import {fieldRoundHoleCount,fieldRoundTotals,isGreenInRegulation,type FieldRound} from './fieldRound';
import type {CloudRoundResult} from './roundSync';

export type RoundFilter='all'|'round';
export type RoundReadbackState='verified'|'not-read'|'mismatch';

export type RoundReadbackMismatch='round-identity'|'selection'|'revision'|'status'|'score-count'|'score-facts';
export function roundReadbackMismatch(local:FieldRound,remote:CloudRoundResult|undefined):RoundReadbackMismatch|null{
 if(!remote)return null;
 const selection=remote.round.selection;
 if(remote.round.roundId!==local.id)return 'round-identity';
 if(selection.publicId!==local.publicId||String(selection.courseId)!==String(local.courseId)||String(selection.teeId)!==String(local.teeId))return 'selection';
 if(remote.round.revision<(local.serverRevision??0))return 'revision';
 if(remote.round.status!==(local.completedAt?'completed':'in_progress'))return 'status';
 const scores=new Map(remote.scores.map(score=>[score.hole,score]));
 const played=local.holes.slice(0,fieldRoundHoleCount(local)).filter(hole=>hole.strokes!==null);
 if(remote.scores.length!==played.length||scores.size!==played.length)return 'score-count';
 if(played.some(hole=>{const score=scores.get(hole.number);return !score||score.strokes!==hole.strokes||score.putts!==hole.putts||score.penalties!==hole.penalties||score.bunkerShots!==hole.bunkerShots;}))return 'score-facts';
 return null;
}
export function roundReadbackState(local:FieldRound,remote:CloudRoundResult|undefined):RoundReadbackState{
 if(!remote)return 'not-read';
 return roundReadbackMismatch(local,remote)===null?'verified':'mismatch';
}

function complete(round:FieldRound){return !!round.completedAt&&round.holes.slice(0,fieldRoundHoleCount(round)).every(hole=>hole.strokes!==null);}
export function roundHistoryStatistics(rounds:readonly FieldRound[],filter:RoundFilter='all',roundId?:string|null){
 const selected=filter==='round'?rounds.filter(round=>round.id===roundId):rounds;
 const completed=selected.filter(complete),eighteen=completed.filter(round=>fieldRoundHoleCount(round)===18),nine=completed.filter(round=>fieldRoundHoleCount(round)===9);
 const average=(items:FieldRound[],value:(round:FieldRound)=>number|null)=>{const values=items.map(value).filter((n):n is number=>n!==null);return values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*10)/10:null;};
 const puttRounds=completed.filter(round=>round.holes.slice(0,fieldRoundHoleCount(round)).every(hole=>hole.putts!==null));
 const fairwayOpportunities=completed.flatMap(round=>round.holes.slice(0,fieldRoundHoleCount(round)).filter(hole=>(hole.par===4||hole.par===5)&&hole.fairway!=='na'));
 const girOpportunities=completed.flatMap(round=>round.holes.slice(0,fieldRoundHoleCount(round)).filter(hole=>hole.par!==null&&hole.strokes!==null&&hole.putts!==null));
 const trends=completed.slice().sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt)).map(round=>({id:round.id,date:round.completedAt!,strokes:fieldRoundTotals(round).strokes,holes:fieldRoundHoleCount(round)}));
 return {roundsCompleted:completed.length,average18Strokes:average(eighteen,r=>fieldRoundTotals(r).strokes),average9Strokes:average(nine,r=>fieldRoundTotals(r).strokes),average18Putts:average(puttRounds.filter(round=>fieldRoundHoleCount(round)===18),r=>fieldRoundTotals(r).putts),average9Putts:average(puttRounds.filter(round=>fieldRoundHoleCount(round)===9),r=>fieldRoundTotals(r).putts),fairwayAccuracy:fairwayOpportunities.length?Math.round(fairwayOpportunities.filter(hole=>hole.fairway==='hit').length/fairwayOpportunities.length*100):null,fairwayOpportunities:fairwayOpportunities.length,girRate:girOpportunities.length?Math.round(girOpportunities.filter(isGreenInRegulation).length/girOpportunities.length*100):null,girOpportunities:girOpportunities.length,trends};
}

export function roundScorecardFacts(round:FieldRound){
 const totals=fieldRoundTotals(round),count=fieldRoundHoleCount(round),holes=round.holes.slice(0,count),played=holes.filter(hole=>hole.strokes!==null),allPar=holes.every(hole=>hole.par!==null),allStrokes=holes.every(hole=>hole.strokes!==null),allPlayedPutts=played.length>0&&played.every(hole=>hole.putts!==null);
 return {count,totals,relativeToPar:allPar&&allStrokes?totals.relativeToPar:null,complete:complete(round),readyToComplete:!round.completedAt&&allStrokes,puttsTotal:allPlayedPutts?totals.putts:null,puttsRecordedHoles:played.filter(hole=>hole.putts!==null).length,puttsMissingHoles:played.filter(hole=>hole.putts===null).map(hole=>hole.number)};
}
