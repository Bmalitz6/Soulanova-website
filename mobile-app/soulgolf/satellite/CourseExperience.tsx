import type {Club} from '../canonical/src/domain/types';
import type {GolfFixReader} from './useHoleGPS';
import React,{useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {CourseHoleList} from './CourseHoleList';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {FieldRound} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {WatchCourseMapContext} from '../watchRoundIntent';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
export function CourseExperience({course,map,onBack,loading=false,message='',layout=null,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,onWatchNextHoleRequest,onWatchNextHoleApplied,syncPhoneRound,startPhoneRound,initialPanel='list',initialHoleNumber=1}:{targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onWatchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;initialPanel?:'list'|'hole';initialHoleNumber?:number;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview';hole?:number}>(()=>({key:course.key,scope:map,panel:initialPanel,hole:initialHoleNumber}));
 const [startRoundRequest,setStartRoundRequest]=useState(0);
 const selectedPanel=choice.key===course.key&&choice.scope===map?choice.panel:'list',panel=onWatchNextHoleRequest?'hole':selectedPanel,choose=(value:typeof panel,hole?:number)=>setChoice({key:course.key,scope:map,panel:value,hole});
 if(panel==='list')return <CourseHoleList layout={layout} course={course} map={map} loading={loading} onBack={onBack} onOverview={()=>choose('overview')} onHole={n=>{if(map?.selectHole(n)||layout?.paths.has(n))choose('hole',n);}} onStartRound={()=>{if(map?.selectHole(1)){setStartRoundRequest(value=>value+1);choose('hole',1);}}}/>;
 return <SatelliteCourseScreen targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} watchNextHoleRequest={onWatchNextHoleRequest} onWatchNextHoleApplied={(requestId,accepted)=>{if(accepted)choose('hole',onWatchNextHoleRequest?.nextHole);onWatchNextHoleApplied?.(requestId,accepted);}} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={layout} initialHoleNumber={choice.hole??1} key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} startRoundRequest={panel==='hole'?startRoundRequest:0} onStartRoundRequestHandled={()=>setStartRoundRequest(0)} onBack={()=>choose('list')} backLabel="All 18 Holes"/>;
}
