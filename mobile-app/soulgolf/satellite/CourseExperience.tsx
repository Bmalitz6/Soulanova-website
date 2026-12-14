import type {MappedHoleScoreRequest} from './GolfbertMappedHoles';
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
import {CourseHoleList,type FavoriteAction} from './CourseHoleList';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {FieldRound,LocalCourseCard} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {PhoneRoundIntentIdentity,WatchCourseMapContext} from '../watchRoundIntent';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';
import {reviewedRoundAerial} from './reviewedRoundAerials';
import {golfbertPairSearch,golfbertPreviewCourse,pairMapForHole,readGolfbertPreviewHole,type PairMap} from './golfbertPreview';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
const emptySubscribe=()=>()=>{};
const emptySnapshot=()=>null;
export function CourseExperience({favoriteAction,watchDeliveryStatus,activeWatchRound,resumedSelection,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,course,map,onBack,loading=false,message='',layout=null,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,onWatchNextHoleRequest,onWatchNextHoleApplied,syncPhoneRound,startPhoneRound,initialPanel='list',initialHoleNumber=1,expectedScoreRoundId,geometryDiagnostic,geometryAttemptId}:{favoriteAction?:FavoriteAction;watchDeliveryStatus?:string;activeWatchRound?:PhoneRoundIntentIdentity|null;resumedSelection?:ResumeCourseSelection;resumeScoreIdentity?:ResumeScoreIdentity;resumeAttemptId?:string;resumeRecoveryRevision?:number;expectedScoreRoundId?:string;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onWatchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;initialPanel?:'list'|'hole';initialHoleNumber?:number;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview';hole?:number;selectedFromList?:boolean}>(()=>({key:course.key,scope:map,panel:initialPanel,hole:initialHoleNumber}));
 const [startRoundRequest,setStartRoundRequest]=useState(0);
 const selectedPanel=choice.key===course.key&&choice.scope===map?choice.panel:'list',panel=onWatchNextHoleRequest?'hole':selectedPanel,choose=(value:typeof panel,hole?:number,selectedFromList=false)=>setChoice({key:course.key,scope:map,panel:value,hole,selectedFromList});
 const [manualCourseKey,setManualCourseKey]=useState<string|null>(null);
 const [localCourseCard,setLocalCourseCard]=useState<LocalCourseCard>();
 const [requestedLocalHoleCount,setRequestedLocalHoleCount]=useState<9|18>();
 const [requestedLocalStartHole,setRequestedLocalStartHole]=useState<number>();
 const openManualScorecard=!loading&&targetMemberScope&&currentMember&&memberSessionCurrent
  ?(hole?:number)=>{
    setRequestedLocalHoleCount(hole&&hole>9?18:undefined);
    setRequestedLocalStartHole(hole);
    setLocalCourseCard(undefined);
    setManualCourseKey(course.key);
  }:undefined;
 const sessionCurrent=useCallback(()=>!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,
  [targetMemberScope,currentMember,memberSessionCurrent]);
 const courseView=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptySnapshot,emptySnapshot);
 const hasPrimaryTees=!!courseView?.teeChoices.length;
 const [teeSelection,setTeeSelection]=useState<{key:string;member:string|undefined;card:LocalCourseCard}>();
 const [fallbackSelection,setFallbackSelection]=useState<typeof teeSelection>();
 const [previewHole,setPreviewHole]=useState<{key:string;member?:string;number:number}>();
 const [pairMaps,setPairMaps]=useState<{key:string;member?:string;maps:readonly PairMap[]}>();
 const onPairMaps=useCallback((maps:readonly PairMap[])=>setPairMaps({key:course.key,member:targetMemberScope,maps}),[course.key,targetMemberScope]);
 const [aerialAttempt,setAerialAttempt]=useState(0);
 const [previewScoring,setPreviewScoring]=useState(false);
 const [mappedOptionsKey,setMappedOptionsKey]=useState<string|null>(null);
 const onMappedOptions=useCallback((available:boolean)=>setMappedOptionsKey(available?course.key:null),[course.key]);
 const selectTee=useCallback((card:LocalCourseCard)=>setTeeSelection({key:course.key,member:targetMemberScope,card}),[course.key,targetMemberScope]);
 const selectFallback=useCallback((card:LocalCourseCard)=>setFallbackSelection({key:course.key,member:targetMemberScope,card}),[course.key,targetMemberScope]);
 const activeSelection=teeSelection?.key===course.key&&teeSelection.member===targetMemberScope?teeSelection:fallbackSelection;
 const teeCard=activeSelection?.key===course.key&&activeSelection.member===targetMemberScope&&sessionCurrent()?activeSelection.card:undefined;
 const golfbertTee=teeCard&&golfbertPreviewCourse(teeCard.courseId)?teeCard:undefined;
 const pairedCourse=!!golfbertPairSearch(course.name);
 const activePairMaps=pairMaps?.key===course.key&&pairMaps.member===targetMemberScope ? pairMaps.maps : undefined;
 const pairedFallback=pairedCourse&&!golfbertTee&&teeCard?.holes.length===18&&!hasPrimaryTees;
 const previewRow=previewHole?.key===course.key&&previewHole.member===targetMemberScope
   ? teeCard?.holes.find(row=>row.number===previewHole.number) : undefined;
 const previewNine=previewRow&&pairedFallback ? pairMapForHole(activePairMaps??[],previewRow.number) : undefined;
 const imageryCourse=previewNine?'golfbert-preview-'+previewNine.id:golfbertTee?.courseId;
 const imageryLabel=previewNine?.label??golfbertTee?.courseName;
 const imageryHole=previewNine?.hole??previewRow?.number;
 const imageryTee=previewNine?undefined:golfbertTee?.teeName;
 const [aerial,setAerial]=useState<{selection:typeof previewHole;card:LocalCourseCard;attempt:number;data:Awaited<ReturnType<typeof readGolfbertPreviewHole>>|undefined}>();
 useEffect(()=>{
  if(!teeCard||!imageryCourse||!imageryLabel||imageryHole===undefined)return;
  const controller=new AbortController();
  void readGolfbertPreviewHole(imageryCourse,imageryHole,imageryTee,imageryLabel,controller.signal)
    .catch(()=>undefined)
    .then(data=>{
      if(!controller.signal.aborted&&sessionCurrent())setAerial({selection:previewHole,card:teeCard,attempt:aerialAttempt,data});
    });
  return()=>controller.abort();
 },[teeCard,previewHole,imageryCourse,imageryHole,imageryLabel,imageryTee,aerialAttempt,sessionCurrent]);
 const currentAerial=aerial?.selection===previewHole&&aerial?.card===teeCard&&aerial?.attempt===aerialAttempt?aerial:undefined;
 const openHole=(number:number)=>{
  const hasLayoutPath=layout?.paths.has(number);
  const hasScorecardHole=teeCard?.holes.some(row=>row.number===number);
  if(teeCard&&hasScorecardHole&&(golfbertTee||(!hasLayoutPath&&!hasPrimaryTees&&
    (reviewedRoundAerial(teeCard.courseId,number)||pairedFallback)))){
    setPreviewHole({key:course.key,member:targetMemberScope,number});
    return;
  }
  if(map?.selectHole(number)||hasLayoutPath||hasScorecardHole)choose('hole',number,true);
 };
 const playLocal=(card:LocalCourseCard,holeCount?:9|18,hole?:number)=>{setRequestedLocalStartHole(hole);setRequestedLocalHoleCount(holeCount??(card.holes.length===18?18:9));setLocalCourseCard(card);setManualCourseKey(course.key);};
 const localHoleLayout=layout?.directoryKey===course.key?layout:undefined;
 const renderMappedScoring=targetMemberScope&&currentMember&&memberSessionCurrent&&sessionCurrent()
  ? (request:MappedHoleScoreRequest,onExit:()=>void)=><PhoneFieldScoring manualOnly
    requestedLocalHoleCount={request.holeCount} requestedLocalStartHole={request.hole}
    localCourseCard={request.card} localHoleLayout={localHoleLayout} initialManualCourseName={request.courseName}
    readFix={targetReadFix} memberId={targetMemberScope} currentMember={currentMember}
    memberSessionCurrent={memberSessionCurrent} group={null} onExit={onExit}/>
  : undefined;
 const alternateTees=(ownerFieldTestEnabled||golfMemberBetaEnabled)&&!resumedSelection&&sessionCurrent()&&
  (pairedCourse||(!loading&&!hasPrimaryTees))&& (pairedCourse || !fallbackSelection || fallbackSelection.key!==course.key || fallbackSelection.member!==targetMemberScope)
  ? <GolfbertCourseTees key={course.key} course={course} renderScoring={renderMappedScoring} sessionCurrent={sessionCurrent} onSelect={selectTee} selected={golfbertTee} pairCard={pairedCourse&&!golfbertTee?teeCard:undefined} onMappedOptions={onMappedOptions} onPairMaps={pairedCourse?onPairMaps:undefined} autoSelect={!hasPrimaryTees}/> : undefined;
 const screen=panel==='list'?
  <CourseHoleList favoriteAction={favoriteAction} allowFallbackWhileLoading={pairedCourse} mappedOptionsAvailable={!!alternateTees&&mappedOptionsKey===course.key} onFallbackCard={selectFallback} localTee={teeCard} onStartLocal={teeCard?()=>playLocal(teeCard,teeCard.holes.length===18?18:9):undefined} alternateTees={alternateTees} onPlayFallback={openManualScorecard?playLocal:undefined} memberId={targetMemberScope} onManualScoring={openManualScorecard?()=>openManualScorecard():undefined} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} layout={layout} course={course} map={map} loading={loading} message={message} onBack={onBack} onOverview={()=>choose('overview')} onHole={openHole} onStartRound={()=>{if(map?.selectHole(1)){setStartRoundRequest(value=>value+1);choose('hole',1);}}}/>:
  <SatelliteCourseScreen localTee={golfbertTee?undefined:teeCard} watchDeliveryStatus={watchDeliveryStatus} onManualScoring={openManualScorecard&&(hole=>{
    if(teeCard)playLocal(teeCard,undefined,hole);else openManualScorecard(hole);
  })} listSelectedWatchRound={choice.selectedFromList&&choice.scope===map&&choice.key===course.key?activeWatchRound:undefined} resumedSelection={resumedSelection} resumeScoreIdentity={resumeScoreIdentity} resumeAttemptId={resumeAttemptId} resumeRecoveryRevision={resumeRecoveryRevision} expectedScoreRoundId={expectedScoreRoundId} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} watchNextHoleRequest={onWatchNextHoleRequest} onWatchNextHoleApplied={(requestId,accepted)=>{if(accepted)choose('hole',onWatchNextHoleRequest?.nextHole);onWatchNextHoleApplied?.(requestId,accepted);}} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={layout} initialHoleNumber={choice.hole??1} key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} startRoundRequest={panel==='hole'?startRoundRequest:0} onStartRoundRequestHandled={()=>setStartRoundRequest(0)} onBack={()=>choose('list')} backLabel={courseView?.holeNumbers.length===18?'All 18 Holes':'Back to Hole List'}/>;
 const backFromPreview=()=>{
  if(previewScoring)setPreviewScoring(false);
  else setPreviewHole(undefined);
 };
 return <View style={{flex:1}}>{screen}{teeCard&&previewRow&&
  <Modal visible animationType="slide" onRequestClose={backFromPreview}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    <Pressable accessibilityRole="button" onPress={backFromPreview} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>{previewScoring?'Back to hole map':'Back to Course'}</Text>
    </Pressable>
    {previewScoring&&renderMappedScoring ? renderMappedScoring({
      card:teeCard,courseName:teeCard.courseName,hole:previewRow.number,holeCount:teeCard.holes.length===18?18:9
    },backFromPreview) : <>
    {!golfbertTee&&!previewNine&&<Text style={{...typography.body,color:colors.ink,margin:spacing.md}}>
     Hole {previewRow.number} · {teeCard.teeName} · {previewRow.yards} yd · Par {previewRow.par}
    </Text>}
    {pairedFallback&&!previewNine&&!reviewedRoundAerial(teeCard.courseId,previewRow.number)&&
      <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted,marginHorizontal:spacing.md}}>
       {alternateTees&&activePairMaps===undefined?'Checking for hole imagery…':'Hole imagery is unavailable.'}
      </Text>}
    <ScorecardHoleAerial courseId={imageryCourse??teeCard.courseId} hole={imageryHole??previewRow.number}
     mapOnly={!!previewNine} scorecardCaption={previewNine?
       ['Round hole '+previewRow.number,teeCard.teeName,'Par '+previewRow.par,previewRow.yards+' yd',
         localHoleStrokeIndex(previewRow)?'Hcp '+localHoleStrokeIndex(previewRow):undefined].filter(Boolean).join(' · '):undefined} par={previewRow.par} yards={previewRow.yards} strokeIndex={localHoleStrokeIndex(previewRow)??map?.complete?.readHole?.(previewRow.number)?.allocation??layout?.facts?.get(previewRow.number)?.allocation}
     teeName={teeCard.teeName} courseName={imageryLabel??teeCard.courseName} fitAvailableHeight
     holeLayout={previewNine?undefined:localHoleLayout} readFix={targetReadFix}
     holeActions={[
      {label:'Previous hole',glyph:'‹',disabled:!teeCard.holes.some(row=>row.number===previewRow.number-1),onPress:()=>openHole(previewRow.number-1)},
      ...(renderMappedScoring?[{label:'Score Hole '+previewRow.number,glyph:'Score',onPress:()=>setPreviewScoring(true)}]:[]),
      {label:'Next hole',glyph:'›',disabled:!teeCard.holes.some(row=>row.number===previewRow.number+1),onPress:()=>openHole(previewRow.number+1)},
     ]}
     paidPreview={currentAerial?{data:currentAerial.data}:undefined}
     onRetryImagery={()=>setAerialAttempt(value=>value+1)}/>
    </>}
   </SafeAreaView>
  </Modal>}{manualCourseKey===course.key&&targetMemberScope&&currentMember&&memberSessionCurrent&&currentMember()===targetMemberScope&&memberSessionCurrent()&&
  <Modal visible animationType="slide" onRequestClose={()=>setManualCourseKey(null)}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    <Pressable accessibilityRole="button" onPress={()=>setManualCourseKey(null)} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>Back to Course</Text>
    </Pressable>
    <PhoneFieldScoring manualOnly requestedLocalHoleCount={requestedLocalHoleCount} requestedLocalStartHole={requestedLocalStartHole} localCourseCard={localCourseCard} localHoleLayout={localHoleLayout} initialManualCourseName={course.name} readFix={targetReadFix} memberId={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={null} onExit={()=>setManualCourseKey(null)}/>
   </SafeAreaView>
  </Modal>}</View>;
}
