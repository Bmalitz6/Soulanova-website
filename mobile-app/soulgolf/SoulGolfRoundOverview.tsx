import React,{useEffect,useState} from 'react';
import {NativeModules,View} from 'react-native';
import {Card,Title,Note,Button} from './canonical/src/components/ui';
import type {PremiumRoundSummary} from './premiumRoundSummary';
import type {SyncedWatchScore} from './watchRoundEvents';
import type {DeliveredGroup} from './realCourseOutline';
import type {FieldRoundTeeOption} from './memberCourses/flow';
import {PhoneFieldScoring} from './PhoneFieldScoring';
import {fieldRoundHoleCount,fieldRoundTotals,type FieldRound} from './fieldRound';
import type {RoundSyncResult,CloudRoundHistory} from './roundSync';
import {readMemberPhoneRounds,phoneRoundPersistenceLabel,type PhoneFieldRoundStorage} from './phoneRoundStorage';
const phoneRoundsStorage=NativeModules.SoulWalkWatchConnectivityModule as PhoneFieldRoundStorage|undefined;
export function SoulGolfRoundOverview({statistics=false,activeRound,watchScores=[],holePars={},onResume,memberId,currentMember,memberSessionCurrent,group,readCachedTeeOptions,syncRound,startRound,loadRoundHistory,onRoundIdentity,watchDeliveryStatus}:{statistics?:boolean;activeRound:PremiumRoundSummary|null;watchScores?:readonly SyncedWatchScore[];holePars?:Readonly<Record<number,number>>;onResume:()=>void;memberId?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;group?:DeliveredGroup|null;readCachedTeeOptions?:()=>FieldRoundTeeOption[];syncRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;startRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;loadRoundHistory?:()=>Promise<{ok:true;value:CloudRoundHistory}|{ok:false;reason:RoundSyncResult['reason']}>;onRoundIdentity?:(value:{memberId:string;roundId:string;publicId:string;courseId:string|number;teeId:string|number;courseName:string;hole:number;par:number|null;serverReady?:boolean}|null)=>void;watchDeliveryStatus?:string}){
 const[phoneScoring,setPhoneScoring]=useState(false),[localRounds,setLocalRounds]=useState<{memberId:string;rounds:FieldRound[]}|null>(null),[localRoundsStatus,setLocalRoundsStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
 useEffect(()=>{let live=true;if(!memberId||!currentMember||!memberSessionCurrent||currentMember()!==memberId||!memberSessionCurrent())return()=>{live=false;};void readMemberPhoneRounds(phoneRoundsStorage,{memberId,currentMember,sessionCurrent:memberSessionCurrent}).then(rounds=>{if(live&&currentMember()===memberId&&memberSessionCurrent()){setLocalRounds({memberId,rounds});setLocalRoundsStatus('ready');}}).catch(()=>{if(live){setLocalRounds({memberId,rounds:[]});setLocalRoundsStatus('unavailable');}});return()=>{live=false;};},[memberId,currentMember,memberSessionCurrent,phoneScoring]);
 if(phoneScoring&&memberId&&currentMember&&memberSessionCurrent)return <PhoneFieldScoring memberId={memberId} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={group??null} readCachedTeeOptions={readCachedTeeOptions} syncRound={syncRound} startRound={startRound} loadRoundHistory={loadRoundHistory} onRoundIdentity={onRoundIdentity} watchDeliveryStatus={watchDeliveryStatus} onExit={()=>setPhoneScoring(false)}/>;
 const localMemberRounds=localRounds?.memberId===memberId?(localRounds?.rounds??[]):[],localActive=[...localMemberRounds].filter(round=>!round.completedAt).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]??null,localMostRecent=localActive??localMemberRounds[0]??null,localTotals=localMostRecent?fieldRoundTotals(localMostRecent):null;
 const firstUnplayed=localActive?.holes.slice(0,fieldRoundHoleCount(localActive)).findIndex(hole=>hole.strokes===null)??-1,localHole=localActive?(firstUnplayed<0?fieldRoundHoleCount(localActive):firstUnplayed+1):localMostRecent?fieldRoundHoleCount(localMostRecent):1;
 const latest=new Map<number,SyncedWatchScore>();for(const event of watchScores){const prior=latest.get(event.hole);if(!prior||event.sequence>prior.sequence)latest.set(event.hole,event);}const scores=[...latest.values()].sort((a,b)=>a.hole-b.hole),strokes=scores.reduce((n,s)=>n+s.strokes,0),putts=scores.reduce((n,s)=>n+(s.putts??0),0),relative=scores.length&&scores.every(s=>Number.isInteger(holePars[s.hole]))?scores.reduce((n,s)=>n+s.strokes-holePars[s.hole],0):null;
 return <View style={{gap:12}}>
  <Title>{statistics?'Statistics':'Your Rounds'}</Title>
  {memberId&&currentMember&&memberSessionCurrent?<Button title="Start / Resume Phone Scorecard" onPress={()=>setPhoneScoring(true)}/>:null}
  <Card>
   {activeRound?<><Note>{activeRound.courseName} · Hole {activeRound.hole} · {activeRound.source}</Note><Button title="Resume Round" onPress={onResume}/></>:localMostRecent&&localTotals?<>
    <Note>{localMostRecent.courseName} · {localMostRecent.completedAt?'Complete':`In progress · Hole ${localHole}`}</Note>
    <Note>{phoneRoundPersistenceLabel(localMostRecent)} · {localTotals.strokes} strokes · {localTotals.putts} putts{localTotals.relativeToPar===null?'':` · ${localTotals.relativeToPar>0?'+':''}${localTotals.relativeToPar} to par`}</Note>
    <Button title={localMostRecent.completedAt?'View Phone Round History':'Resume Phone Scorecard'} onPress={()=>setPhoneScoring(true)}/>
   </>:!memberId||!currentMember||!memberSessionCurrent||currentMember()!==memberId||!memberSessionCurrent()?<Note>Verify the signed-in account to see its saved rounds.</Note>:localRounds?.memberId!==memberId||localRoundsStatus==='loading'?<Note>Loading saved rounds from this iPhone…</Note>:localRoundsStatus==='unavailable'?<Note>Saved rounds could not be verified on this iPhone. Open Phone Scorecard to retry.</Note>:<Note>No active round selected.</Note>}
   {scores.length?<><Note>Synced from Apple Watch · {scores.length} {scores.length===1?'hole':'holes'} · {strokes} strokes · {putts} putts{relative===null?'':` · ${relative>0?'+':''}${relative} to par`}</Note>{scores.map(score=><Note key={score.id}>Hole {String(score.hole).padStart(2,'0')} · {score.strokes} strokes · {score.putts??'—'} putts{score.teeClubId?` · Tee ${score.teeClubId}`:''}{score.puttFeet.length?` · Putt distances ${score.puttFeet.map(x=>`${Math.round(x)} ft`).join(', ')}`:''}</Note>)}</>:<Note>No Watch scores are recorded for this active round yet.</Note>}
   <Note>Course facts and GPS remain separately verified.</Note>
  </Card>
 </View>;
}
