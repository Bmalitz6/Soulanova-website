import { golfMemberBetaEnabled } from '../internalTestFlightPolicy';
import { ownerFieldTestEnabled } from '../ownerFieldTest';
import { GolfbertCourseTees } from './GolfbertCourseTees';
import type {ResumeCourseSelection} from '../memberCourses/flow';
import type {ResumeScoreIdentity} from '../phoneRoundStorage';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import type {Club} from '../canonical/src/domain/types';
import type {GolfFixReader} from './useHoleGPS';
import React,{useCallback,useState} from 'react';
import {Modal,Pressable,SafeAreaView,Text,View} from 'react-native';
import {PhoneFieldScoring} from '../PhoneFieldScoring';
import {colors,minimumTouch,spacing,typography} from '../../design/tokens';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {CourseHoleList} from './CourseHoleList';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {FieldRound,LocalCourseCard} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {PhoneRoundIntentIdentity,WatchCourseMapContext} from '../watchRoundIntent';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
export function CourseExperience({watchDeliveryStatus,activeWatchRound,resumedSelection,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,course,map,onBack,loading=false,message='',layout=null,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,onWatchNextHoleRequest,onWatchNextHoleApplied,syncPhoneRound,startPhoneRound,initialPanel='list',initialHoleNumber=1,expectedScoreRoundId,geometryDiagnostic,geometryAttemptId}:{watchDeliveryStatus?:string;activeWatchRound?:PhoneRoundIntentIdentity|null;resumedSelection?:ResumeCourseSelection;resumeScoreIdentity?:ResumeScoreIdentity;resumeAttemptId?:string;resumeRecoveryRevision?:number;expectedScoreRoundId?:string;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onWatchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;initialPanel?:'list'|'hole';initialHoleNumber?:number;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview';hole?:number;selectedFromList?:boolean}>(()=>({key:course.key,scope:map,panel:initialPanel,hole:initialHoleNumber}));
 const [startRoundRequest,setStartRoundRequest]=useState(0);
 const selectedPanel=choice.key===course.key&&choice.scope===map?choice.panel:'list',panel=onWatchNextHoleRequest?'hole':selectedPanel,choose=(value:typeof panel,hole?:number,selectedFromList=false)=>setChoice({key:course.key,scope:map,panel:value,hole,selectedFromList});
 const [manualCourseKey,setManualCourseKey]=useState<string|null>(null);
 const [localCourseCard,setLocalCourseCard]=useState<LocalCourseCard>();
 const openManualScorecard=!loading&&targetMemberScope&&currentMember&&memberSessionCurrent
  ?()=>{setLocalCourseCard(undefined);setManualCourseKey(course.key);}:undefined;
 const sessionCurrent=useCallback(()=>!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,
  [targetMemberScope,currentMember,memberSessionCurrent]);
 const playLocal=(card:LocalCourseCard)=>{setLocalCourseCard(card);setManualCourseKey(course.key);};
 const alternateTees=(ownerFieldTestEnabled||golfMemberBetaEnabled)&&!loading&&!resumedSelection&&sessionCurrent()&&
  !map?.complete?.read()?.teeChoices.length
  ? <GolfbertCourseTees key={course.key} course={course} sessionCurrent={sessionCurrent} onPlay={playLocal}/> : undefined;
 const screen=panel==='list'?
  <CourseHoleList alternateTees={alternateTees} onPlayFallback={openManualScorecard?playLocal:undefined} memberId={targetMemberScope} onManualScoring={openManualScorecard} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} layout={layout} course={course} map={map} loading={loading} message={message} onBack={onBack} onOverview={()=>choose('overview')} onHole={n=>{if(map?.selectHole(n)||layout?.paths.has(n))choose('hole',n,true);}} onStartRound={()=>{if(map?.selectHole(1)){setStartRoundRequest(value=>value+1);choose('hole',1);}}}/>:
  <SatelliteCourseScreen watchDeliveryStatus={watchDeliveryStatus} onManualScoring={openManualScorecard} listSelectedWatchRound={choice.selectedFromList&&choice.scope===map&&choice.key===course.key?activeWatchRound:undefined} resumedSelection={resumedSelection} resumeScoreIdentity={resumeScoreIdentity} resumeAttemptId={resumeAttemptId} resumeRecoveryRevision={resumeRecoveryRevision} expectedScoreRoundId={expectedScoreRoundId} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} watchNextHoleRequest={onWatchNextHoleRequest} onWatchNextHoleApplied={(requestId,accepted)=>{if(accepted)choose('hole',onWatchNextHoleRequest?.nextHole);onWatchNextHoleApplied?.(requestId,accepted);}} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={layout} initialHoleNumber={choice.hole??1} key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} startRoundRequest={panel==='hole'?startRoundRequest:0} onStartRoundRequestHandled={()=>setStartRoundRequest(0)} onBack={()=>choose('list')} backLabel="All 18 Holes"/>;
 return <View style={{flex:1}}>{screen}{manualCourseKey===course.key&&targetMemberScope&&currentMember&&memberSessionCurrent&&currentMember()===targetMemberScope&&memberSessionCurrent()&&
  <Modal visible animationType="slide" onRequestClose={()=>setManualCourseKey(null)}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    <Pressable accessibilityRole="button" onPress={()=>setManualCourseKey(null)} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>Back to Course</Text>
    </Pressable>
    <PhoneFieldScoring manualOnly localCourseCard={localCourseCard} initialManualCourseName={course.name} readFix={targetReadFix} memberId={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={null} onExit={()=>setManualCourseKey(null)}/>
   </SafeAreaView>
  </Modal>}</View>;
}
