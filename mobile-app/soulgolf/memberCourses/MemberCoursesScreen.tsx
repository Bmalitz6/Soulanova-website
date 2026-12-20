import {preferGeographicCourseLayout} from '../geographicHole/model';
import type {ResumeScoreIdentity} from '../phoneRoundStorage';
import type {Club,Coordinate,Course} from '../canonical/src/domain/types';
import {directoryOsmRefForLocation} from '../fairwaymapper/directory';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {GolfFixReader} from '../satellite/useHoleGPS';
import React,{useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {AppState,NativeEventEmitter,NativeModules,Pressable,Text,View} from 'react-native';
import type {createMemberCourseFlow,ResumeCourseSelection} from './flow';
import {PhoneFieldScoring} from '../PhoneFieldScoring';
import {isRiverbendSandboxCourse,riverbendGolfbertCard} from '../satellite/riverbendGolfbertSandbox';
import {colors,minimumTouch,spacing,typography} from '../../design/tokens';
import {CourseExperience} from '../satellite/CourseExperience';
import {useNationalCoursePack} from '../satellite/useNationalCoursePack';
import {discoveryCourseForFavorite,favoriteCourse} from './favoriteCourses';
import {useFavoriteCourses} from './useFavoriteCourses';
import {readFavoriteCourseArtwork,type FavoriteArtworkLoader} from './favoriteCourseArtwork';
import {readDirectoryOsmCourseLayout} from '../satellite/osmHoleLayouts';
import {openGolfCourseId} from '../satellite/openGolfHoleDiagrams';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import {CourseSelectionView,type CourseListTab} from './CourseSelectionView';
import {IgolfTrialPreview} from './IgolfTrialPreview';
import {fairwayMapperLayout,fairwayMapperMemberGeometryLayout,fairwayMapperVerifiedCourseLayout} from '../fairwaymapper/layout';
import {ownerExportLayout} from '../satellite/ownerExportLayout';
import {courseFeedback} from '../premiumMap/presentation';
import {supabase,supabaseProjectUrl} from '../../supabase';
import {loadFairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import type {FairwayMapperThumbnail,GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import type {FieldRound} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
import {ownerFieldTestEnabled} from '../ownerFieldTest';
import {recordWatchV3Diagnostic} from '../watchV3RequestDiagnostics';
import type {WatchCourseMapContext} from '../watchRoundIntent';
export function createInitialNearbyDiscoveryGate(){
 let currentFlow:unknown=null,attempted=false;
 return(flow:unknown,resumePending:boolean)=>{
  if(flow!==currentFlow){currentFlow=flow;attempted=false;}
  if(attempted)return false;
  attempted=true;
  return !resumePending;
 };
}
export function MemberCoursesScreen({startOnFavorites=false,watchDeliveryStatus,resumeScoreIdentity,resumeAttemptId,resumeRecoveryRevision=0,flow,onBack,ownerLayoutsAllowed=false,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,onFairwayMapperGeometry,watchRoundIdentity,syncPhoneRound,startPhoneRound,resumeRoundRequest,resumeNotice,onRetryResumeRoundRequest,onResumeRoundRequestHandled}:{startOnFavorites?:boolean;resumeScoreIdentity?:ResumeScoreIdentity;watchDeliveryStatus?:string;resumeAttemptId?:string;resumeRecoveryRevision?:number;targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;onFairwayMapperGeometry?:(geometry:FairwayMapperThumbnail|null)=>void;watchRoundIdentity?:Readonly<{memberId:string;roundId:string;hole:number;publicId?:string;courseId?:string|number;teeId?:string|number;backTeeId?:string|number}>|null;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;resumeRoundRequest?:Readonly<{requestId:string;selection:ResumeCourseSelection}>|null;resumeNotice?:string|null;onRetryResumeRoundRequest?:()=>void;onResumeRoundRequestHandled?:(requestId:string,opened:boolean)=>void;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];ownerLayoutsAllowed?:boolean;flow:ReturnType<typeof createMemberCourseFlow>;onBack?:()=>void}){
 const igolfSessionCurrent=useCallback(()=>!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true,[targetMemberScope,currentMember,memberSessionCurrent]);
 const loadFavoriteArtwork=useCallback<FavoriteArtworkLoader>((course,signal)=>
  targetMemberScope?readFavoriteCourseArtwork(course,targetMemberScope,igolfSessionCurrent,signal):Promise.resolve(null),
 [targetMemberScope,igolfSessionCurrent]);
 const [courseTab,setCourseTab]=useState<CourseListTab>(startOnFavorites?'favorites':'near');
 const favorites=useFavoriteCourses(targetMemberScope,memberSessionCurrent);
 const [riverbendOpen,setRiverbendOpen]=useState(false);
 const riverbendCard=useMemo(()=>riverbendGolfbertCard(targetMemberScope),[targetMemberScope]);
 const riverbendSessionCurrent=!!targetMemberScope&&currentMember?.()===targetMemberScope&&memberSessionCurrent?.()===true;
 const previewCourse=(course:DiscoveryCourse)=>{
  if(riverbendCard&&riverbendSessionCurrent&&isRiverbendSandboxCourse(course)){
   setRiverbendOpen(true);
   return;
  }
  return flow.preview(course);
 };
 const lastResumeRequest=useRef<string|null>(null);
 const initialNearbyDiscovery=useRef(createInitialNearbyDiscoveryGate());
 const geometryDiagnostic=useCallback<GeometryDiagnostic>((stage,code,details)=>{
  if(ownerFieldTestEnabled&&targetMemberScope&&targetMemberScope===process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID)
   recordWatchV3Diagnostic(targetMemberScope,stage,code,'course_acquisition',undefined,details);
 },[targetMemberScope]);
 const loadGeometry=React.useCallback(async(course:DiscoveryCourse,expectedPublicId?:string)=>{
  const client=supabase,gatewayOrigin=process.env.EXPO_PUBLIC_SOULGOLF_GATEWAY_ORIGIN;
  if(!client||!supabaseProjectUrl||!gatewayOrigin||!currentMember||currentMember()!==targetMemberScope)return null;
  try{
   const result=await client.auth.getSession(),session=result.data.session;
   if(result.error||!session||session.user.is_anonymous||session.user.id!==targetMemberScope||currentMember()!==targetMemberScope)return null;
   const geometry=await loadFairwayMapperThumbnail({origin:gatewayOrigin,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:session.access_token,course,memberId:session.user.id,expectedPublicId,binding:flow.discoveryGeometryBinding?.(course),diagnostic:ownerFieldTestEnabled?geometryDiagnostic:undefined});
   const latest=await client.auth.getSession();
   return !latest.error&&latest.data.session?.user.id===targetMemberScope&&currentMember()===targetMemberScope?geometry:null;
  }catch{return null;}
 },[currentMember,targetMemberScope,flow,geometryDiagnostic]);
 // Nearby discovery is an entry action, not a response to resume completion.
 // Clearing resumeRoundRequest after the map opens must never launch another
 // search that publishes view='results' over the active hole.
 useEffect(()=>{const view=flow.getSnapshot().view;if(initialNearbyDiscovery.current(flow,startOnFavorites||!!resumeRoundRequest||view==='map'||view==='satellite'))void flow.searchNearbyIfPermitted?.();},[flow,resumeRoundRequest,startOnFavorites]);
 const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
 const selectedCourse=state.selected;
 const national=useNationalCoursePack(selectedCourse??undefined,!state.hidden&&!state.busy&&!state.map?.complete&&!state.resumedSelection&&igolfSessionCurrent(),targetMemberScope);
 const [scorecardMapBinding,setScorecardMapBinding]=useState<{
  course:NonNullable<typeof selectedCourse>;member:string|undefined;osmRef:NonNullable<Course['osmRef']>;
 }>();
 const recordScorecardLocation=useCallback((location:Coordinate)=>{
  const listed=selectedCourse?.course;
  if(!selectedCourse||!listed||listed.osmRef||!targetMemberScope||currentMember?.()!==targetMemberScope||!memberSessionCurrent?.())return;
  const osmRef=directoryOsmRefForLocation(listed,location);
  if(!osmRef)return;
  setScorecardMapBinding(previous=>previous?.course===selectedCourse&&previous.member===targetMemberScope&&
   previous.osmRef.id===osmRef.id&&previous.osmRef.type===osmRef.type?previous:{course:selectedCourse,member:targetMemberScope,osmRef});
 },[selectedCourse,targetMemberScope,currentMember,memberSessionCurrent]);
 const scorecardOsmRef=scorecardMapBinding?.course===selectedCourse&&scorecardMapBinding?.member===targetMemberScope
  ?scorecardMapBinding?.osmRef:undefined;
 const publicId=state.map?.complete?.read()?.publicId??(selectedCourse?flow.discoveryCandidate(selectedCourse)?.publicId:undefined);
 const selectedFavorite=selectedCourse?favoriteCourse(selectedCourse,publicId??(
   selectedCourse.course?.source==='STRACKA-free-discovery'&&typeof selectedCourse.course.id==='string'
     ? selectedCourse.course.id : undefined)):undefined;
 const favoriteAction=selectedFavorite&&targetMemberScope?{
   saved:favorites.courses.some(course=>course.key===selectedFavorite.key),
   disabled:!favorites.ready||favorites.saving,
   message:favorites.message,
   retry:!favorites.ready&&favorites.message?favorites.retry:undefined,
   toggle:()=>favorites.toggle(selectedFavorite),
 }:undefined;
 const favoriteResults=useMemo(()=>favorites.courses.map(discoveryCourseForFavorite),[favorites.courses]);
 const openFavorite=(course:DiscoveryCourse)=>{
   const saved=favorites.courses.find(item=>item.key===course.key);
   if(saved)return flow.previewFavorite(saved);
 };
 const lastMapWatchRearm=useRef<string|null>(null);
 const lastPublicGeometryHandoff=useRef<string|null>(null);
 const [selectedGeometry,setSelectedGeometry]=useState<{course:NonNullable<typeof state.selected>;member:string|undefined;value:FairwayMapperThumbnail}|null>(null);
 const [watchNextHoleRequest,setWatchNextHoleRequest]=useState<Readonly<{requestId:string;roundId:string;publicId:string;courseId:string;teeId:string;currentHole:number;nextHole:number}>|null>(null);
 const completeWatchNextHoleRequest=useCallback((requestId:string,accepted:boolean)=>{
  setWatchNextHoleRequest(current=>current?.requestId===requestId?null:current);
  const module=NativeModules.SoulWalkWatchConnectivityModule;
  if(!module||typeof module.completeGolfNextHoleRequest!=='function')return;
  void Promise.resolve(module.completeGolfNextHoleRequest(requestId,accepted)).catch(()=>{});
 },[]);
 const seenWatchNavigation=useRef(new Set<string>());
 // Fetch the same receipt-bound geometry for the selected course and retain it
 // above CourseSelectionView. The thumbnail row unmounts on selection; keeping
 // this source here prevents the STRACKA map attachment from dropping it.
 const selectedPublicId=state.map?.complete?.read()?.publicId??(state.selected?flow.discoveryCandidate(state.selected)?.publicId:undefined);
 const retainedGeometry=selectedGeometry?.course===state.selected&&selectedGeometry?.member===targetMemberScope?selectedGeometry?.value:null;
 const selectedMemberGeometry=retainedGeometry&&(retainedGeometry.directoryBound||!selectedPublicId||retainedGeometry.courseId===selectedPublicId)?retainedGeometry:null;
 useEffect(()=>{
  const course=state.selected;
  if(!course||state.hidden||state.busy||national.pending||national.layout||(!selectedPublicId&&!course.course?.osmRef&&!scorecardOsmRef))return;
  if(selectedMemberGeometry){
   const expiry=setTimeout(()=>setSelectedGeometry(current=>current?.value===selectedMemberGeometry?null:current),Math.max(1,selectedMemberGeometry.expiresAt-Date.now()));
   return()=>clearTimeout(expiry);
  }
  let active=true;
  const geometryCourse=course.course&&scorecardOsmRef&&!course.course.osmRef
   ?{...course,course:{...course.course,osmRef:scorecardOsmRef}}:course;
  void loadGeometry(geometryCourse,selectedPublicId).then(value=>{
   if(active&&value&&(value.directoryBound||!selectedPublicId||value.courseId===selectedPublicId))setSelectedGeometry({course,member:targetMemberScope,value});
  });
  return()=>{active=false;};
 },[state.selected,state.hidden,state.busy,selectedPublicId,loadGeometry,selectedMemberGeometry,targetMemberScope,scorecardOsmRef,national.pending,national.layout]);
 useEffect(()=>{onFairwayMapperGeometry?.(!state.hidden&&selectedMemberGeometry&&!selectedMemberGeometry.directoryBound&&selectedMemberGeometry.expiresAt>Date.now()&&selectedMemberGeometry.courseId===selectedPublicId?selectedMemberGeometry:null);return()=>onFairwayMapperGeometry?.(null);},[state.hidden,selectedPublicId,selectedMemberGeometry,onFairwayMapperGeometry]);
 useEffect(()=>{const module=NativeModules.SoulWalkWatchConnectivityModule;if(!module||!targetMemberScope||!currentMember)return;const emitter=new NativeEventEmitter(module);
  const sub=emitter.addListener('onSoulGolfRoundNextHole',(raw:unknown)=>{
   if(!raw||typeof raw!=='object')return;const value=raw as Record<string,unknown>;
   const requestId=typeof value.requestId==='string'?value.requestId:'',memberId=typeof value.memberId==='string'?value.memberId:'',roundId=typeof value.roundId==='string'?value.roundId:'',publicId=typeof value.publicId==='string'?value.publicId:'',courseId=typeof value.courseId==='string'?value.courseId:'',teeId=typeof value.teeId==='string'?value.teeId:'',currentHole=Number(value.currentHole),nextHole=Number(value.nextHole);
   const active=watchRoundIdentity,course=flow.getSnapshot().selected,map=flow.getSnapshot().map,source=map?.complete?.readHole?.(currentHole);
   const sourceTee=currentHole>=10?String(active?.backTeeId??active?.teeId??''):String(active?.teeId??'');
   if(!requestId)return;
   if(seenWatchNavigation.current.has(requestId)||memberId!==targetMemberScope||currentMember()!==targetMemberScope||!active||active.memberId!==memberId||active.roundId!==roundId||active.hole!==currentHole||active.publicId!==publicId||String(active.courseId)!==courseId||sourceTee!==teeId||nextHole!==currentHole+1||nextHole>18||
     !course||!source||source.publicId!==publicId||String(source.courseId)!==courseId||String(source.teeId)!==teeId||source.holeNumber!==currentHole){completeWatchNextHoleRequest(requestId,false);return;}
   seenWatchNavigation.current.add(requestId);if(seenWatchNavigation.current.size>64)seenWatchNavigation.current.delete(seenWatchNavigation.current.values().next().value!);
   setWatchNextHoleRequest({requestId,roundId,publicId,courseId,teeId,currentHole,nextHole});
  });return()=>sub.remove();
 },[targetMemberScope,currentMember,watchRoundIdentity,flow,completeWatchNextHoleRequest]);
 const verifiedLayout=useMemo(()=>{
  const course=state.selected;if(!course)return null;
  const dynamic=fairwayMapperMemberGeometryLayout(course,selectedMemberGeometry,undefined,selectedMemberGeometry?.directoryBound?undefined:selectedPublicId??selectedMemberGeometry?.courseId);
  const verifiedPublicId=state.map?.complete?.read()?.publicId;
  const reviewed=verifiedPublicId
   ?fairwayMapperVerifiedCourseLayout(course,verifiedPublicId)
   :fairwayMapperLayout(course,ownerLayoutsAllowed);
  return preferGeographicCourseLayout(dynamic,reviewed)??ownerExportLayout(course,ownerLayoutsAllowed);
 },[state.selected,state.map,selectedMemberGeometry,selectedPublicId,ownerLayoutsAllowed]);
 const [mappedFallback,setMappedFallback]=useState<{course:DiscoveryCourse;member:string;layout:OwnerExportLayout}>();
 useEffect(()=>{
  const course=state.selected;
  if(!course||state.hidden||state.busy||state.map||national.pending||national.layout||verifiedLayout||!openGolfCourseId(course)||
     !targetMemberScope||!igolfSessionCurrent())return;
  let active=true;
  void readDirectoryOsmCourseLayout(course).then(layout=>{
   if(active&&layout&&igolfSessionCurrent())setMappedFallback({course,member:targetMemberScope,layout});
  }).catch(()=>{});
  return()=>{active=false;};
 },[state.selected,state.hidden,state.busy,state.map,verifiedLayout,targetMemberScope,igolfSessionCurrent,national.pending,national.layout]);
 const selectedLayout=verifiedLayout??(
  mappedFallback?.course===state.selected&&mappedFallback?.member===targetMemberScope&&igolfSessionCurrent()
   ?mappedFallback?.layout??null:null);
 // An active round can be recovered before its authorized map is ready. Retry
 // only a pending Watch intent once matching signed course/tee data is attached.
 useEffect(()=>{
  if(state.hidden){lastMapWatchRearm.current=null;return;}
  const map=state.map,course=state.selected,round=watchRoundIdentity;
  if(!map||!course||!round||!onStartRoundWatchDelivery)return;
  const hole=map.complete?.readHole?.(round.hole)??map.complete?.read();
  if(!hole?.publicId||hole.holeNumber!==round.hole)return;
  const teeOptions=(map.fieldRoundOptions?.()??[])
   .filter(option=>option.publicId===hole.publicId&&String(option.courseId)===String(hole.courseId))
   .map(option=>({courseId:option.courseId,teeId:option.teeId,...(option.backTeeId!==undefined?{backTeeId:option.backTeeId}:{})}));
  const context:WatchCourseMapContext={publicId:hole.publicId,teeOptions};
  const key=JSON.stringify([course.key,round.memberId,round.roundId,round.hole,context]);
  // A verified public map can arrive after the signed hole was already sent.
  // Send the matching hole once more with the map attached for offline display.
  const geometry=selectedMemberGeometry;
  const hasPublicPath=geometry&&!geometry.directoryBound&&geometry.courseId===hole.publicId&&
   geometry.expiresAt>Date.now()&&(geometry.courseFeatures??geometry.features).some(feature=>
    feature.geometry.type==='LineString'&&feature.properties.kind==='hole'&&feature.properties.hole===round.hole);
  const geometryKey=hasPublicPath?JSON.stringify([key,geometry.sourceSHA256]):null;
  const enrich=geometryKey!==null&&geometryKey!==lastPublicGeometryHandoff.current;
  if(!enrich&&lastMapWatchRearm.current===key)return;
  lastMapWatchRearm.current=key;
  if(enrich)lastPublicGeometryHandoff.current=geometryKey;
  onStartRoundWatchDelivery(enrich?{...context,explicitRetry:true}:context);
 },[state.hidden,state.map,state.selected,selectedMemberGeometry,watchRoundIdentity,onStartRoundWatchDelivery]);
 useEffect(()=>{if(!resumeRoundRequest||lastResumeRequest.current===resumeRoundRequest.requestId)return;lastResumeRequest.current=resumeRoundRequest.requestId;let active=true;void flow.resumeRound(resumeRoundRequest.selection).then(opened=>{if(active)onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,opened);}).catch(()=>{if(active)onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,false);});return()=>{active=false;};},[flow,resumeRoundRequest,onResumeRoundRequestHandled]);
 useEffect(()=>{if(state.resultRevision!==undefined)flow.resultsCommitted?.(state.resultRevision);},[flow,state.resultRevision]);
useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background'||s==='inactive')void flow.visibility('inactive');else if(s==='active')void flow.visibility('active');});return()=>sub.remove();},[flow]);
 const activeWatchRound=watchRoundIdentity?.publicId&&watchRoundIdentity.courseId!==undefined&&watchRoundIdentity.teeId!==undefined
  ?{...watchRoundIdentity,publicId:watchRoundIdentity.publicId,courseId:watchRoundIdentity.courseId,teeId:watchRoundIdentity.teeId}:null;
 if(!resumeRoundRequest&&riverbendOpen&&riverbendCard&&riverbendSessionCurrent&&targetMemberScope&&currentMember&&memberSessionCurrent)
  return <View style={{flex:1}}>
   <Pressable accessibilityRole="button" onPress={()=>setRiverbendOpen(false)}
    style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.md}}>
    <Text style={{...typography.action,color:colors.forest}}>‹ Back to Courses</Text>
   </Pressable>
   <PhoneFieldScoring manualOnly localCourseCard={riverbendCard} readFix={targetReadFix} trackingClubs={targetClubs} memberId={targetMemberScope}
    currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} group={null}
    onExit={()=>setRiverbendOpen(false)}/>
  </View>;
 if((state.view==='satellite'||state.view==='map')&&state.selected&&(!resumeRoundRequest||(!resumeNotice&&state.resumedSelection===resumeRoundRequest.selection)))return state.hidden?<View><Pressable accessibilityRole="button" onPress={flow.back} style={{minHeight:44}}><Text>‹ Courses</Text></Pressable><Text>Course view paused.</Text></View>:<CourseExperience nationalCourse={national} onScorecardLocation={recordScorecardLocation} favoriteAction={favoriteAction} watchDeliveryStatus={watchDeliveryStatus} activeWatchRound={activeWatchRound} resumedSelection={state.resumedSelection??undefined} resumeScoreIdentity={state.resumedSelection?resumeScoreIdentity:undefined} resumeAttemptId={resumeAttemptId} resumeRecoveryRevision={resumeRecoveryRevision} expectedScoreRoundId={state.resumedSelection?watchRoundIdentity?.roundId:undefined} geometryDiagnostic={geometryDiagnostic} geometryAttemptId={selectedMemberGeometry?.diagnosticAttemptId} targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} onWatchNextHoleRequest={watchNextHoleRequest} onWatchNextHoleApplied={completeWatchNextHoleRequest} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={selectedLayout} course={state.selected} map={state.map} onBack={flow.back} loading={state.busy} message={state.message?courseFeedback(state.message):''} initialPanel={state.resumedSelection?'hole':'list'} initialHoleNumber={state.resumedSelection?.hole??1}/>;
 const {busy,searching,discoveryFallback,filters,results,searched,message,searchError,radiusAvailable,courseOutcomes,candidateSelection}=state;
 if(resumeRoundRequest&&resumeNotice)return <View testID="resume-round-error" accessibilityRole="alert" style={{flex:1,justifyContent:'center',padding:24,gap:12}}><Text accessibilityRole="header">Round not opened</Text><Text>{resumeNotice}</Text><Pressable accessibilityRole="button" onPress={onRetryResumeRoundRequest} style={{minHeight:48,justifyContent:'center',alignItems:'center',padding:10}}><Text>Try Resume Again</Text></Pressable><Pressable accessibilityRole="button" onPress={onBack} style={{minHeight:44,justifyContent:'center',alignItems:'center',padding:10}}><Text>Back to Golf</Text></Pressable></View>;
 if(resumeRoundRequest)return <View testID="resume-round-opening" accessibilityLiveRegion="polite" style={{flex:1,justifyContent:'center',alignItems:'center',padding:24,gap:10}}><Text accessibilityRole="header">Opening your saved round…</Text><Text>Restoring your saved hole and scores.</Text></View>;
 return <CourseSelectionView initialTab={courseTab} onTabChange={setCourseTab}
  trialPreview={<IgolfTrialPreview key={targetMemberScope} member={targetMemberScope} current={igolfSessionCurrent}/>}
  favorites={targetMemberScope?{courses:favoriteResults,ready:favorites.ready,saving:favorites.saving,
    message:favorites.message,retry:favorites.retry,open:openFavorite,
    remove:course=>{const saved=favorites.courses.find(item=>item.key===course.key);if(saved)favorites.toggle(saved);}}:undefined}
  state={{busy,searching,discoveryFallback,filters,results,searched,message:resumeNotice??message,searchError,radiusAvailable,courseOutcomes,candidateSelection}} actions={{...flow,preview:previewCourse,chooseCourseCandidate:(course,publicId)=>{
    return flow.chooseCourseCandidate(course,publicId);
  }}} onBack={onBack} ownerLayoutsAllowed={ownerLayoutsAllowed} loadGeometry={loadGeometry} loadFavoriteArtwork={loadFavoriteArtwork}/>;
}
