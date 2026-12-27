import {createFlyoverVisits} from './holeFlyover';
import type {MappedHoleScoreRequest} from './GolfbertMappedHoles';
import type {MappedHolePreview} from './GolfbertHoleThumbnail';
import {localHoleStrokeIndex} from '../fieldRound';
import { golfMemberBetaEnabled, productionGolfEnabled } from '../internalTestFlightPolicy';
import { ownerFieldTestEnabled } from '../ownerFieldTest';
import { GolfbertCourseTees } from './GolfbertCourseTees';
import type {CourseMapSession,ResumeCourseSelection} from '../memberCourses/flow';
import type {ResumeScoreIdentity} from '../phoneRoundStorage';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import type {Club,Coordinate,Hole} from '../canonical/src/domain/types';
import type {GolfFixReader} from './useHoleGPS';
import React,{useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {Modal,Pressable,SafeAreaView,Text,View} from 'react-native';
import {PhoneFieldScoring} from '../PhoneFieldScoring';
import {quickRoundScoringEnabled} from '../QuickRoundScoring';
import {shotHistoryAvailable} from '../shotHistory';
import {colors,minimumTouch,spacing,typography} from '../../design/tokens';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {CourseHoleList,type FavoriteAction} from './CourseHoleList';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {ScorecardSelection} from './FallbackScorecard';
import type {FieldRound,LocalCourseCard} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {PhoneRoundIntentIdentity,WatchCourseMapContext} from '../watchRoundIntent';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';
import {reviewedRoundAerial} from './reviewedRoundAerials';
import {clubScorecardAttribution} from './reviewedClubScorecards';
import {findReviewedHoleThumbnails,type ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import {retryableGolfbertMapError,canFallbackToSingleGolfbertPreview,golfbertDirectoryMap,golfbertPairSearch,golfbertPreviewCourse,golfbertTeeLabel,pairMapForHole,readGolfbertHoleWithMapFallback,readGolfbertPreviewBatch,readGolfbertPreviewHole,type PairMap} from './golfbertPreview';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
import {resolveGolfbertCourseRoutes,type ScorecardRouteEvidence} from './golfbertCourseRoutes';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {openGolfAttribution} from '../canonical/src/data/openGolf';
import type {useNationalCoursePack} from './useNationalCoursePack';
import {isAustriaBetaCourse} from '../memberCourses/austriaBeta';
const emptySubscribe=()=>()=>{};
const emptySnapshot=()=>null;
type ThumbnailEntry={preview:MappedHolePreview;teeSpecific:boolean;receivedAt?:number};
const previewKey=(id:number,hole:number,tee?:string)=>tee?id+':'+hole+':'+tee:id+':'+hole;
export function CourseExperience({favoriteAction,watchDeliveryStatus,activeWatchRound,resumedSelection,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,course,map,onBack,loading=false,message='',layout:fallbackLayout=null,nationalCourse,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onScorecardLocation,onPhoneRoundSaved,onStartRoundWatchDelivery,onWatchNextHoleRequest,onWatchNextHoleApplied,syncPhoneRound,startPhoneRound,initialPanel='list',initialHoleNumber=1,expectedScoreRoundId,geometryDiagnostic,geometryAttemptId}:{favoriteAction?:FavoriteAction;watchDeliveryStatus?:string;activeWatchRound?:PhoneRoundIntentIdentity|null;resumedSelection?:ResumeCourseSelection;resumeScoreIdentity?:ResumeScoreIdentity;resumeAttemptId?:string;resumeRecoveryRevision?:number;expectedScoreRoundId?:string;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onScorecardLocation?:(location:Coordinate)=>void;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onWatchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;initialPanel?:'list'|'hole';initialHoleNumber?:number;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;nationalCourse?:ReturnType<typeof useNationalCoursePack>;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const flyoverVisits=useMemo(()=>createFlyoverVisits(),[]);
 const sessionCurrent=useCallback(()=>!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,
  [targetMemberScope,currentMember,memberSessionCurrent]);
 const national=nationalCourse??{pack:null,layout:null,pending:false,geometryFallback:undefined,geometryFallbackPending:false,golfCoreScorecard:null,golfCorePending:false,regionalScorecard:null,regionalPending:false};
 const nationalScorecard=national.regionalScorecard??national.pack?.scorecard??national.golfCoreScorecard;
 const nationalScorecardPending=national.regionalPending||national.pending||national.golfCorePending;
 const layout=national.layout??fallbackLayout;
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview';hole?:number;selectedFromList?:boolean}>(()=>({key:course.key,scope:map,panel:initialPanel,hole:initialHoleNumber}));
 const [startRoundRequest,setStartRoundRequest]=useState(0);
 const selectedPanel=choice.key===course.key&&choice.scope===map?choice.panel:'list',panel=onWatchNextHoleRequest?'hole':selectedPanel,choose=(value:typeof panel,hole?:number,selectedFromList=false)=>setChoice({key:course.key,scope:map,panel:value,hole,selectedFromList});
 const [manualCourseKey,setManualCourseKey]=useState<string|null>(null);
 const [localCourseCard,setLocalCourseCard]=useState<LocalCourseCard>();
 const [requestedLocalHoleCount,setRequestedLocalHoleCount]=useState<9|18>();
 const [requestedLocalStartHole,setRequestedLocalStartHole]=useState<number>();
 const mappedNine=layout?.directoryKey===course.key&&layout.holeNumbers.length===9&&
   layout.holeNumbers.every((number,index)=>number===index+1);
 const austriaBetaCourse=isAustriaBetaCourse(course);
 const courseHoles=austriaBetaCourse?course.course?.holeCount:undefined;
 const openManualScorecard=!loading&&targetMemberScope&&currentMember&&memberSessionCurrent
  ?(hole?:number,action:'score'|'shot'='score')=>{
    setRequestedLocalHoleCount(courseHoles===9||courseHoles===18?courseHoles:mappedNine?9:hole&&hole>9?18:undefined);
    setRequestedLocalStartHole(hole);
    setRequestedLocalAction(action);
    setRequestedLocalTeeConfirmed(false);
    setLocalCourseCard(undefined);
    setManualCourseKey(course.key);
  }:undefined;
 const courseView=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptySnapshot,emptySnapshot);
 const hasPrimaryTees=!!courseView?.teeChoices.length;
 const [confirmedSourceTee,setConfirmedSourceTee]=useState<{map:typeof map;key:string;member?:string;courseId:string|number;teeId:string|number}>();
 const sourceTeeConfirmed=!!confirmedSourceTee&&confirmedSourceTee.map===map&&confirmedSourceTee.key===course.key&&
  confirmedSourceTee.member===targetMemberScope&&confirmedSourceTee.courseId===courseView?.courseId&&confirmedSourceTee.teeId===courseView?.teeId;
 const confirmSourceTee=(courseId:string|number,teeId:string|number)=>{
  setConfirmedSourceTee({map,key:course.key,member:targetMemberScope,courseId,teeId});
 };
 const [teeSelection,setTeeSelection]=useState<{key:string;member:string|undefined;card:LocalCourseCard;confirmed?:boolean}>();
 const [fallbackSelection,setFallbackSelection]=useState<(NonNullable<typeof teeSelection>&{thumbnails?:ReviewedHoleThumbnails;scorecard?:ScorecardRouteEvidence;location?:Coordinate})>();
 const [previewHole,setPreviewHole]=useState<{
  key:string;member?:string;number:number;selection:NonNullable<typeof teeSelection>;
  thumbnails?:ReviewedHoleThumbnails;
 }>();
 const [pairMaps,setPairMaps]=useState<{key:string;member?:string;maps:readonly PairMap[]}>();
 const onPairMaps=useCallback((maps:readonly PairMap[])=>setPairMaps({key:course.key,member:targetMemberScope,maps}),[course.key,targetMemberScope,setPairMaps]);
 const [directMap,setDirectMap]=useState<{key:string;member?:string;map?:{id:number;label:string};retryable?:boolean}>();
 const onDirectMap=useCallback((map:{id:number;label:string}|undefined,retryable?:boolean)=>
   setDirectMap({key:course.key,member:targetMemberScope,map,retryable}),[course.key,targetMemberScope,setDirectMap]);
 const directoryMap=useMemo(()=>productionGolfEnabled?golfbertDirectoryMap(course):undefined,[course]);
 const direct=sessionCurrent()?(directoryMap??(directMap?.key===course.key&&directMap.member===targetMemberScope?directMap.map:undefined)):undefined;
 const [visibleHoles,setVisibleHoles]=useState<number[]>([]);
 const onVisibleHoles=useCallback((numbers:number[])=>setVisibleHoles(current=>
   current.join(',')===numbers.join(',')?current:numbers),[]);
 const [thumbnailResult,setThumbnailResult]=useState<{key:string;member?:string;data:Record<string,ThumbnailEntry|null>}>();
 const thumbnailCache=thumbnailResult?.key===course.key&&thumbnailResult.member===targetMemberScope
   ?thumbnailResult.data:undefined;
 const storeThumbnails=useCallback((id:number,previews:Record<number,MappedHolePreview|null>,teeSpecific=false)=>{
   if(!sessionCurrent())return;
   setThumbnailResult(current=>{
     const data={...(current?.key===course.key&&current.member===targetMemberScope?current.data:{})};
     for(const [hole,preview] of Object.entries(previews)){
       const key=previewKey(id,Number(hole));
       if(preview){
         const entry={preview,teeSpecific,receivedAt:Date.now()};
         if(teeSpecific&&preview.teeName)data[previewKey(id,Number(hole),preview.teeName)]=entry;
         if(!teeSpecific||!data[key])data[key]=entry;
       }
       else if(!data[key])data[key]=null;
     }
     return {key:course.key,member:targetMemberScope,data};
   });
 },[course.key,targetMemberScope,sessionCurrent]);
 const thumbnailRequest=useRef<AbortController|null>(null);
 const singlePreviewOnly=useRef(new Set<number>());
 const [aerialAttempt,setAerialAttempt]=useState(0);
 const [previewAction,setPreviewAction]=useState<'score'|'shot'|null>(null);
 const [mappedOptionsKey,setMappedOptionsKey]=useState<string|null>(null);
 const onMappedOptions=useCallback((available:boolean)=>setMappedOptionsKey(available?course.key:null),[course.key]);
 const selectTee=useCallback((card:LocalCourseCard,confirmed=false)=>setTeeSelection({key:course.key,member:targetMemberScope,card,confirmed}),[course.key,targetMemberScope]);
 const selectFallback=useCallback<ScorecardSelection>((card,location,confirmed,identity)=>{
  if(!sessionCurrent())return;
  setFallbackSelection({key:course.key,member:targetMemberScope,card,confirmed,scorecard:identity,location,thumbnails:findReviewedHoleThumbnails(identity)});
  if(confirmed)setTeeSelection(undefined);
  if(location)onScorecardLocation?.(location);
 },[course.key,targetMemberScope,sessionCurrent,onScorecardLocation]);
 const activeSelection=teeSelection?.key===course.key&&teeSelection.member===targetMemberScope?teeSelection:fallbackSelection;
 const teeCard=activeSelection?.key===course.key&&activeSelection.member===targetMemberScope&&sessionCurrent()?activeSelection.card:undefined;
 const nationalMapsComplete=!!national.layout&&(teeCard?.holes.map(hole=>hole.number)??national.layout.holeNumbers)
   .every(hole=>national.layout!.paths.has(hole));
 const reviewedThumbnails=teeCard&&activeSelection===fallbackSelection?fallbackSelection?.thumbnails:undefined;
 const golfbertTee=teeCard&&golfbertPreviewCourse(teeCard.courseId)?teeCard:undefined;
 const pairedCourse=!!golfbertPairSearch(course.name);
 const activePairMaps=pairMaps?.key===course.key&&pairMaps.member===targetMemberScope ? pairMaps.maps : undefined;
 const routeEvidence=activeSelection===fallbackSelection?fallbackSelection?.scorecard:undefined;
 const [verifiedRoutes,setVerifiedRoutes]=useState<{key:string;member?:string;maps:readonly PairMap[];retryable?:boolean}>();
 const routeResult=verifiedRoutes?.key===course.key&&verifiedRoutes.member===targetMemberScope?verifiedRoutes:undefined;
 const fallbackRoutes=routeResult?.maps;
 const routeTees=routeEvidence?.mapTees??routeEvidence?.tees??[];
 const hasRouteYardages=[0,9].some(offset=>new Set(routeTees.filter(tee=>tee.holes.slice(offset,offset+9).length===9&&
   tee.holes.slice(offset,offset+9).every(hole=>hole.yards!==undefined))
   .map(tee=>tee.holes.slice(offset,offset+9).map(hole=>hole.yards).join(','))).size>=2);
 const canVerifyRoutes=!nationalMapsComplete&&!national.pending&&productionGolfEnabled&&!!routeEvidence&&hasRouteYardages&&
   directMap?.key===course.key&&directMap.member===targetMemberScope&&
   !direct&&!directMap.retryable&&(activePairMaps?.length??0)<Math.ceil((teeCard?.holes.length??18)/9)&&!hasPrimaryTees&&sessionCurrent();
 useEffect(()=>{
  if(!canVerifyRoutes||!routeEvidence)return;
  const controller=new AbortController();
  void resolveGolfbertCourseRoutes(course,routeEvidence,controller.signal).then(maps=>{
   if(!controller.signal.aborted&&sessionCurrent()){
    for(const route of maps)if(route.previews)storeThumbnails(route.id,route.previews);
    setVerifiedRoutes({key:course.key,member:targetMemberScope,maps});
   }
  },error=>{
   if(!controller.signal.aborted&&sessionCurrent())setVerifiedRoutes({key:course.key,member:targetMemberScope,maps:[],retryable:retryableGolfbertMapError(error)});
  });
  return()=>controller.abort();
 },[canVerifyRoutes,course,routeEvidence,sessionCurrent,storeThumbnails,targetMemberScope]);
 const scorecardRoutes=useMemo(()=>activePairMaps?.length?[...activePairMaps,...(fallbackRoutes??[]).filter(route=>
   !activePairMaps.some(active=>active.teeOffset===route.teeOffset))]:fallbackRoutes,[activePairMaps,fallbackRoutes]);
 const pairedFallback=!!(pairedCourse||fallbackRoutes?.length)&&!golfbertTee&&!hasPrimaryTees;
 const selectedGolfbertId=golfbertTee&&golfbertPreviewCourse(golfbertTee.courseId)?.id;
 const sourceForHole=useCallback((number:number)=>{
   if(national.layout?.paths.has(number))return undefined;
   if(selectedGolfbertId)return {id:selectedGolfbertId,label:golfbertTee?.courseName??course.name,hole:number};
   const paired=pairedFallback?pairMapForHole(scorecardRoutes??[],number):undefined;
   if(paired)return paired;
   return direct?{...direct,hole:number}:undefined;
 },[national.layout,selectedGolfbertId,golfbertTee?.courseName,course.name,pairedFallback,scorecardRoutes,direct]);
 const thumbnails=useMemo(()=>Object.fromEntries((teeCard?.holes??[]).map(({number})=>{
   const source=sourceForHole(number);
   return [number,source?thumbnailCache?.[source.id+':'+source.hole]?.preview:undefined];
 })),[teeCard,sourceForHole,thumbnailCache]);
 const thumbnailActive=panel==='list'&&previewHole?.key!==course.key&&manualCourseKey!==course.key;
 useEffect(()=>()=>{thumbnailRequest.current?.abort();thumbnailRequest.current=null;},
   [course.key,targetMemberScope,thumbnailActive,sourceForHole]);
 useEffect(()=>{
   if(!thumbnailActive||hasPrimaryTees||thumbnailRequest.current||!sessionCurrent())return;
   const candidates=visibleHoles.length?visibleHoles:teeCard?.holes.slice(0,2).map(row=>row.number)??[];
   const missing=candidates.flatMap(number=>{
     if(!teeCard?.holes.some(hole=>hole.number===number))return [];
     if(reviewedThumbnails?.images[number]||layout?.directoryKey===course.key&&layout.paths.has(number))return [];
     const source=sourceForHole(number);
     return source&&thumbnailCache?.[source.id+':'+source.hole]===undefined?[source]:[];
   });
   const first=missing[0];
   if(!first)return;
   const holes=missing.filter(source=>source.id===first.id).slice(0,3).map(source=>source.hole);
   const controller=new AbortController();
   thumbnailRequest.current=controller;
   const readSingle=()=>readGolfbertPreviewHole('golfbert-preview-'+first.id,first.hole,undefined,first.label,controller.signal)
     .then(preview=>({[first.hole]:preview}));
   const request=singlePreviewOnly.current.has(first.id) ? readSingle()
     : readGolfbertPreviewBatch(first.id,holes,first.label,controller.signal).catch(error=>{
       if(controller.signal.aborted||!sessionCurrent()||!canFallbackToSingleGolfbertPreview(error))throw error;
       singlePreviewOnly.current.add(first.id);
       return readSingle();
     });
   void request.then(data=>{
     if(thumbnailRequest.current!==controller)return;
     thumbnailRequest.current=null;
     if(!controller.signal.aborted)storeThumbnails(first.id,data);
   },()=>{
     // Leave transient failures eligible on the next list visit or viewability change.
     if(thumbnailRequest.current===controller)thumbnailRequest.current=null;
   });
 },[course.key,hasPrimaryTees,layout,reviewedThumbnails,sessionCurrent,sourceForHole,storeThumbnails,teeCard,thumbnailActive,thumbnailCache,visibleHoles]);
 const previewSelection=previewHole?.key===course.key&&previewHole.member===targetMemberScope&&sessionCurrent()
   ?previewHole:undefined;
 const previewCard=previewSelection?.selection.card;
 const previewRow=previewCard?.holes.find(row=>row.number===previewSelection?.number);
 const previewGolfbertTee=previewCard&&golfbertPreviewCourse(previewCard.courseId)?previewCard:undefined;
 const previewNine=previewRow&&!previewGolfbertTee&&pairedFallback
   ?pairMapForHole(scorecardRoutes??[],previewRow.number):undefined;
 const alternateMap=previewNine??direct;
 const imageryCourse=national.layout?.paths.has(previewRow?.number??0)?undefined:previewGolfbertTee?.courseId??(alternateMap?'golfbert-preview-'+alternateMap.id:undefined);
 const imageryLabel=previewGolfbertTee?.courseName??alternateMap?.label;
 const imageryHole=previewNine?.hole??previewRow?.number;
 const imageryTee=previewGolfbertTee?.teeName??(!previewNine?.holeOrder&&alternateMap&&previewSelection?.selection.confirmed&&previewCard
   ?golfbertTeeLabel(previewCard.teeName):undefined);
 const verifyAlternateTee=!!alternateMap&&!previewGolfbertTee;
 const cachedEntry=alternateMap&&imageryHole!==undefined?thumbnailCache?.[alternateMap.id+':'+imageryHole]:undefined;
 const cachedPreview=!previewGolfbertTee&&!cachedEntry?.teeSpecific?cachedEntry?.preview:undefined;
 const loadPreviewFromProvider=!cachedPreview||!!imageryTee;
 const rememberHolePreview=useCallback((courseId:string|number,hole:number,data:MappedHolePreview,teeSpecific:boolean)=>{
   const provider=golfbertPreviewCourse(courseId);
   if(provider)storeThumbnails(provider.id,{[hole]:data},teeSpecific);
 },[storeThumbnails]);
 const currentThumbnails=useRef(thumbnailResult);
 useEffect(()=>{currentThumbnails.current=thumbnailResult;},[thumbnailResult]);
 const readRecentHolePreview=useCallback((courseId:string|number,hole:number,tee?:string)=>{
   const provider=golfbertPreviewCourse(courseId);
   if(!provider||!sessionCurrent())return undefined;
   const snapshot=currentThumbnails.current;
   if(!snapshot||snapshot.key!==course.key||snapshot.member!==targetMemberScope)return undefined;
   const entry=snapshot.data[previewKey(provider.id,hole,tee)];
   return entry?.receivedAt&&Date.now()-entry.receivedAt<60_000&&entry.preview.teeName===tee
     ?entry.preview:undefined;
 },[course.key,targetMemberScope,sessionCurrent]);
 const [aerial,setAerial]=useState<{selection:typeof previewHole;courseId:string|number;card:LocalCourseCard;attempt:number;data?:Awaited<ReturnType<typeof readGolfbertPreviewHole>>;retryable?:boolean}>();
 useEffect(()=>{
  if(!loadPreviewFromProvider||!previewCard||!imageryCourse||!imageryLabel||imageryHole===undefined)return;
  const controller=new AbortController();
  const update=(data?:Awaited<ReturnType<typeof readGolfbertPreviewHole>>,retryable?:boolean)=>{
    if(!controller.signal.aborted&&sessionCurrent()){
      setAerial({selection:previewHole,courseId:imageryCourse,card:previewCard,attempt:aerialAttempt,data,retryable});
      if(data)rememberHolePreview(imageryCourse,imageryHole,data,data.teeName!==undefined);
    }
  };
  void readGolfbertHoleWithMapFallback(imageryCourse,imageryHole,imageryTee,imageryLabel,controller.signal,verifyAlternateTee?previewRow:undefined)
    .then(data=>update(data),error=>update(undefined,retryableGolfbertMapError(error)));
  return()=>controller.abort();
 },[previewCard,previewHole,previewRow,verifyAlternateTee,imageryCourse,imageryHole,imageryLabel,imageryTee,aerialAttempt,sessionCurrent,loadPreviewFromProvider,rememberHolePreview]);
 const [mapLookupRetry,setMapLookupRetry]=useState(0);
 const currentAerial=aerial?.selection===previewHole&&aerial?.courseId===imageryCourse&&aerial?.card===previewCard&&aerial?.attempt===aerialAttempt?aerial:undefined;
 const [publicFacts,setPublicFacts]=useState<{key:string;member?:string;holes:readonly Hole[]}>();
 const [requestedLocalAction,setRequestedLocalAction]=useState<'score'|'shot'>('score');
 const [requestedLocalTeeConfirmed,setRequestedLocalTeeConfirmed]=useState(true);
 const publicHoles=publicFacts?.key===course.key&&publicFacts.member===targetMemberScope?publicFacts.holes:undefined;
 const onPublicHoles=useCallback((holes:readonly Hole[])=>{
   if(sessionCurrent())setPublicFacts({key:course.key,member:targetMemberScope,holes});
 },[course.key,targetMemberScope,sessionCurrent]);
 const openHole=(number:number)=>{
  const hasLayoutPath=layout?.paths.has(number);
  const hasScorecardHole=teeCard?.holes.some(row=>row.number===number);
  if(teeCard&&activeSelection&&hasScorecardHole&&(national.layout?.paths.has(number)||golfbertTee||!hasPrimaryTees&&(sourceForHole(number)||!hasLayoutPath))){
    setPreviewHole({key:course.key,member:targetMemberScope,number,selection:activeSelection,thumbnails:reviewedThumbnails});
    return;
  }
  if(map?.selectHole(number)||hasLayoutPath||hasScorecardHole||publicHoles?.some(hole=>hole.number===number))choose('hole',number,true);
 };
 const playLocal=(card:LocalCourseCard,holeCount?:9|18,hole?:number,action:'score'|'shot'='score',teeConfirmed=true)=>{
  if(!sessionCurrent())return;
  setRequestedLocalStartHole(hole);setRequestedLocalHoleCount(holeCount??(card.holes.length===18?18:9));
  setRequestedLocalAction(action);setRequestedLocalTeeConfirmed(teeConfirmed);
  setLocalCourseCard(card);setManualCourseKey(course.key);
 };
 const localHoleLayout=layout?.directoryKey===course.key?layout:
  national.geometryFallback&&teeCard&&'course:'+teeCard.courseId===course.key&&
   teeCard.holes.length===national.geometryFallback.holeNumbers.length
   ?national.geometryFallback:undefined;
 const scorecardLocation=fallbackSelection?.key===course.key&&fallbackSelection.member===targetMemberScope&&sessionCurrent()
   ?fallbackSelection.location:undefined;
 const localReviewedImages=localCourseCard?.courseId===teeCard?.courseId&&localCourseCard?.teeName===teeCard?.teeName
   ?reviewedThumbnails:undefined;
 const renderMappedScoring=targetMemberScope&&currentMember&&memberSessionCurrent&&sessionCurrent()
  ? (request:MappedHoleScoreRequest,onExit:()=>void,onSavedHoleAdvance?:(hole:number)=>void)=><PhoneFieldScoring manualOnly
    inlineBackLabel={request.action==='score'&&quickRoundScoringEnabled()?'Back to hole map':undefined}
    onSavedHoleAdvance={onSavedHoleAdvance}
    requestedLocalHoleCount={request.holeCount} requestedLocalStartHole={request.hole} requestedLocalAction={request.action} requestedLocalTeeConfirmed={request.teeConfirmed} startOnMap={request.hole===undefined}
    localMapCourseId={request.mapCourseId??(request.card&&request.card.courseId===teeCard?.courseId&&direct?'golfbert-preview-'+direct.id:undefined)}
    localMapRoutes={request.card&&request.card.courseId===teeCard?.courseId?scorecardRoutes:undefined}
    localCourseCard={request.card} areaCourse={course} localHoleLayout={request.courseName===course.name||national.layout&&request.card===teeCard?localHoleLayout:undefined} initialManualCourseName={request.courseName}
    readFix={targetReadFix} trackingClubs={targetClubs} readRecentHolePreview={readRecentHolePreview} onHolePreview={rememberHolePreview} memberId={targetMemberScope} currentMember={currentMember}
    memberSessionCurrent={memberSessionCurrent} group={null} onExit={onExit}/>
  : undefined;
 const canLookUpAlternate=!austriaBetaCourse&&!nationalScorecardPending&&!nationalScorecard&&!resumedSelection&&sessionCurrent()&&
  (productionGolfEnabled ? !loading&&!hasPrimaryTees :
    (ownerFieldTestEnabled||golfMemberBetaEnabled)&&(pairedCourse||(!loading&&!hasPrimaryTees)));
 const renderAlternate=(imageryOnly:boolean,retryScorecard?:()=>void)=> <GolfbertCourseTees key={course.key+':'+targetMemberScope} flyoverVisits={flyoverVisits} routeLayout={localHoleLayout} routeCourseId={openGolfCourseId(course)} imageryOnly={imageryOnly} course={course} onRetry={retryScorecard} retryToken={mapLookupRetry} renderScoring={renderMappedScoring} sessionCurrent={sessionCurrent} onSelect={selectTee} onStart={renderMappedScoring&&golfbertTee&&activeSelection?.confirmed?()=>playLocal(golfbertTee):undefined} selected={activeSelection?.confirmed?golfbertTee:undefined} pairCard={pairedCourse&&!golfbertTee?teeCard:undefined} pairTeeConfirmed={!!activeSelection?.confirmed} onMappedOptions={onMappedOptions} onDirectMap={onDirectMap} onPairMaps={pairedCourse?onPairMaps:undefined} autoSelect={!hasPrimaryTees&&!teeCard} showControls={pairedCourse||!teeCard||!!golfbertTee}/>;
 // Keep the fallback map lookup mounted when the hole list is behind a preview or a round.
 const lookupFallbackMap=!austriaBetaCourse&&!nationalMapsComplete&&!national.pending&&productionGolfEnabled&&!directoryMap&&!resumedSelection&&!hasPrimaryTees&&
   !!teeCard&&activeSelection===fallbackSelection&&sessionCurrent();
 const screen=panel==='list'?
  <CourseHoleList nationalScorecard={nationalScorecard} nationalPending={nationalScorecardPending} publicHoles={publicHoles} onPublicHoles={onPublicHoles} reviewedThumbnails={reviewedThumbnails} golfbertThumbnails={thumbnails} onVisibleHoles={onVisibleHoles} favoriteAction={favoriteAction} allowFallbackWhileLoading={pairedCourse} mappedOptionsAvailable={canLookUpAlternate&&mappedOptionsKey===course.key} onFallbackCard={selectFallback} localTee={teeCard}
   confirmedFallbackTeeName={activeSelection===fallbackSelection&&activeSelection?.confirmed?teeCard?.teeName:undefined}
   confirmedSourceTee={sourceTeeConfirmed} onSourceTeeConfirmed={confirmSourceTee} alternateTees={!productionGolfEnabled&&canLookUpAlternate?renderAlternate(false):undefined}
   alternateScorecard={productionGolfEnabled&&canLookUpAlternate?(imageryOnly,retry)=>imageryOnly?null:renderAlternate(false,retry):undefined} onPlayFallback={openManualScorecard?playLocal:undefined} memberId={targetMemberScope} onManualScoring={openManualScorecard?()=>openManualScorecard():undefined} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} layout={layout} course={course} map={map} loading={loading} message={message} onBack={onBack} onOverview={()=>choose('overview')} onHole={openHole} onStartRound={()=>{if(sourceTeeConfirmed&&map?.selectHole(1)){setStartRoundRequest(value=>value+1);choose('hole',1);}}}/>:
  <SatelliteCourseScreen flyoverVisits={flyoverVisits} courseAreaLocation={scorecardLocation} publicHoles={publicHoles} requireTeeConfirmation={hasPrimaryTees&&!sourceTeeConfirmed&&!resumedSelection&&!activeWatchRound} sourceTeeConfirmed={sourceTeeConfirmed||!!resumedSelection} localTee={national.layout?teeCard:golfbertTee?undefined:teeCard} watchDeliveryStatus={watchDeliveryStatus} onManualScoring={openManualScorecard&&((hole,action)=>{
    if(teeCard)playLocal(teeCard,undefined,hole,action,activeSelection?.confirmed===true);else openManualScorecard(hole,action);
  })} listSelectedWatchRound={choice.selectedFromList&&choice.scope===map&&choice.key===course.key?activeWatchRound:undefined} resumedSelection={resumedSelection} resumeScoreIdentity={resumeScoreIdentity} resumeAttemptId={resumeAttemptId} resumeRecoveryRevision={resumeRecoveryRevision} expectedScoreRoundId={expectedScoreRoundId} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={geometryAttemptId} targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} watchNextHoleRequest={onWatchNextHoleRequest} onWatchNextHoleApplied={(requestId,accepted)=>{if(accepted)choose('hole',onWatchNextHoleRequest?.nextHole);onWatchNextHoleApplied?.(requestId,accepted);}} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={layout} initialHoleNumber={choice.hole??1} key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} startRoundRequest={panel==='hole'?startRoundRequest:0} onStartRoundRequestHandled={()=>setStartRoundRequest(0)} onBack={()=>choose('list')} backLabel={courseView?.holeNumbers.length===18?'All 18 Holes':'Back to Hole List'}/>;
 const backFromPreview=()=>{
  if(previewAction)setPreviewAction(null);
  else setPreviewHole(undefined);
 };
 const previewScoreOwnsHeader=previewAction==='score'&&!!renderMappedScoring&&quickRoundScoringEnabled();
 const manualScoreOwnsHeader=requestedLocalAction==='score'&&quickRoundScoringEnabled();
 return <View style={{flex:1}}>{screen}{lookupFallbackMap&&renderAlternate(true)}{previewSelection&&previewCard&&previewRow&&
  <Modal visible animationType="slide" onRequestClose={backFromPreview}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    {!previewScoreOwnsHeader&&<Pressable accessibilityRole="button" onPress={backFromPreview} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>{previewAction?'Back to hole map':'Back to Course'}</Text>
    </Pressable>}
    {previewAction&&renderMappedScoring ? renderMappedScoring({
      card:previewCard,courseName:previewCard.courseName,hole:previewRow.number,holeCount:previewCard.holes.length===18?18:9,
      action:previewAction,teeConfirmed:previewSelection.selection.confirmed===true
    },backFromPreview,nextHole=>{
      if(!sessionCurrent())return;
      setPreviewHole({...previewSelection,number:nextHole});
      setPreviewAction(null);
    }) : <>
    <ScorecardHoleAerial courseId={imageryCourse??previewCard.courseId} hole={imageryHole??previewRow.number}
     mapOnly={!!previewNine||!!direct&&!previewGolfbertTee} scorecardCaption={previewNine?
       ['Round hole '+previewRow.number,previewCard.teeName,'Par '+previewRow.par,previewRow.yards===undefined?undefined:previewRow.yards+' yd',
         localHoleStrokeIndex(previewRow)?'Hcp '+localHoleStrokeIndex(previewRow):undefined].filter(Boolean).join(' · '):undefined} par={previewRow.par} yards={previewRow.yards??0} strokeIndex={localHoleStrokeIndex(previewRow)??map?.complete?.readHole?.(previewRow.number)?.allocation??layout?.facts?.get(previewRow.number)?.allocation}
     teeName={previewCard.teeName}
     golfCoreSourceURL={previewCard.golfCoreSourceURL}
     scorecardAttribution={previewCard.provider==='OpenGolfAPI'?openGolfAttribution:previewCard.provider==='ClubScorecard'?clubScorecardAttribution:previewGolfbertTee?'Golfbert':undefined}
     courseName={previewNine&&!previewNine.holeOrder?imageryLabel??previewCard.courseName:previewCard.courseName}
     displayHole={previewNine&&!previewNine.holeOrder?undefined:previewRow.number} fitAvailableHeight
     holeLayout={previewNine?undefined:localHoleLayout} readFix={targetReadFix}
     flyoverVisits={flyoverVisits} flyoverKey={JSON.stringify([course.key,previewCard.courseId,previewRow.number])}
     publicDirectoryCourse={course}
     publicGeometryCourseId={national.layout||previewCard.provider==='ClubScorecard'?undefined:openGolfCourseId(course)} publicGeometryHole={previewRow.number}
     reviewedImage={previewSelection.thumbnails?.images[previewRow.number]} reviewedTrack={previewSelection.thumbnails?.tracks?.[previewRow.number]} reviewedAttribution={previewSelection.thumbnails?.attribution}
     holeActions={[
      {label:'Previous hole',glyph:'‹',disabled:!previewCard.holes.some(row=>row.number===previewRow.number-1),onPress:()=>setPreviewHole({...previewSelection,number:previewRow.number-1})},
      ...(renderMappedScoring?[{label:'Score Hole '+previewRow.number,glyph:'Score',onPress:()=>setPreviewAction('score')}]:[]),
      ...(renderMappedScoring&&shotHistoryAvailable?[{label:'Track shot',glyph:'Shot',onPress:()=>setPreviewAction('shot')}]:[]),
      {label:'Next hole',glyph:'›',disabled:!previewCard.holes.some(row=>row.number===previewRow.number+1),onPress:()=>setPreviewHole({...previewSelection,number:previewRow.number+1})},
     ]}
     paidPreview={national.layout?.paths.has(previewRow.number)?undefined:currentAerial?.data?currentAerial:cachedPreview?{data:cachedPreview}:currentAerial}
     imageryRetryable={!imageryCourse&&(routeResult?.retryable||directMap?.key===course.key&&directMap.member===targetMemberScope&&directMap.retryable)}
     lookingUpImagery={national.geometryFallbackPending||!imageryCourse&&!reviewedRoundAerial(previewCard.courseId,previewRow.number)&&lookupFallbackMap&&
       (canVerifyRoutes&&fallbackRoutes===undefined|| (pairedFallback?scorecardRoutes===undefined:
        (directMap?.key!==course.key||directMap.member!==targetMemberScope)))}
     onRetryImagery={()=>{
       if(imageryCourse)setAerialAttempt(value=>value+1);
       else{
         setDirectMap(undefined);
         setPairMaps(undefined);
         setVerifiedRoutes(undefined);
         setMapLookupRetry(value=>value+1);
       }
     }}/>
    </>}
   </SafeAreaView>
  </Modal>}{manualCourseKey===course.key&&targetMemberScope&&currentMember&&memberSessionCurrent&&currentMember()===targetMemberScope&&memberSessionCurrent()&&
  <Modal visible animationType="slide" onRequestClose={()=>setManualCourseKey(null)}>
   <SafeAreaView style={{flex:1,backgroundColor:colors.surface}}>
    {!manualScoreOwnsHeader&&<Pressable accessibilityRole="button" onPress={()=>setManualCourseKey(null)} style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
     <Text style={{...typography.action,color:colors.forest}}>Back to Course</Text>
    </Pressable>}
    <PhoneFieldScoring manualOnly inlineBackLabel={manualScoreOwnsHeader?'Back to Course':undefined} requestedLocalHoleCount={requestedLocalHoleCount} requestedLocalStartHole={requestedLocalStartHole} requestedLocalAction={requestedLocalAction} requestedLocalTeeConfirmed={requestedLocalTeeConfirmed} startOnMap={mappedNine&&!localCourseCard&&requestedLocalStartHole===undefined} localCourseCard={localCourseCard} areaCourse={course} reviewedHoleImages={localReviewedImages} localMapCourseId={direct?'golfbert-preview-'+direct.id:undefined} localHoleLayout={localHoleLayout} localMapRoutes={scorecardRoutes} initialManualCourseName={course.name} readFix={targetReadFix} trackingClubs={targetClubs} readRecentHolePreview={readRecentHolePreview} onHolePreview={rememberHolePreview} memberId={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={null} onExit={()=>setManualCourseKey(null)}/>
   </SafeAreaView>
  </Modal>}</View>;
}
