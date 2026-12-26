import {openGolfCourseId,useOpenGolfHoleDiagrams} from './openGolfHoleDiagrams';
import {HoleMapNotice} from './HoleMapNotice';
import {useCourseAreaCamera} from './useCourseAreaCamera';
import {PremiumCourseThumbnail} from './PremiumCourseThumbnail';
import {PublicHoleSatellite} from './PublicHoleSatellite';
import {GarminHoleControls} from './GarminHoleControls';
import {readNines} from '../courseCache/nines';
import type {ResumeScoreIdentity} from '../phoneRoundStorage';
import {newCourseRequestId} from '../completeCourse/memberCourseDiscovery';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import React,{useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {Alert,AppState,KeyboardAvoidingView,Linking,Modal,NativeEventEmitter,NativeModules,Platform,Pressable,ScrollView,Switch,Text,TextInput,UIManager,View,useWindowDimensions} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {distanceMeters} from '../canonical/src/domain/golf';
import {fieldRoundOptionForHole,verifiedResumeScoreTee,type ResumeCourseSelection,type CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {fitSatelliteCamera,satelliteHole,type MapPoint} from './model';
import {touchMeasurements} from '../touchTarget/model';
import {useTouchTarget} from '../touchTarget/useTouchTarget';
import {greenDistanceRows,calculatedGreen} from './greenDistances';
import {defaultShotTarget} from '../touchTarget/defaultTarget';
import {playingOrigin} from './playingOrigin';
import {HoleDistancePanel,holeDistancePanelWidth,holeDistanceRows} from './HoleDistancePanel';
import {mapEstimateYards,mapReferenceDistanceRows,nationalGreenDistanceRows,nearbyMappedHazards} from './mapReferenceDistances';
import {nationalGreenPoints} from './nationalCoursePack';
import {HoleMapActions,withHoleFlyover,type HoleMapAction} from './HoleMapActions';
import {useHoleFlyoverBinding} from './useHoleFlyoverBinding';
import type {FlyoverControls,FlyoverVisits} from './holeFlyover';
import {RoundStartButton,TeeBoxInstruction} from './TeeRoundControls';
import type {Club,Hole} from '../canonical/src/domain/types';
import type {GolfFixReader} from './useHoleGPS';
import {mappedHighlightSet,mappedHoleFocusRings} from './mappedHighlights';
import {ownerLayoutCamera,preserveVerifiedCourseGeometry,type OwnerExportLayout} from './ownerExportLayout';
import {holeCamera,holeDistances,holePointDistances,targetLabel,verifiedCourseOverviewCamera} from './holePresentation';
import {holeImageHeight} from './holeViewport';
import {hazardMapLabels} from './hazardDistances';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import {PremiumGeographicHole} from '../geographicHole/PremiumGeographicHole';
import {geographicHoleModel} from '../geographicHole/model';
import {useHoleGPS} from './useHoleGPS';
import {golfPremium} from './premiumTheme';
import {editorialFont} from '../canonical/src/components/ui';
import {hasSatelliteMapView,satelliteAvailability,type SatelliteAvailability} from './availability';
import {devicePhoneRoundStorage as phoneRoundsStorage} from '../phoneRoundNativeStorage';
import {completePhoneCourseRound,readActivePhoneCourseRound,readIndividualHoleScore,registerPhoneCourseRoundForWatch,saveIndividualHoleScore,startOrResumePhoneCourseRound,persistCurrentMemberPhoneRoundPosition} from '../phoneRoundStorage';
import {GolfCoreSourceLink} from '../GolfCoreSourceLink';
import {localHoleStrokeIndex,type FieldRound,type LocalCourseCard} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import type {PhoneRoundIntentIdentity,WatchCourseMapContext} from '../watchRoundIntent';
import {parseScoreDraft,sanitizeScoreDraft} from '../scoreInput';
import {ShotTracker} from '../ShotTracker';
import {shotHistoryAvailable} from '../shotHistory';
const premium={...golfPremium,forest:'#123D32',ivory:'#F8F5ED',gold:'#C5A568',goldBorder:'#C5A56870'};
const emptyRead=()=>null,emptySubscribe=()=>()=>{};

export function SatelliteCourseScreen({requireTeeConfirmation=false,sourceTeeConfirmed=false,localTee,publicHoles,courseAreaLocation,watchDeliveryStatus,onManualScoring,listSelectedWatchRound,resumedSelection,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,expectedScoreRoundId,geometryDiagnostic,geometryAttemptId,course,map,onBack,loading=false,message='',backLabel='Back to Courses',initialMode='hole',initialHoleNumber=1,startRoundRequest=0,onStartRoundRequestHandled,onPhoneRoundSaved,onStartRoundWatchDelivery,watchNextHoleRequest,onWatchNextHoleApplied,layout=null,flyoverVisits,targetMemberScope,currentMember,targetReadFix,targetClubs=[],memberSessionCurrent,syncPhoneRound,startPhoneRound}:{requireTeeConfirmation?:boolean;sourceTeeConfirmed?:boolean;localTee?:LocalCourseCard;publicHoles?:readonly Hole[];courseAreaLocation?:MapPoint;watchDeliveryStatus?:string;onManualScoring?:(hole?:number,action?:'score'|'shot')=>void;listSelectedWatchRound?:PhoneRoundIntentIdentity|null;resumedSelection?:ResumeCourseSelection;resumeScoreIdentity?:ResumeScoreIdentity;resumeAttemptId?:string;resumeRecoveryRevision?:number;expectedScoreRoundId?:string;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;watchNextHoleRequest?:Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null;onWatchNextHoleApplied?:(requestId:string,accepted:boolean)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;startRoundRequest?:number;onStartRoundRequestHandled?:()=>void;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];layout?:OwnerExportLayout|null;flyoverVisits?:FlyoverVisits;initialHoleNumber?:number;backLabel?:string;initialMode?:'hole'|'overview';course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const {width,height}=useWindowDimensions();
 const selectedComplete=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptyRead,emptyRead);
 const selectedDto=useSyncExternalStore(map?.session.subscribe??emptySubscribe,map?.session.read??emptyRead,emptyRead);
 const [availability,setAvailability]=useState<SatelliteAvailability>({ready:false,reason:'Preparing satellite map…'}),[legal,setLegal]=useState(false);
 const [availabilityChecked,setAvailabilityChecked]=useState(false);
 useEffect(()=>{let active=true;
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,hasSatelliteMapView(Platform.OS,name=>UIManager.hasViewManagerConfig(name)),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(active){setAvailability(result);setAvailabilityChecked(true);}});return()=>{active=false;};
 },[]);
 const [modeState,setModeState]=useState<{scope:CourseMapSession|null;value:'hole'|'overview'}>(()=>({scope:map,value:initialMode}));
 const mode=modeState.scope===map?modeState.value:initialMode;
 const setMode=useCallback((value:'hole'|'overview')=>setModeState({scope:map,value}),[map]);
 const [requestedHole,setRequestedHole]=useState(initialHoleNumber);
 const number=localTee?requestedHole:selectedComplete?.holeNumber??selectedDto?.selection.holeNumber??requestedHole;
 const complete=selectedComplete?.holeNumber===number?selectedComplete:null;
 const dto=selectedDto?.selection.holeNumber===number?selectedDto:null;
 const [viewportHeight,setViewportHeight]=useState(0);
 const [mapTop,setMapTop]=useState<number|null>(null);
 const overviewCanvasHeight=Math.max(250,Math.min(400,Math.round(height*.39)));
 const availableHoleHeight=viewportHeight&&mapTop!==null?viewportHeight-mapTop-16:height*.61;
 const holeCanvasHeight=mode==='hole'
  ?Math.max(overviewCanvasHeight,holeImageHeight(availableHoleHeight))
  :overviewCanvasHeight;
 const [size,setSize]=useState(()=>({width:Math.max(160,width-32),height:holeCanvasHeight}));
 const mapWidth=size.width,mapHeight=size.height;
 const [clock,setClock]=useState(Date.now);
 const [scoreDraft,setScoreDraft]=useState<{scope:string;strokes:string;putts:string;penalties:string;bunkerShots:string;fairway:'hit'|'left'|'right'|'na';teeClubId:string}>({scope:'',strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na',teeClubId:''}),[scoreBusy,setScoreBusy]=useState(false),[scoreRoundAvailable,setScoreRoundAvailable]=useState(false),[scoreRoundId,setScoreRoundId]=useState<string|null>(null),[scoreRoundCompletionReady,setScoreRoundCompletionReady]=useState(false),[scoreRoundCompletedSummary,setScoreRoundCompletedSummary]=useState(''),[scoreMessage,setScoreMessage]=useState(''),[keepScreenAwake,setKeepScreenAwake]=useState(false);
 const [shotTarget,setShotTarget]=useState<{round:FieldRound;hole:number;scope:string}|null>(null);
 const scoreDraftCache=useRef(new Map<string,{strokes:string;putts:string;penalties:string;bunkerShots:string;fairway:'hit'|'left'|'right'|'na';teeClubId:string}>());
 useEffect(()=>{if(!dto)return;const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,dto.source.displayUntil-Date.now()));return()=>clearTimeout(timer);},[dto]);
 useEffect(()=>{
  if(layout?.expiresAt===undefined)return;
  const timer=setTimeout(()=>setClock(Date.now()),Math.min(2_147_483_647,Math.max(0,layout.expiresAt-Date.now())));
  return()=>clearTimeout(timer);
 },[layout?.expiresAt]);
 const keepAwakeKey=targetMemberScope?`soulgolf.keep-screen-awake.v1.${targetMemberScope}`:'';
 useEffect(()=>{let live=true;if(!keepAwakeKey)return()=>{live=false;};void AsyncStorage.getItem(keepAwakeKey).then(value=>{if(live)setKeepScreenAwake(value==='true');}).catch(()=>{});return()=>{live=false;};},[keepAwakeKey]);
 useEffect(()=>{const bridge=NativeModules.SoulGolfTransientModule as {setKeepScreenAwake?:(config:{enabled:boolean})=>Promise<boolean>}|undefined,apply=()=>{void bridge?.setKeepScreenAwake?.({enabled:keepScreenAwake&&scoreRoundAvailable&&AppState.currentState==='active'}).catch(()=>{});};apply();const subscription=AppState.addEventListener('change',apply);return()=>{subscription.remove();void bridge?.setKeepScreenAwake?.({enabled:false}).catch(()=>{});};},[keepScreenAwake,scoreRoundAvailable]);
 const hole=useMemo(()=>satelliteHole(dto,clock,mapWidth,mapHeight),[dto,clock,mapWidth,mapHeight]);
 const completeCamera=useMemo(()=>holeCamera(complete,mapWidth,mapHeight),[complete,mapWidth,mapHeight]);
 const highlights=useMemo(()=>mappedHighlightSet(layout,number),[layout,number]);
 const focusRings=useMemo(()=>mappedHoleFocusRings(layout,number,highlights),[layout,number,highlights]);
 const individualCamera=(complete?completeCamera:hole.camera)??(layout?.kind==='opengolf-osm'?null:ownerLayoutCamera(layout,number,mapWidth,mapHeight,false,focusRings?.[0]));
 const verifiedOverview=useMemo(()=>{
  if(mode!=='overview')return {camera:null,source:'unavailable'};
  const cached=verifiedCourseOverviewCamera(complete,map?.complete?.readHole,mapWidth,mapHeight);
  if(cached)return {camera:cached,source:'verified_stracka_cache'};
  const mapped=layout?.directoryKey===course.key&&(!layout.expiresAt||layout.expiresAt>clock)
    ?fitSatelliteCamera([...layout.paths.values()].flat(),mapWidth,mapHeight):null;
  return {camera:mapped,source:mapped?'verified_course_geometry':'unavailable'};
 },[mode,complete,map,layout,course.key,mapWidth,mapHeight,clock]);
 const overviewCenter=useCourseAreaCamera({
  course,scorecardLocation:courseAreaLocation,enabled:mode==='overview'&&!loading&&!verifiedOverview.camera,
 });
 const overview=overviewCenter?{camera:overviewCenter,source:'discovery_row'}:verifiedOverview;
 const overviewCameraValid=overview.camera!==null;
 const overviewAttemptId=useMemo(()=>mode==='overview'&&geometryDiagnostic?newCourseRequestId():undefined,[mode,geometryDiagnostic]);
 const overviewEvents=useRef<{id?:string;mount?:boolean;imagery?:boolean}>({});
 useEffect(()=>{
  if(overviewAttemptId)geometryDiagnostic?.('course_overview_camera',overview.source,{attemptId:overviewAttemptId});
 },[overviewAttemptId,overview.source,geometryDiagnostic]);
 useEffect(()=>{
  if(overviewAttemptId)geometryDiagnostic?.('course_overview_availability',!availabilityChecked?'google_availability_pending':availability.ready?'google_available':'google_unavailable',{attemptId:overviewAttemptId});
 },[overviewAttemptId,availability.ready,availabilityChecked,geometryDiagnostic]);
 useEffect(()=>{
  if(!overviewAttemptId||!overviewCameraValid||!availability.ready)return;
  const timeout=setTimeout(()=>{
   if(overviewEvents.current.id!==overviewAttemptId||!overviewEvents.current.imagery)
    geometryDiagnostic?.('course_overview_imagery','google_tiles_not_yet_loaded',{attemptId:overviewAttemptId});
  },12_000);
  return()=>clearTimeout(timeout);
 },[overviewAttemptId,overviewCameraValid,availability.ready,geometryDiagnostic]);
 const reportOverviewSurface=(stage:'mount'|'imagery')=>{
  if(!overviewAttemptId)return;
  if(overviewEvents.current.id!==overviewAttemptId)overviewEvents.current={id:overviewAttemptId};
  if(overviewEvents.current[stage])return;
  overviewEvents.current[stage]=true;
  geometryDiagnostic?.(stage==='mount'?'course_overview_mount':'course_overview_imagery',stage==='mount'?'native_map_laid_out':'google_tiles_loaded',{attemptId:overviewAttemptId});
 };
 const showingHole=mode==='hole'&&!!individualCamera,camera=mode==='hole'?individualCamera:overview.camera;
 // The OSM/FairwayMapper course layer is independent of Google satellite imagery.
 // Use it for every verified hole where the selected source geometry is renderable.
 const geographicReady=useMemo(()=>!!geographicHoleModel(layout,number,mapWidth,mapHeight),[layout,number,mapWidth,mapHeight]);
 const [mapChoice,setMapChoice]=useState<{mode:'geographic'|'satellite'}|null>(null);
 const satelliteReady=availability.ready&&showingHole;
 const geographic=mode==='hole'&&geographicReady&&(!satelliteReady||mapChoice?.mode==='geographic');
 const directoryDiagram=mode==='hole'&&layout?.kind==='opengolf-osm'&&layout.directoryKey===course.key&&(!layout.expiresAt||layout.expiresAt>clock)&&layout.paths.has(number)?layout:null;
 const publicGeometryCourseId=mode==='hole'&&!loading&&!geographic&&!satelliteReady&&!directoryDiagram&&localTee?.provider!=='ClubScorecard'?openGolfCourseId(course):undefined;
 const [diagramRetry,setDiagramRetry]=useState(0);
 const {diagrams,loading:diagramLoading,retryable:diagramRetryable}=useOpenGolfHoleDiagrams(publicGeometryCourseId,[number],diagramRetry,course);
 const publicDiagram=directoryDiagram??(publicGeometryCourseId?diagrams[number]:undefined);
 const verifiedFlightLayout=layout?.directoryKey===course.key||layout?.kind==='owner-osm-layout'?layout:null;
 const flyover=useHoleFlyoverBinding({key:JSON.stringify([targetMemberScope,course.key,number]),hole:number,layout:verifiedFlightLayout,
  fallback:publicDiagram,publicCourseId:openGolfCourseId(course),green:complete?.green??undefined,now:clock,
  enabled:mode==='hole'&&!loading&&availability.ready&&!geographic&&(showingHole||!!publicDiagram),visits:flyoverVisits});
 const hasHolePreview=geographic||!!publicDiagram||satelliteReady;
 const showScorecardMapState=mode==='hole'&&!hasHolePreview;
 const publicPath=availability.ready&&!geographic&&!camera?publicDiagram?.paths.get(number):undefined;
 const nationalTargets=useMemo(()=>!complete?nationalGreenPoints(layout,number):undefined,[complete,layout,number]);
 const publicTee=nationalTargets?.tee??publicPath?.[0],publicGreen=nationalTargets?.center??publicPath?.at(-1);
 const mappedPath=!complete&&layout?.kind!=='opengolf-osm'&&showingHole&&(!layout?.expiresAt||layout.expiresAt>clock)?layout?.paths.get(number):undefined;
 const mappedStart=mappedPath&&mappedPath.length>=2?mappedPath[0]:undefined;
 const mappedGreen=mappedStart?mappedPath?.at(-1):undefined;
 const touch=useTouchTarget(JSON.stringify([targetMemberScope,course.key,number,complete?.fetchedAt??null,complete?.displayUntil??null,publicDiagram?.sourceHash??null]),!!targetMemberScope&&(!!publicPath||showingHole||geographic));
 const gps=useHoleGPS(map,complete?.displayUntil,targetReadFix,(!shotTarget||shotTarget.hole!==number)&&(!!complete||!!mappedGreen||!!publicGreen||!!touch.point),!!complete),setGpsLive=gps.setLive,play=playingOrigin(complete,gps.foreground?gps.fix:null,gps.live),distance=holeDistances(complete,play.fix,play.mode!=='live');
 const mappedPosition=gps.live&&gps.fix&&mappedStart&&mappedGreen&&
  Math.min(distanceMeters(gps.fix,mappedStart),distanceMeters(gps.fix,mappedGreen))<=500?gps.fix:null;
 // In Live GPS, all green and hazard yardages are measured from the blue fix.
 // A draggable layup target affects only the shot line and its separate target measurement.
 const panelOrigin=play.mode==='live'?(play.position??touch.point):touch.point??play.position;
 const geometryComplete=map?.complete?.diagnostic().quarantined===0;
 const derivedGreen=calculatedGreen(complete,panelOrigin,layout,undefined,geometryComplete),greenTarget=complete?.targets.find(t=>t.role==='green-center')?.point??derivedGreen?.center??complete?.green??null;
 const ranges=[...holePointDistances(complete,panelOrigin),...greenDistanceRows(complete,panelOrigin,layout,undefined,geometryComplete)];
 const liveGreenCenterYards=play.mode==='live'?(ranges.find(row=>row.role==='green-center')?.yards??null):null;
 const defaultTarget=defaultShotTarget(play.position,greenTarget);
 const mappedTarget=mappedStart&&mappedGreen?(mappedPath&&mappedPath.length>2
  ?mappedPath[Math.floor(mappedPath.length/2)]:defaultShotTarget(mappedStart,mappedGreen)):null;
 const target=touch.point??defaultTarget??mappedTarget;
 const measurement=touchMeasurements({point:target,live:play.mode==='live',fix:play.fix,reference:complete?{tee:complete.tee,green:greenTarget,expiresAt:complete.displayUntil}:null,clubs:targetClubs});
 const chooseTarget=(point:import('./model').MapPoint)=>{if(complete&&targetReadFix&&!touch.point)gps.setLive(true);touch.choose(point);};
 const hazardLabels=hazardMapLabels(complete,panelOrigin,greenTarget);
 const completeRows=holeDistanceRows(complete,ranges,hazardLabels);
 const mappedOrigin=mappedPosition??mappedStart;
 const mappedHazards=useMemo(()=>nearbyMappedHazards(layout,number,focusRings?.[0],clock),[layout,number,focusRings,clock]);
 const referenceRows=mapReferenceDistanceRows(mappedOrigin,mappedGreen,mappedHazards);
 const publicPosition=gps.live&&gps.fix&&publicTee&&publicGreen&&
  Math.min(distanceMeters(gps.fix,publicTee),distanceMeters(gps.fix,publicGreen))<=500?gps.fix:null;
 const publicRows=nationalTargets?nationalGreenDistanceRows(publicPosition??touch.point??publicTee,nationalTargets):publicPath?mapReferenceDistanceRows(publicPosition??publicTee,publicGreen,[]):[];
 const mapRows=referenceRows.length?referenceRows:publicRows;
 const panelRows=completeRows.length?completeRows:mapRows;
 const distancePanelMode=completeRows.length
  ?play.mode==='live'?'live':touch.point?'target':play.mode
  :mappedPosition||publicPosition?'live-reference':nationalTargets&&touch.point?'target-reference':mapRows.length?'reference':'unavailable';
 const shot=mappedOrigin&&mappedGreen&&target?{start:mappedOrigin,target,green:mappedGreen,approximate:true,
  toTargetYards:mapEstimateYards(mappedOrigin,target),toGreenYards:mapEstimateYards(target,mappedGreen)}
  :target&&play.position?{start:play.position,target,green:greenTarget,toTargetYards:measurement.toTargetYards,toGreenYards:measurement.toGreenReferenceYards}:null;
 const position=play.mode==='live'?play.fix:mappedPosition;
 const panelWidth=holeDistancePanelWidth(width);
 const labels:import('./NativeSatelliteSurface').MapLabel[]=[];
 const requestedGPS=gps.live,remoteGPS=play.remote,setGPSLive=gps.setLive;
 useEffect(()=>{let active=true;if(requestedGPS&&remoteGPS)void Promise.resolve().then(()=>{if(active)setGPSLive(false);});return()=>{active=false;};},[requestedGPS,remoteGPS,setGPSLive]);
 useEffect(()=>{
  if(mode==='hole'&&!loading){
   const code=layout?.kind==='fairwaymapper-osm'&&geographic
    ?'individual_hole_fairwaymapper_ready':showingHole?'individual_hole_other_geometry_ready':'individual_hole_camera_unavailable';
   geometryDiagnostic?.('course_geometry_rendered',code,{attemptId:geometryAttemptId});
  }
 },[mode,loading,layout,geographic,showingHole,geometryDiagnostic,geometryAttemptId]);

 const holes=localTee?.holes.map(row=>row.number)??complete?.holeNumbers??(map?.holes().length?map.holes():(publicHoles?.length?publicHoles.map(hole=>hole.number):layout?.holeNumbers??[]));
 const localHole=localTee?.holes.find(row=>row.number===number);
 const selectHole=(n:number,onApplied?:(accepted:boolean)=>void)=>{const selected=!!map?.selectHole(n)||!!layout?.paths.has(n)||!!localTee?.holes.some(row=>row.number===n)||!!publicHoles?.some(hole=>hole.number===n);if(!selected){onApplied?.(false);return false;}setRequestedHole(n);setMode('hole');if(targetMemberScope&&currentMember&&memberSessionCurrent&&typeof complete?.publicId==='string'&&complete.courseId!==null&&complete.teeId!==null){void persistCurrentMemberPhoneRoundPosition(phoneRoundsStorage,{memberId:targetMemberScope,publicId:complete.publicId,courseId:complete.courseId,teeId:scoreSelection?.teeId??complete.teeId,currentHole:n,currentMember,sessionCurrent:memberSessionCurrent}).then(round=>{if(round){onPhoneRoundSaved?.(round,n);onApplied?.(true);}else{setScoreMessage('The selected hole could not be saved securely. Your round and scores remain unchanged.');onApplied?.(false);}}).catch(()=>{setScoreMessage('The selected hole could not be saved securely. Your round and scores remain unchanged.');onApplied?.(false);});}else onApplied?.(true);return true;};
 const displayedHole=complete?.holeNumber,displayDeadline=complete?.displayUntil,hasIndividualCamera=!!individualCamera;
 useEffect(()=>{if(map&&displayedHole!==undefined)map.recordEvent?.({stage:'display',reason:hasIndividualCamera?'none':'hole-camera-unavailable'});},[map,displayedHole,displayDeadline,hasIndividualCamera]);
 const mappedFacts=layout?.facts?.get(number);
 const completeChains=complete?.chains.filter(c=>!['HoleBoundry','CartpathTrace','WaterPath'].includes(c.kind))??[];
 const displayChains=preserveVerifiedCourseGeometry(completeChains,hole.chains,layout,number);
 const previous=holes[holes.indexOf(number)-1],next=holes[holes.indexOf(number)+1];

 const scoreNines=readNines(complete);
 const scoreOptionSource=scoreNines?.complete&&scoreNines.fullTeeId===undefined?'pair':scoreNines?.fullTeeId!==undefined?'full':'source';
 const roundTeeOption=useMemo(()=>complete&&complete.courseId!==null&&complete.teeId!==null?fieldRoundOptionForHole(map?.fieldRoundOptions?.()??[],complete.courseId,complete.teeId,complete):null,[complete,map]);
 const scoreSelection=useMemo(()=>{
  if(!complete||!roundTeeOption||!complete.publicId||complete.courseId===null||complete.teeId===null)return null;
  const roundTee=verifiedResumeScoreTee(resumedSelection,complete)??roundTeeOption;
  return{publicId:complete.publicId,courseId:complete.courseId,teeId:roundTee.teeId,backTeeId:roundTee.backTeeId,holeTeeId:complete.teeId,hole:number};
 },[complete,roundTeeOption,resumedSelection,number]);
 const scoreScope=scoreSelection&&mode==='hole'?JSON.stringify([scoreSelection.publicId,scoreSelection.courseId,scoreSelection.teeId,scoreSelection.backTeeId??null,number]):'';
 const shotCurrent=useCallback(()=>!!shotTarget&&shotTarget.scope===scoreScope&&shotTarget.hole===number&&
   shotTarget.round.memberId===targetMemberScope&&!shotTarget.round.completedAt&&!shotTarget.round.deletion&&
   currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,
  [shotTarget,scoreScope,number,targetMemberScope,currentMember,memberSessionCurrent]);
 useEffect(()=>{if(shotTarget&&!shotCurrent())setShotTarget(null);},[shotTarget,shotCurrent]);
 // A hole entered from the list is a preview until it matches the active
 // round. Publish the verified saved position before the Watch coordinator sends.
 const handledListHole=useRef(false);
 useEffect(()=>{
  const round=listSelectedWatchRound,selection=scoreSelection;
  if(handledListHole.current||mode!=='hole'||!round||!selection||!targetMemberScope||!currentMember||!memberSessionCurrent||
   round.memberId!==targetMemberScope||round.publicId!==selection.publicId||String(round.courseId)!==String(selection.courseId)||
   String(round.teeId)!==String(selection.teeId)||String(round.backTeeId??'')!==String(selection.backTeeId??''))return;
  handledListHole.current=true;
  void persistCurrentMemberPhoneRoundPosition(phoneRoundsStorage,{
   memberId:targetMemberScope,publicId:selection.publicId,courseId:selection.courseId,teeId:selection.teeId,
   backTeeId:selection.backTeeId,currentHole:selection.hole,expectedRoundId:round.roundId,currentMember,sessionCurrent:memberSessionCurrent,
  }).then(saved=>{if(saved){onPhoneRoundSaved?.(saved,selection.hole);onStartRoundWatchDelivery?.();}})
   .catch(()=>setScoreMessage('The selected hole could not be saved securely. Your round and scores remain unchanged.'));
 },[listSelectedWatchRound,mode,scoreSelection,targetMemberScope,currentMember,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery]);
 const handledWatchNextHole=useRef(new Set<string>());
 useEffect(()=>{
  const request=watchNextHoleRequest;if(!request||handledWatchNextHole.current.has(request.requestId))return;
  const expectedTee=scoreSelection?(number>=10?String(scoreSelection.backTeeId??scoreSelection.teeId):String(scoreSelection.teeId)):'';
  const valid=!!scoreSelection&&!!complete&&!!map&&!!targetMemberScope&&!!currentMember&&!!memberSessionCurrent&&
   memberSessionCurrent()&&currentMember()===targetMemberScope&&number===request.currentHole&&request.nextHole===number+1&&
   complete.publicId===request.publicId&&String(complete.courseId)===request.courseId&&expectedTee===request.teeId&&complete.holeNumbers.includes(request.nextHole);
  handledWatchNextHole.current.add(request.requestId);
  if(handledWatchNextHole.current.size>64)handledWatchNextHole.current.delete(handledWatchNextHole.current.values().next().value!);
  if(!valid){onWatchNextHoleApplied?.(request.requestId,false);return;}
  void persistCurrentMemberPhoneRoundPosition(phoneRoundsStorage,{
   memberId:targetMemberScope,publicId:scoreSelection.publicId,courseId:scoreSelection.courseId,teeId:scoreSelection.teeId,
   currentHole:request.nextHole,expectedRoundId:request.roundId,currentMember,sessionCurrent:memberSessionCurrent,
  }).then(round=>{
   if(!round||!memberSessionCurrent()||!map.selectHole(request.nextHole)){onWatchNextHoleApplied?.(request.requestId,false);return;}
   setRequestedHole(request.nextHole);setMode('hole');onPhoneRoundSaved?.(round,request.nextHole);
   onWatchNextHoleApplied?.(request.requestId,true);
  }).catch(()=>onWatchNextHoleApplied?.(request.requestId,false));
 },[watchNextHoleRequest,scoreSelection,complete,map,memberSessionCurrent,currentMember,targetMemberScope,number,onWatchNextHoleApplied,onPhoneRoundSaved,setMode]);

 const courseRoundSelection=useMemo(()=>{if(!complete||!scoreSelection||!roundTeeOption)return null;return{publicId:scoreSelection.publicId,courseId:scoreSelection.courseId,courseName:complete.courseName,countryCode:roundTeeOption.countryCode,teeId:roundTeeOption.teeId,backTeeId:roundTeeOption.backTeeId,teeName:roundTeeOption.teeName,pars:roundTeeOption.pars};},[complete,scoreSelection,roundTeeOption]);
 useEffect(()=>{
  if(mode!=='hole'||!complete)return;
  const missing=!targetMemberScope||!currentMember||!memberSessionCurrent?'score_member_context_missing':
   !complete.publicId?'score_public_course_id_missing':complete.courseId===null?'score_course_id_missing':
   complete.teeId===null?'score_source_tee_id_missing':!roundTeeOption?'score_map_tee_option_missing':null;
  if(missing)geometryDiagnostic?.('round_score_entry_checked',missing,{attemptId:resumeAttemptId,operation:resumeRecoveryRevision?'after_recovery_context':'initial_map_context'});
 },[mode,complete,roundTeeOption,targetMemberScope,currentMember,memberSessionCurrent,geometryDiagnostic,resumeAttemptId,resumeRecoveryRevision]);
 useEffect(()=>{let active=true;if(!scoreScope||!scoreSelection||!targetMemberScope||!currentMember||!memberSessionCurrent)return()=>{active=false;};void Promise.resolve().then(()=>{if(!active)return;setScoreMessage('');setScoreRoundAvailable(false);setScoreRoundId(null);setScoreRoundCompletionReady(false);setScoreRoundCompletedSummary('');const cached=scoreDraftCache.current.get(scoreScope);setScoreDraft({scope:scoreScope,strokes:cached?.strokes??'',putts:cached?.putts??'',penalties:cached?.penalties??'0',bunkerShots:cached?.bunkerShots??'0',fairway:cached?.fairway??'na',teeClubId:cached?.teeClubId??''});return readIndividualHoleScore(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,selection:scoreSelection,expectedRoundId:resumeScoreIdentity?.id??expectedScoreRoundId,resumeBinding:resumeScoreIdentity?{saved:resumeScoreIdentity,source:scoreOptionSource,report:code=>geometryDiagnostic?.('round_score_binding_checked',code,{attemptId:resumeAttemptId,operation:resumeRecoveryRevision?'after_recovery':'initial_map'})}:undefined,onCheck:code=>geometryDiagnostic?.('round_score_entry_checked',code,{attemptId:resumeAttemptId,operation:resumeRecoveryRevision?'after_recovery':'initial_map'})});}).then(value=>{if(!active||!value)return;setScoreRoundAvailable(!!value.round&&!value.round.completedAt);setScoreRoundId(value.round?.id??null);if(value.round){const count=value.round.holesToPlay===9?9:18;setScoreRoundCompletionReady(!value.round.completedAt&&value.round.holes.slice(0,count).every(row=>row.strokes!==null));if(value.round.completedAt)setScoreRoundCompletedSummary(`${value.round.holes.slice(0,count).reduce((sum,row)=>sum+(row.strokes??0),0)} strokes · saved to round history`);}if(value.round&&!scoreDraftCache.current.has(scoreScope)){const draft={scope:scoreScope,strokes:value.strokes===null?'':String(value.strokes),putts:value.putts===null?'':String(value.putts),penalties:String(value.penalties),bunkerShots:String(value.bunkerShots),fairway:value.fairway,teeClubId:value.teeClubId};setScoreDraft(draft);}if(value.round)setScoreMessage(value.round.completedAt?'This round is complete. Its scores remain in your history.':'Score loaded from this phone round.');else setScoreMessage('Start or resume a phone round for this course and tee to enable score entry.');}).catch(error=>{if(active)setScoreMessage(error instanceof Error?error.message:'Saved score could not be read.');});return()=>{active=false;};},[scoreScope,scoreSelection,targetMemberScope,currentMember,memberSessionCurrent,geometryDiagnostic,expectedScoreRoundId,resumeAttemptId,resumeRecoveryRevision,resumeScoreIdentity,scoreOptionSource]);
 // Refresh the current hole from the encrypted journal without replacing unsaved phone edits.
 useEffect(()=>{
  if(!scoreRoundId||!scoreSelection||!targetMemberScope||!currentMember||!memberSessionCurrent||!phoneRoundsStorage?.readPhoneRoundEvents)return;
  const emitter=new NativeEventEmitter(NativeModules.SoulWalkWatchConnectivityModule);
  let active=true,revision=0;
  const refresh=async()=>{
   const request=++revision;
   try{
    const value=await readIndividualHoleScore(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,selection:scoreSelection,expectedRoundId:scoreRoundId});
    if(!active||request!==revision||value.round?.id!==scoreRoundId)return;
    const count=value.round.holesToPlay===9?9:18;
    setScoreRoundCompletionReady(!value.round.completedAt&&value.round.holes.slice(0,count).every(row=>row.strokes!==null));
    if(!scoreDraftCache.current.has(scoreScope)){
     setScoreDraft({scope:scoreScope,strokes:value.strokes===null?'':String(value.strokes),putts:value.putts===null?'':String(value.putts),penalties:String(value.penalties),bunkerShots:String(value.bunkerShots),fairway:value.fairway,teeClubId:value.teeClubId});
    }
   }catch{/* The next foreground refresh can reread the encrypted journal. */}
  };
  const scores=emitter.addListener('onSoulGolfRoundEvent',(event:{roundId?:string})=>{if(event?.roundId===scoreRoundId)void refresh();});
  const foreground=AppState.addEventListener('change',state=>{if(state==='active')void refresh();});
  void refresh();
  return()=>{active=false;scores.remove();foreground.remove();};
 },[scoreRoundId,scoreScope,scoreSelection,targetMemberScope,currentMember,memberSessionCurrent]);
 const saveHoleScore=async()=>{if(!scoreSelection||!targetMemberScope||!currentMember||!memberSessionCurrent)return;const draft=scoreDraft.scope===scoreScope?scoreDraft:{strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na' as const,teeClubId:''},strokes=parseScoreDraft(draft.strokes,1,30,true),putts=parseScoreDraft(draft.putts,0,10,true),penalties=parseScoreDraft(draft.penalties,0,10,true),bunkerShots=parseScoreDraft(draft.bunkerShots,0,10,true);if(!strokes.ok||strokes.value===null){setScoreMessage('Enter strokes from 1 to 30.');return;}if(!putts.ok||putts.value===null||putts.value>strokes.value){setScoreMessage('Enter putts from 0 to 10, no greater than strokes.');return;}if(!penalties.ok||penalties.value===null||!bunkerShots.ok||bunkerShots.value===null||penalties.value>strokes.value||bunkerShots.value>strokes.value){setScoreMessage('Check penalty and sand shots against total strokes.');return;}setScoreBusy(true);setScoreMessage('Saving securely…');try{const result=await saveIndividualHoleScore(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,selection:scoreSelection,strokes:strokes.value,putts:putts.value,fairway:draft.fairway,penalties:penalties.value,bunkerShots:bunkerShots.value,teeClubId:draft.teeClubId,sync:syncPhoneRound});if(!memberSessionCurrent())throw Error('Your signed-in account changed. The saved result was not advanced.');scoreDraftCache.current.delete(scoreScope);const count=result.round.holesToPlay===9?9:18,allScored=result.round.holes.slice(0,count).every(row=>row.strokes!==null),nextHole=allScored?number:(number===count?1:number+1),hasNext=!allScored&&holes.includes(nextHole);setScoreRoundId(result.round.id);setScoreRoundCompletionReady(allScored);onPhoneRoundSaved?.(result.round,nextHole);if(allScored){setScoreMessage('All hole scores are saved. Finish Round when you are ready to add it to completed history.');}else if(hasNext&&map?.selectHole(nextHole)){setRequestedHole(nextHole);setScoreMessage('Score saved.');}else setScoreMessage('Score saved. Select the next hole when you are ready.');}catch(error){setScoreMessage(error instanceof Error?error.message:'Score could not be verified. The hole did not advance; keep this screen open and retry.');}finally{setScoreBusy(false);}};
 const finishCourseRound=async()=>{if(!scoreSelection||!targetMemberScope||!currentMember||!memberSessionCurrent)return;if(!scoreRoundId){setScoreMessage('The active round identity could not be verified. Your scores remain unchanged.');return;}setScoreBusy(true);setScoreMessage('Finishing round securely…');try{const result=await completePhoneCourseRound(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,roundId:scoreRoundId,selection:scoreSelection,sync:syncPhoneRound});if(!memberSessionCurrent())throw Error('Your signed-in account changed. The completed round remains saved locally.');const holes=result.round.holes.slice(0,result.round.holesToPlay===9?9:18),strokes=holes.reduce((sum,row)=>sum+(row.strokes??0),0),par=holes.every(row=>row.par!==null)?holes.reduce((sum,row)=>sum+(row.par??0),0):null,relative=par===null?'':` · ${strokes-par>0?'+':''}${strokes-par} to par`;onPhoneRoundSaved?.(result.round,number);setScoreRoundAvailable(false);setScoreRoundCompletionReady(false);setScoreRoundCompletedSummary(`${strokes} strokes${relative} · ${holes.length} holes · ${result.synced?'saved to your account':'saved on this iPhone; account sync pending'}`);setScoreMessage('Round complete. Your scorecard is in Round History.');}catch(error){setScoreMessage(error instanceof Error?error.message:'Round completion could not be saved. Your scores remain unchanged.');}finally{setScoreBusy(false);}};
 const startCourseRound=useCallback(async function startCourseRound(confirmedDifferentTee=false,openShot=false){
  if((requireTeeConfirmation&&!openShot)||!targetMemberScope||!currentMember||!memberSessionCurrent||!courseRoundSelection)return;
  setScoreBusy(true);setScoreMessage('Verifying the selected course and tee…');
  try{
   const existing=await readActivePhoneCourseRound(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,selection:courseRoundSelection});
   if(openShot&&!sourceTeeConfirmed&&existing&&existing.publicId&&number<=(existing.holesToPlay===9?9:18)){
    const saved=await persistCurrentMemberPhoneRoundPosition(phoneRoundsStorage,{
     memberId:targetMemberScope,publicId:existing.publicId,courseId:existing.courseId,teeId:existing.teeId,backTeeId:existing.backTeeId,
     currentHole:number,expectedRoundId:existing.id,currentMember,sessionCurrent:memberSessionCurrent,
    });
    if(!saved||!memberSessionCurrent())throw Error('The active round could not be reopened. Your saved shots remain unchanged.');
    onPhoneRoundSaved?.(saved,number);onStartRoundWatchDelivery?.();
    setScoreMessage(`Tracking shots for ${saved.courseName} · ${saved.teeName}.`);
    setShotTarget({round:saved,hole:number,scope:scoreScope});
    return;
   }
   if(requireTeeConfirmation){
    if(openShot&&onManualScoring){onManualScoring(number,'shot');return;}
    setScoreMessage('Choose a tee to start or resume a round.');return;
   }
   if(existing&&(String(existing.teeId)!==String(courseRoundSelection.teeId)||(!!existing.backTeeId&&!!courseRoundSelection.backTeeId&&String(existing.backTeeId)!==String(courseRoundSelection.backTeeId)))&&!confirmedDifferentTee){
    setScoreBusy(false);
    Alert.alert('An active round is already in progress',`${existing.courseName} · ${existing.teeName} remains your active round. Viewing this course does not change it. Start a separate ${courseRoundSelection.teeName} round?`,[
     {text:'Keep active round',style:'cancel',onPress:()=>setScoreMessage(`${existing.courseName} · ${existing.teeName} remains active and unchanged.`)},
     {text:'Start separate round',style:'default',onPress:()=>void startCourseRound(true,openShot)},
    ]);
    return;
   }
   const result=await startOrResumePhoneCourseRound(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,selection:courseRoundSelection,currentHole:number});
   if(!memberSessionCurrent())throw Error('Your signed-in account changed. The round was not opened.');
   const registration=await registerPhoneCourseRoundForWatch(phoneRoundsStorage,{memberId:targetMemberScope,currentMember,sessionCurrent:memberSessionCurrent,round:result.round,currentHole:number,startRound:startPhoneRound});
   if(!memberSessionCurrent())throw Error('Your signed-in account changed. The round was not opened.');
   const activeRound=registration.round,holeScore=activeRound.holes[number-1];setScoreRoundId(activeRound.id);setScoreRoundAvailable(!activeRound.completedAt);setScoreRoundCompletionReady(!activeRound.completedAt&&activeRound.holes.slice(0,activeRound.holesToPlay===9?9:18).every(row=>row.strokes!==null));setScoreRoundCompletedSummary(activeRound.completedAt?`${activeRound.holes.slice(0,activeRound.holesToPlay===9?9:18).reduce((sum,row)=>sum+(row.strokes??0),0)} strokes · saved to round history`:'');
   const restoredDraft={scope:scoreScope,strokes:holeScore?.strokes===null||!holeScore?'':String(holeScore.strokes),putts:holeScore?.putts===null||!holeScore?'':String(holeScore.putts),penalties:String(holeScore?.penalties??0),bunkerShots:String(holeScore?.bunkerShots??0),fairway:holeScore?.fairway??'na',teeClubId:holeScore?.teeClubId??''};
   setScoreDraft(restoredDraft);scoreDraftCache.current.delete(scoreScope);
   onPhoneRoundSaved?.(activeRound,number);
   // An explicit Start/Resume must restart an identical idle V2 transfer too.
   // The intent effect deduplicates state publication; it must not suppress a
   // fresh bounded send cycle after a prior attempt ended without delivery.
   onStartRoundWatchDelivery?.();
   // Round start also initializes live GPS; the existing permission and fix-quality checks remain authoritative.
   if(openShot&&shotHistoryAvailable&&!activeRound.completedAt&&!activeRound.deletion)setShotTarget({round:activeRound,hole:number,scope:scoreScope});
   else setGpsLive(true);
   if(registration.ready)setScoreMessage(result.resumed?'Resumed this synced course and tee round. It is ready to connect to Apple Watch.':'Round started and synced to your account. It is ready to connect to Apple Watch.');
   else setScoreMessage(registration.attempted?'Round saved on this iPhone. Account sync is pending. Keep your paired Watch nearby to receive this hole.':'Round saved on this iPhone. Keep your paired Watch nearby to receive this hole.');
  }catch(error){setScoreMessage(error instanceof Error?error.message:'The course round could not be verified. Score entry remains closed.');}
  finally{setScoreBusy(false);}
 },[requireTeeConfirmation,sourceTeeConfirmed,targetMemberScope,currentMember,memberSessionCurrent,courseRoundSelection,number,startPhoneRound,scoreScope,onPhoneRoundSaved,onStartRoundWatchDelivery,setGpsLive,onManualScoring]);
 const handledStartRoundRequest=useRef(0);
 useEffect(()=>{
  if(!startRoundRequest||handledStartRoundRequest.current===startRoundRequest||!courseRoundSelection||mode!=='hole')return;
  handledStartRoundRequest.current=startRoundRequest;
  void startCourseRound().finally(()=>onStartRoundRequestHandled?.());
 },[startRoundRequest,courseRoundSelection,mode,onStartRoundRequestHandled,startCourseRound]);
 const manualScoring=!loading&&!courseRoundSelection?onManualScoring:undefined;
 const scrollRef=useRef<React.ComponentRef<typeof ScrollView>>(null);
 const scoreCardY=useRef(0);
 const showScoreCard=showingHole&&!!scoreSelection&&!!targetMemberScope&&!!memberSessionCurrent;
 const [flightControls,setFlightControls]=useState<FlyoverControls|null>(null);
 const baseHoleActions:HoleMapAction[]=[];
 if(mode==='hole'){
  if(holes.length)baseHoleActions.push({label:'Previous hole',glyph:'‹',disabled:!previous,onPress:()=>selectHole(previous)});
  if(showScoreCard)baseHoleActions.push({label:'Score Hole '+number,glyph:'Score',
   onPress:()=>scrollRef.current?.scrollTo({y:scoreCardY.current,animated:true})});
  else if(manualScoring)baseHoleActions.push({label:'Manual Scoring',glyph:'Score',onPress:()=>manualScoring(holes.includes(number)?number:undefined)});
  if(shotHistoryAvailable&&(showScoreCard||manualScoring)&&holes.includes(number))baseHoleActions.push({label:'Track shot',glyph:'Shot',disabled:scoreBusy,
   onPress:()=>showScoreCard&&courseRoundSelection?void startCourseRound(false,true):manualScoring?.(number,'shot')});
  if(holes.length)baseHoleActions.push({label:'Next hole',glyph:'›',disabled:!next,onPress:()=>selectHole(next)});
 }
 const holeActions=withHoleFlyover(baseHoleActions,flyover,flightControls);
 const button=(label:string,press:()=>void,selected=false,disabled=false,accessibilityLabel=label)=><Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{selected,disabled}} disabled={disabled} onPress={press} style={{minHeight:minimumTouch,minWidth:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:12,borderRadius:radii.control,opacity:disabled?0.45:1,borderWidth:1,borderColor:premium.gold,backgroundColor:selected?colors.forest:premium.surface}}><Text style={{...typography.body,color:selected?'white':colors.teal}}>{label}</Text></Pressable>;
 const compactControl=(label:string,aria:string,press:()=>void,selected=false)=><Pressable accessibilityRole="button" accessibilityLabel={aria} accessibilityState={{selected}} onPress={press} style={{minHeight:44,minWidth:44,paddingHorizontal:6,borderRadius:12,borderWidth:1,borderColor:premium.goldBorder,justifyContent:'center',alignItems:'center',backgroundColor:selected?premium.forest:premium.surface}}><Text style={{fontSize:10,fontWeight:'500',color:selected?premium.surface:premium.forest}}>{label}</Text></Pressable>;
 const roundAction=mode==='hole'&&scoreSelection&&targetMemberScope&&memberSessionCurrent&&!scoreRoundAvailable?<View testID="hole-score-map-actions" style={{gap:5}}>{requireTeeConfirmation&&<TeeBoxInstruction/>}<RoundStartButton testID="start-resume-course-round"
   label={scoreBusy?'Starting round…':'Start Round'}
   accessibilityLabel={`Start or resume ${courseRoundSelection?.courseName??course.name} ${courseRoundSelection?.teeName??'selected tee'} round`}
   onPress={requireTeeConfirmation||scoreBusy||!courseRoundSelection?undefined:()=>void startCourseRound()}/>{scoreMessage&&scoreMessage!=='Score loaded from this phone round.'?<Text testID="hole-score-status" accessibilityLiveRegion="polite" style={{fontSize:12,lineHeight:17,color:/(failed|unavailable|could not|changed|invalid)/i.test(scoreMessage)?colors.error:premium.forest}}>{scoreMessage}</Text>:null}</View>:null;
 return <KeyboardAvoidingView testID="soulgolf-hole-keyboard-safe" style={{flex:1,backgroundColor:premium.ivory}} behavior={Platform.OS==='ios'?'padding':'height'}><ScrollView ref={scrollRef} testID="soulgolf-hole-scroll" onLayout={event=>setViewportHeight(event.nativeEvent.layout.height)} style={{flex:1}} contentContainerStyle={{paddingHorizontal:12,paddingTop:4,paddingBottom:132,gap:8}} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"><View testID="soulgolf-satellite-course" style={{gap:8,backgroundColor:premium.ivory}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:3}}><Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={{minHeight:44,width:85,paddingHorizontal:9,paddingVertical:5,borderRadius:27,backgroundColor:premium.surface,boxShadow:premium.shadow}}><Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.85} maxFontSizeMultiplier={1.15} style={{fontFamily:editorialFont,fontWeight:'700',fontSize:12,color:premium.forest}}>{backLabel==='All 18 Holes'?'‹ All 18\nHoles':backLabel==='Back to Hole List'?'‹ Back to\nHole List':'‹ Back to\nCourses'}</Text></Pressable><View style={{width:1,height:28,backgroundColor:premium.goldBorder}}/><View style={{flex:1,alignItems:'center'}}><Text accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.75} maxFontSizeMultiplier={1.2} style={{fontFamily:editorialFont,fontSize:14,lineHeight:17,fontWeight:'700',color:premium.forest,textAlign:'center'}}>{course.name}</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.8} maxFontSizeMultiplier={1.15} style={{fontSize:16,lineHeight:20,fontFamily:editorialFont,fontWeight:'700',color:premium.forest}}>{mode==='hole'?'Hole '+String(number).padStart(2,'0'):'Overview'}</Text></View></View>
  {mode==='overview'&&manualScoring&&button('Manual Scoring',()=>manualScoring())}
  {mode==='hole'&&(complete||mappedFacts||localHole)&&<View style={{flexDirection:'row',alignItems:'center',borderWidth:1.5,borderColor:premium.goldBorder,borderRadius:24,overflow:'hidden',backgroundColor:premium.surface}}><View style={{paddingHorizontal:12,paddingVertical:5,backgroundColor:premium.forest}}><Text style={{fontFamily:editorialFont,fontWeight:'700',fontSize:15,color:premium.surface}}>Par {localHole?.par??complete?.par??mappedFacts?.par??'—'}</Text></View><View style={{flex:1,paddingHorizontal:8}}><Text style={{fontFamily:editorialFont,fontSize:13,color:premium.forest,textAlign:'center'}}>{localHole?'From tee':complete?.distanceScope==='course-reference'?'Reference':'Distance'} <Text style={{fontSize:18,fontWeight:'600'}}>{localHole?.yards!==undefined?localHole.yards+' yd':complete?.cardDistance??'—'}</Text></Text></View><View style={{width:1,height:28,backgroundColor:premium.goldBorder}}/><View style={{flex:1,paddingHorizontal:8}}><Text style={{fontFamily:editorialFont,fontSize:13,color:premium.forest,textAlign:'center'}}>Hcp <Text style={{fontSize:18,fontWeight:'600'}}>{localHoleStrokeIndex(localHole)??complete?.allocation??mappedFacts?.allocation??'—'}</Text></Text></View></View>}
  {target&&!mappedStart&&!publicPath&&<View testID="touch-target-status" style={{flexDirection:'row',alignItems:'center',backgroundColor:premium.forest,borderRadius:12,paddingHorizontal:12,paddingVertical:3,gap:10}}><View style={{flex:1}}><Text style={{color:premium.goldLight,fontSize:9}}>{play.mode==='live'?'Live GPS':'Preview'}</Text><Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.85} style={{fontFamily:editorialFont,color:premium.surface,fontSize:measurement.club?16:13,lineHeight:18,fontWeight:measurement.club?'500':'400'}}>{measurement.club&&!measurement.club.beyondBag?measurement.club.club.name:measurement.club?.beyondBag?'Plan a layup':'Club unavailable'}</Text></View><Text style={{fontFamily:editorialFont,fontSize:23,fontWeight:'500',color:premium.gold}}>{measurement.toTargetYards===null?'':Math.round(measurement.toTargetYards)}<Text style={{fontSize:10}}> yd</Text></Text></View>}
  <GolfCoreSourceLink sourceURL={localTee?.golfCoreSourceURL}/>
  {roundAction}
  {mode==='hole'&&scoreRoundCompletionReady&&scoreSelection&&scoreRoundAvailable&&<Pressable testID="finish-course-round" accessibilityRole="button" accessibilityLabel="Finish Round and save completed scorecard" accessibilityState={{disabled:scoreBusy}} disabled={scoreBusy} onPress={()=>void finishCourseRound()} style={{minHeight:52,justifyContent:'center',alignItems:'center',paddingHorizontal:14,borderRadius:16,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:premium.gold,opacity:scoreBusy?0.55:1}}><Text style={{fontFamily:editorialFont,fontSize:16,fontWeight:'700',color:premium.forest}}>{scoreBusy?'Saving completed round…':'Finish Round · Save to History'}</Text></Pressable>}
  {mode==='hole'&&scoreRoundCompletedSummary!==''&&<View testID="completed-round-summary" accessibilityLiveRegion="polite" style={{padding:12,borderRadius:14,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:'#E7EDDF'}}><Text style={{fontFamily:editorialFont,fontSize:16,fontWeight:'700',color:premium.forest}}>Round complete</Text><Text style={{fontSize:13,color:premium.forest}}>{scoreRoundCompletedSummary}</Text></View>}
  {mode==='hole'&&play.mode==='live'&&<View testID="live-green-center-distance" accessibilityLiveRegion="polite" style={{paddingHorizontal:14,paddingVertical:10,borderRadius:14,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:'#E7EDDF'}}><Text style={{fontFamily:editorialFont,fontSize:11,fontWeight:'700',letterSpacing:.6,color:premium.forest}}>CURRENT DISTANCE TO GREEN CENTER</Text><Text accessibilityLabel={liveGreenCenterYards===null?'Green center distance unavailable':`${Math.round(liveGreenCenterYards)} yards to green center from live GPS`} style={{fontFamily:editorialFont,fontSize:32,lineHeight:38,fontWeight:'700',fontVariant:['tabular-nums'],color:premium.forest}}>{liveGreenCenterYards===null?'—':`${Math.round(liveGreenCenterYards)} yd`}</Text><Text style={{fontSize:11,color:premium.forest}}>Front and back are shown from the blue GPS position. Drag the separate layup target to plan a shot.</Text></View>}
  {scoreRoundAvailable&&scoreSelection&&onStartRoundWatchDelivery&&<View style={{flexDirection:'row',alignItems:'center',gap:8}}>
   {!!watchDeliveryStatus&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted,flex:1}}>{watchDeliveryStatus}</Text>}
   {button('Retry Watch',()=>onStartRoundWatchDelivery({explicitRetry:true,publicId:scoreSelection.publicId,teeOptions:[{
    courseId:scoreSelection.courseId,teeId:scoreSelection.teeId,backTeeId:scoreSelection.backTeeId,
   }]}))}
  </View>}
  {scoreRoundAvailable&&targetMemberScope&&<View testID="keep-screen-awake-setting" style={{minHeight:48,paddingHorizontal:10,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderRadius:12,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:premium.surface}}><Text style={{flex:1,paddingRight:10,fontFamily:editorialFont,fontSize:13,color:premium.forest}}>Keep Screen Awake during this round</Text><Switch accessibilityLabel="Keep Screen Awake during this round" value={keepScreenAwake} onValueChange={value=>{setKeepScreenAwake(value);void AsyncStorage.setItem(keepAwakeKey,String(value)).catch(()=>{});}}/></View>}
  {mode==='hole'&&complete?.publicId&&targetMemberScope&&currentMember&&memberSessionCurrent&&
   <GarminHoleControls key={JSON.stringify([targetMemberScope,complete.publicId,number])}
    member={targetMemberScope} currentMember={currentMember} sessionCurrent={memberSessionCurrent}
    courseId={complete.publicId} hole={number} layout={layout}/>}
  <View testID="hole-map-mode-controls" style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingVertical:2}}>{mode==='overview'&&holes.includes(number)&&compactControl('Back to hole','Return to Hole '+number,()=>setMode('hole'))}{mode==='hole'&&geographicReady&&compactControl('Course','Show verified FairwayMapper and OpenStreetMap hole geometry',()=>setMapChoice({mode:'geographic'}),geographic)}{mode==='hole'&&satelliteReady&&compactControl('Satellite','Show Google satellite imagery',()=>setMapChoice({mode:'satellite'}),!geographic)}{(mappedStart||publicTee)&&targetReadFix&&compactControl(gps.live?'GPS on':'Live GPS',gps.live?'Turn off live GPS':'Use live GPS for mapped hole',()=>gps.setLive(!gps.live),gps.live)}{complete&&compactControl(play.mode==='live'?'Preview':'Live GPS',play.mode==='live'?'Use verified tee preview':'Use live GPS for touch target',()=>gps.setLive(play.mode!=='live'))}</View>
  {publicPath&&gps.live&&gps.fix&&!publicPosition&&<Text style={typography.caption}>Live GPS is out of range for this hole.</Text>}
  {publicPath&&gps.live&&gps.message&&<Text accessibilityLiveRegion="polite" style={typography.caption}>{gps.message}</Text>}
  <View testID="hole-map-row" onLayout={event=>setMapTop(event.nativeEvent.layout.y)} style={{height:showScorecardMapState?undefined:holeCanvasHeight,flexDirection:'row',minHeight:showScorecardMapState?undefined:240,flexShrink:0}}> {((showingHole&&(availability.ready||geographic))||publicPath)&&
    <HoleDistancePanel rows={panelRows} width={panelWidth} mode={distancePanelMode}/>}<View testID="hole-map-canvas" onLayout={event=>{map?.recordEvent?.({stage:'render-layout',reason:'none'});const {width:w,height:h}=event.nativeEvent.layout;if(!showScorecardMapState&&w>=100&&h>=100)setSize(old=>old.width===w&&old.height===h?old:{width:w,height:h});}} style={{flex:1,minHeight:showScorecardMapState?undefined:240,overflow:'hidden',borderRadius:radii.card,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:colors.surface}}>
   {geographic&&layout?<PremiumGeographicHole key={[course.key,number,mapWidth,mapHeight,layout.sourceHash].join(':')} layout={layout} hole={number} width={mapWidth} height={mapHeight} labels={labels} shot={shot} target={target} onTarget={targetMemberScope?chooseTarget:undefined} position={position}/>:availability.ready&&camera?<NativeSatelliteSurface key={[course.key,showingHole?'hole':'overview',complete?.publicId??dto?.publicId??'no-hole',number].join(':')} flyover={flyover} onFlyoverControls={setFlightControls} camera={camera} cameraLocked={mode==='hole'} focusRings={showingHole?focusRings:undefined} mappedHighlights={showingHole?highlights:null} labels={showingHole?labels:[]} shot={showingHole?shot:null} target={showingHole?target:null} onTarget={targetMemberScope&&showingHole?chooseTarget:undefined} position={showingHole?position:null} onReady={()=>map?.recordEvent?.({stage:'render-ready',reason:'none'})} onMapLayout={()=>{map?.recordEvent?.({stage:'render-layout',reason:'none'});reportOverviewSurface('mount');}} onImageryReady={()=>reportOverviewSurface('imagery')} chains={showingHole&&!(mappedStart&&shot)?displayChains:[]} width={mapWidth} height={mapHeight}/>:publicDiagram?<PublicHoleSatellite layout={publicDiagram} hole={number} satelliteReady={availability.ready}
     flyover={flyover} onFlyoverControls={setFlightControls}
    width={mapWidth} height={mapHeight} position={publicPosition} selectedTarget={touch.point}
    onTarget={publicPath&&targetMemberScope?touch.choose:undefined} fallback={<PremiumCourseThumbnail layout={publicDiagram} hole={number} width={mapWidth} height={Math.max(160,mapHeight-50)} showShotTrack/>}/>:
   <View style={{flex:1,padding:spacing.lg,justifyContent:'center',alignItems:'center',gap:spacing.sm}}>
    <Text accessibilityRole="header" style={typography.section}>{mode==='hole'?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text>
    {mode==='hole'?<>
     <HoleMapNotice key={course.key+':'+number} loading={loading||diagramLoading} allowPlanner publishedYards={localHole?.yards}
      onRetry={diagramRetryable?()=>setDiagramRetry(value=>value+1):undefined}/>
     {button('Course overview',()=>setMode('overview'))}
    </>:<Text accessibilityLiveRegion="polite" style={{...typography.body,color:colors.muted,textAlign:'center'}}>
     {loading?'Loading course overview…':message||'Course overview is unavailable.'}
    </Text>}
   </View>}

  </View>{holeActions.length>0&&<HoleMapActions actions={holeActions}/>}</View>
  {showScoreCard&&<View onLayout={event=>{scoreCardY.current=event.nativeEvent.layout.y;}} testID="hole-score-card" style={{gap:8,padding:12,borderRadius:18,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:premium.surface,boxShadow:premium.shadow}}><View testID="hole-score-entry" accessibilityLabel="Score this hole" style={{gap:8}}><View style={{flexDirection:'row',alignItems:'flex-end',gap:9}}>{(['Strokes','Putts'] as const).map(label=><View key={label} style={{flex:1,minWidth:0,gap:4}}><Text style={{fontFamily:editorialFont,fontSize:12,fontWeight:'700',color:premium.forest}}>{label}</Text><TextInput testID={`hole-score-${label.toLowerCase()}`} accessibilityLabel={label} accessibilityHint="Numeric score entry; par and GPS are not required" keyboardType="number-pad" returnKeyType="done" maxLength={2} editable={scoreRoundAvailable&&!scoreBusy} value={scoreDraft.scope===scoreScope?(label==='Strokes'?scoreDraft.strokes:scoreDraft.putts):''} onChangeText={value=>{const key=label==='Strokes'?'strokes':'putts',updated={...(scoreDraft.scope===scoreScope?scoreDraft:{scope:scoreScope,strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na' as const,teeClubId:''}),[key]:sanitizeScoreDraft(value)};scoreDraftCache.current.set(scoreScope,updated);setScoreDraft(updated);}} style={{minHeight:48,borderWidth:1,borderColor:premium.gold,borderRadius:12,paddingHorizontal:12,paddingVertical:6,color:premium.forest,backgroundColor:premium.ivory,fontFamily:editorialFont,fontSize:21,textAlign:'center',opacity:scoreRoundAvailable?1:0.58}}/></View>)}<Pressable testID="save-hole-score-next" accessibilityRole="button" accessibilityLabel={next?'Save score and go to next hole':'Save score for final hole'} accessibilityState={{disabled:scoreBusy||!scoreRoundAvailable}} disabled={scoreBusy||!scoreRoundAvailable} onPress={()=>void saveHoleScore()} style={{minHeight:48,justifyContent:'center',alignItems:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:premium.forest,opacity:scoreBusy||!scoreRoundAvailable?0.5:1}}><Text numberOfLines={2} style={{fontFamily:editorialFont,fontSize:13,fontWeight:'700',textAlign:'center',color:premium.surface}}>{scoreBusy?'Saving…':'Save & Next Hole'}</Text></Pressable></View><View style={{flexDirection:'row',gap:8}}>{(['penalties','bunkerShots'] as const).map((key)=><View key={key} style={{flex:1,gap:4}}><Text style={{fontFamily:editorialFont,fontSize:11,fontWeight:'700',color:premium.forest}}>{key==='penalties'?'Penalty strokes':'Sand shots'}</Text><TextInput testID={`hole-score-${key}`} accessibilityLabel={key==='penalties'?'Penalty strokes':'Sand shots'} keyboardType="number-pad" maxLength={2} editable={scoreRoundAvailable&&!scoreBusy} value={scoreDraft.scope===scoreScope?scoreDraft[key]:'0'} onChangeText={value=>{const updated={...(scoreDraft.scope===scoreScope?scoreDraft:{scope:scoreScope,strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na' as const,teeClubId:''}),[key]:sanitizeScoreDraft(value)};scoreDraftCache.current.set(scoreScope,updated);setScoreDraft(updated);}} style={{minHeight:44,borderWidth:1,borderColor:premium.gold,borderRadius:10,paddingHorizontal:10,color:premium.forest,backgroundColor:premium.ivory,textAlign:'center',fontSize:18}}/></View>)}</View><View style={{gap:4}}><Text style={{fontFamily:editorialFont,fontSize:11,fontWeight:'700',color:premium.forest}}>Fairway</Text><View style={{flexDirection:'row',gap:5}}>{([['hit','Hit'],['left','Left'],['right','Right'],['na','N/A']] as const).map(([value,label])=><Pressable key={value} testID={`hole-fairway-${value}`} accessibilityRole="button" accessibilityState={{selected:scoreDraft.scope===scoreScope&&scoreDraft.fairway===value}} accessibilityLabel={`Fairway ${label}`} onPress={()=>{const updated={...(scoreDraft.scope===scoreScope?scoreDraft:{scope:scoreScope,strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na' as const,teeClubId:''}),fairway:value};scoreDraftCache.current.set(scoreScope,updated);setScoreDraft(updated);}} style={{flex:1,minHeight:42,alignItems:'center',justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:premium.gold,backgroundColor:scoreDraft.scope===scoreScope&&scoreDraft.fairway===value?premium.forest:premium.ivory}}><Text style={{color:scoreDraft.scope===scoreScope&&scoreDraft.fairway===value?premium.surface:premium.forest,fontWeight:'700',fontSize:12}}>{label}</Text></Pressable>)}</View></View><TextInput testID="hole-score-tee-club" accessibilityLabel="Tee club" placeholder="Tee club (optional)" maxLength={100} editable={scoreRoundAvailable&&!scoreBusy} value={scoreDraft.scope===scoreScope?scoreDraft.teeClubId:''} onChangeText={value=>{const updated={...(scoreDraft.scope===scoreScope?scoreDraft:{scope:scoreScope,strokes:'',putts:'',penalties:'0',bunkerShots:'0',fairway:'na' as const,teeClubId:''}),teeClubId:value.slice(0,100)};scoreDraftCache.current.set(scoreScope,updated);setScoreDraft(updated);}} style={{minHeight:44,borderWidth:1,borderColor:premium.gold,borderRadius:10,paddingHorizontal:10,color:premium.forest,backgroundColor:premium.ivory}}/></View>{scoreMessage!==''&&<Text testID="hole-score-status" accessibilityLiveRegion="polite" accessibilityRole={/(failed|unavailable|could not|changed|start or resume|invalid)/i.test(scoreMessage)?'alert':'text'} style={{fontSize:12,lineHeight:17,color:/(failed|unavailable|could not|changed|start or resume|invalid)/i.test(scoreMessage)?colors.error:premium.forest}}>{scoreMessage}</Text>}</View>}

  {!showingHole&&mode==='overview'&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{loading?'Adding available course information…':camera&&availability.ready?'Course-level satellite view.':''}</Text>}

  <View testID="hole-view-toggle" style={{flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:3}}>
   {compactControl('ⓘ','Map attribution and information',()=>setLegal(true))}
   {defaultTarget?compactControl('Reset','Reset shot target',()=>touch.clear()):touch.point&&compactControl('×','Clear touch target',()=>{touch.clear();gps.setLive(false);})}
  </View>
  {mode==='hole'&&hasHolePreview&&<Text style={{fontSize:9,lineHeight:12,color:colors.muted,textAlign:'center'}}>{(layout||publicDiagram)?'© OpenStreetMap contributors · ':''}{complete?'STRACKA · ':''}≈ Calculated distances · yd</Text>}
  {mode==='hole'&&holes.length>0&&<Text accessibilityLabel="Hole counter" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.75} style={{minWidth:65,paddingHorizontal:5,fontFamily:editorialFont,fontSize:18,fontWeight:'700',color:premium.forest,textAlign:'center'}}>{String(number).padStart(2,'0')}{holes.every((hole,index)=>hole===index+1)?' of '+holes.length:''}</Text>}
  <Modal visible={legal} animationType="none" onRequestClose={()=>setLegal(false)}><ScrollView contentContainerStyle={{padding:24,gap:12,paddingTop:64}}><Text style={typography.section}>Map information</Text>{ranges.length>0&&<View style={{gap:4}}><Text style={typography.action}>Available distances · {touch.point?'From selected target':distance.mode==='live'?'Live GPS':'Tee preview'} · yd</Text>{ranges.filter(r=>targetLabel(r.role)).map(r=><Text key={r.role} style={typography.body}>{targetLabel(r.role)} {Math.round(r.yards)}</Text>)}</View>}{layout&&<Text style={typography.body}>{layout.attribution}. Mapped path endpoints frame the imagery and provide approximate references. Map-reference yardages use the mapped start or a fresh nearby GPS fix. Nearby hazards show estimates to their mapped edges. Source {layout.sourceURL}</Text>}<Text style={typography.body}>Select an individual hole from the Hole List. Course overview opens a wide satellite view. Individual hole imagery uses coordinates for that hole. Tee-to-green orientation requires actual reviewed endpoints; north-up alone is not proof of playing direction.</Text><Text style={typography.caption}>{complete?.sourceLabel??hole.reason??dto?.source.attribution}</Text>{complete&&<Text style={typography.caption}>{map?.complete?.diagnostic().associatedHoles??0} associated holes · {map?.complete?.diagnostic().holesWithOutlines??0} with source outlines. Source marker distances appear only where actual points and a fresh device fix are available.</Text>}<Text style={typography.body}>Satellite View uses the native imagery provider; Course View uses its attributed geographic source. STRACKA supplies any separately authorized golf outlines. Imagery may be dated. Front, center and back use actual source markers only. A green reference is not a pin or center. When verified provider markers are absent, Calculated Back/Center/Front use one validated, uniquely reference-containing green boundary intersected along the approach direction; center is the midpoint of that approach chord, not a provider pin. Open, ambiguous, holed or invalid boundaries are withheld. Hazard Near/To distances are calculated to exact mapped trace segments; Carry is calculated to the far intersection of one explicitly closed simple source boundary along the aiming direction. These are Soulanova estimates, not provider-published yardages or guaranteed clearance. Open, tangent, inside-origin and ambiguous boundaries never establish carry. No boundary union or missing geometry is invented. Preview distances use the verified tee; Live GPS uses a fresh accurate device position. Scorecard units remain unconfirmed where not supplied.</Text>{button(mode==='hole'?'Course overview':'Return to hole',()=>{setMode(mode==='hole'?'overview':'hole');setLegal(false);})}{layout&&button('OpenStreetMap attribution',()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});})}{!geographic&&<>{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Google privacy policy',()=>{void Linking.openURL('https://policies.google.com/privacy').catch(()=>{});})}<Text selectable style={typography.caption}>{availability.legalNotices??'Google and imagery-provider attribution is shown by the native map. Additional Android SDK legal notices must be verified with the Android native build.'}</Text></>}{button('Close',()=>setLegal(false))}</ScrollView></Modal>
 </View></ScrollView>{shotTarget&&targetMemberScope&&shotCurrent()&&
  <ShotTracker round={shotTarget.round} hole={shotTarget.hole} readFix={targetReadFix} bag={targetClubs}
   memberScope={targetMemberScope} isCurrent={shotCurrent} onClose={()=>setShotTarget(null)}/>}
 </KeyboardAvoidingView>;
}
