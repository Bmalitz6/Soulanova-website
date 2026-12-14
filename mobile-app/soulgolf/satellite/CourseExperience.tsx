import {localHoleStrokeIndex} from '../fieldRound';
import { golfMemberBetaEnabled } from '../internalTestFlightPolicy';
import { ownerFieldTestEnabled } from '../ownerFieldTest';
import { GolfbertCourseTees } from './GolfbertCourseTees';
import type {CourseMapSession,ResumeCourseSelection} from '../memberCourses/flow';
import type {ResumeScoreIdentity} from '../phoneRoundStorage';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import type {Club} from '../canonical/src/domain/types';
import type {GolfFixReader} from './useHoleGPS';
import React,{useCallback,useEffect,useState,useSyncExternalStore} from 'react';
import {Modal,Pressable,SafeAreaView,Text,View} from 'react-native';
import {PhoneFieldScoring} from '../PhoneFieldScoring';
import {colors,minimumTouch,spacing,typography} from '../../design/tokens';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {CourseHoleList} from './CourseHoleList';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {FieldRound,LocalCourseCard} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {PhoneRoundIntentIdentity,WatchCourseMapContext} from '../watchRoundIntent';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';
import {golfbertPairSearch,golfbertPreviewCourse,readGolfbertPreviewHole} from './golfbertPreview';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
const emptySubscribe=()=>()=>{};
const emptySnapshot=()=>null;
export function CourseExperience({watchDeliveryStatus,activeWatchRound,resumedSelection,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,course,map,onBack,loading=false,message='',layout=null,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,onWatchNextHoleRequest,onWatchNextHoleApplied,syncPhoneRound,startPhoneRound,initialPanel='list',initialHoleNumber=1,expectedScoreRoundId,geometryDiagnostic,geometryAttemptId}:{watchDeliveryStatus?:string;activeWatchRound?:PhoneRoundIntentIdentity|null;resumedSelection?:ResumeCourseSelection;resumeScoreIdentity?:ResumeScoreIdentity;resumeAttemptId?:string;resumeRecoveryRevision?:number;expectedScoreRoundId?:string;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onWatchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;initialPanel?:'list'|'hole';initialHoleNumber?:number;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview';hole?:number;selectedFromList?:boolean}>(()=>({key:course.key,scope:map,panel:initialPanel,hole:initialHoleNumber}));
 const [startRoundRequest,setStartRoundRequest]=useState(0);
 const selectedPanel=choice.key===course.key&&choice.scope===map?choice.panel:'list',panel=onWatchNextHoleRequest?'hole':selectedPanel,choose=(value:typeof panel,hole?:number,selectedFromList=false)=>setChoice({key:course.key,scope:map,panel:value,hole,selectedFromList});
 const [manualCourseKey,setManualCourseKey]=useState<string|null>(null);
 const [localCourseCard,setLocalCourseCard]=useState<LocalCourseCard>();
 const [requestedLocalHoleCount,setRequestedLocalHoleCount]=useState<9|18>();
 const openManualScorecard=!loading&&targetMemberScope&&currentMember&&memberSessionCurrent
  ?()=>{setRequestedLocalHoleCount(undefined);setLocalCourseCard(undefined);setManualCourseKey(course.key);}:undefined;
 const sessionCurrent=useCallback(()=>!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,
  [targetMemberScope,currentMember,memberSessionCurrent]);
 const courseView=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptySnapshot,emptySnapshot);
 const hasPrimaryTees=!!courseView?.teeChoices.length;
 const [teeSelection,setTeeSelection]=useState<{key:string;member:string|undefined;card:LocalCourseCard}>();
 const [fallbackSelection,setFallbackSelection]=useState<typeof teeSelection>();
 const [previewHole,setPreviewHole]=useState<number>();
 const [mappedOptionsKey,setMappedOptionsKey]=useState<string|null>(null);
 const onMappedOptions=useCallback((available:boolean)=>setMappedOptionsKey(available?course.key:null),[course.key]);
 const selectTee=useCallback((card:LocalCourseCard)=>setTeeSelection({key:course.key,member:targetMemberScope,card}),[course.key,targetMemberScope]);
 const selectFallback=useCallback((card:LocalCourseCard)=>setFallbackSelection({key:course.key,member:targetMemberScope,card}),[course.key,targetMemberScope]);
 const activeSelection=teeSelection?.key===course.key&&teeSelection.member===targetMemberScope?teeSelection:fallbackSelection;
 const teeCard=activeSelection?.key===course.key&&activeSelection.member===targetMemberScope&&sessionCurrent()?activeSelection.card:undefined;
 const golfbertTee=teeCard&&golfbertPreviewCourse(teeCard.courseId)?teeCard:undefined;
 const previewRow=teeCard?.holes.find(row=>row.number===previewHole);
 const [aerial,setAerial]=useState<{card:LocalCourseCard;hole:number;data:Awaited<ReturnType<typeof readGolfbertPreviewHole>>}>();
 useEffect(()=>{
  if(!teeCard||!previewRow||!golfbertPreviewCourse(teeCard.courseId))return;
  const controller=new AbortController();
  void readGolfbertPreviewHole(teeCard.courseId,previewRow.number,teeCard.teeName,teeCard.courseName,controller.signal)
    .then(data=>{if(!controller.signal.aborted&&sessionCurrent())setAerial({card:teeCard,hole:previewRow.number,data});})
    .catch(()=>{});
  return()=>controller.abort();
 },[teeCard,previewRow,sessionCurrent]);
 const playLocal=(card:LocalCourseCard,holeCount?:9|18)=>{setRequestedLocalHoleCount(holeCount);setLocalCourseCard(card);setManualCourseKey(course.key);};
 const pairedCourse=!!golfbertPairSearch(course.name);
 const alternateTees=(ownerFieldTestEnabled||golfMemberBetaEnabled)&&!resumedSelection&&sessionCurrent()&&
  (pairedCourse||(!loading&&!hasPrimaryTees))&& (pairedCourse || !fallbackSelection || fallbackSelection.key!==course.key || fallbackSelection.member!==targetMemberScope)
  ? <GolfbertCourseTees key={course.key} course={course} sessionCurrent={sessionCurrent} onSelect={selectTee} selected={golfbertTee} pairCard={pairedCourse&&!golfbertTee?teeCard:undefined} onMappedOptions={onMappedOptions} autoSelect={!hasPrimaryTees}/> : undefined;
 const screen=panel==='list'?
  <CourseHoleList allowFallbackWhileLoading={pairedCourse} mappedOptionsAvailable={!!alternateTees&&mappedOptionsKey===course.key} onFallbackCard={selectFallback} localTee={teeCard} onStartLocal={teeCard?()=>playLocal(teeCard,teeCard.holes.length===18?18:9):undefined} onStartFrontNine={teeCard?.holes.length===18?()=>playLocal(teeCard,9):undefined} alternateTees={alternateTees} onPlayFallback={openManualScorecard?playLocal:undefined} memberId={targetMemberScope} onManualScoring={openManualScorecard} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} layout={layout} course={course} map={map} loading={loading} message={message} onBack={onBack} onOverview={()=>choose('overview')} onHole={n=>{if(teeCard?.holes.some(row=>row.number===n)){setPreviewHole(n);return;}if(map?.selectHole(n)||layout?.paths.has(n))choose('hole',n,true);}} onStartRound={()=>{if(map?.selectHole(1)){setStartRoundRequest(value=>value+1);choose('hole',1);}}}/>:
  <SatelliteCourseScreen watchDeliveryStatus={watchDeliveryStatus} onManualScoring={openManualScorecard} listSelectedWatchRound={choice.selectedFromList&&choice.scope===map&&choice.key===course.key?activeWatchRound:undefined} resumedSelection={resumedSelection} resumeScoreIdentity={resumeScoreIdentity} resumeAttemptId={resumeAttemptId} resumeRecoveryRevision={resumeRecoveryRevision} expectedScoreRoundId={expectedScoreRoundId} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} watchNextHoleRequest={onWatchNextHoleRequest} onWatchNextHoleApplied={(requestId,accepted)=>{if(accepted)choose('hole',onWatchNextHoleRequest?.nextHole);onWatchNextHoleApplied?.(requestId,accepted);}} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={layout} initialHoleNumber={choice.hole??1} key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} startRoundRequest={panel==='hole'?startRoundRequest:0} onStartRoundRequestHandled={()=>setStartRoundRequest(0)} onBack={()=>choose('list')} backLabel="All 18 Holes"/>;
 return <View style={{flex:1}}>{screen}{teeCard&&previewRow&&
  <Modal visible animationType="slide" onRequestClose={()=>setPreviewHole(undefined)}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    <Pressable accessibilityRole="button" onPress={()=>setPreviewHole(undefined)} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>Back to Course</Text>
    </Pressable>
    {!golfbertTee&&<Text style={{...typography.body,color:colors.ink,margin:spacing.md}}>
     Hole {previewRow.number} · {teeCard.teeName} · {previewRow.yards} yd · Par {previewRow.par}
    </Text>}
    <ScorecardHoleAerial courseId={teeCard.courseId} hole={previewRow.number} par={previewRow.par} yards={previewRow.yards} strokeIndex={localHoleStrokeIndex(previewRow)??map?.complete?.readHole?.(previewRow.number)?.allocation??layout?.facts?.get(previewRow.number)?.allocation}
     teeName={teeCard.teeName} courseName={teeCard.courseName} fitAvailableHeight
     paidPreview={aerial?.card===teeCard&&aerial.hole===previewRow.number?{data:aerial.data}:undefined}/>
   </SafeAreaView>
  </Modal>}{manualCourseKey===course.key&&targetMemberScope&&currentMember&&memberSessionCurrent&&currentMember()===targetMemberScope&&memberSessionCurrent()&&
  <Modal visible animationType="slide" onRequestClose={()=>setManualCourseKey(null)}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    <Pressable accessibilityRole="button" onPress={()=>setManualCourseKey(null)} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>Back to Course</Text>
    </Pressable>
    <PhoneFieldScoring manualOnly requestedLocalHoleCount={requestedLocalHoleCount} localCourseCard={localCourseCard} initialManualCourseName={course.name} readFix={targetReadFix} memberId={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={null} onExit={()=>setManualCourseKey(null)}/>
   </SafeAreaView>
  </Modal>}</View>;
}
