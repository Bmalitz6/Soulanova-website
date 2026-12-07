import type {Club} from '../canonical/src/domain/types';
import type {GolfFixReader} from '../satellite/useHoleGPS';
import React,{useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import type {createMemberCourseFlow,ResumeCourseSelection} from './flow';
import {CourseExperience} from '../satellite/CourseExperience';
import {CourseSelectionView} from './CourseSelectionView';
import {fairwayMapperLayout,fairwayMapperMemberGeometryLayout} from '../fairwaymapper/layout';
import {ownerExportLayout} from '../satellite/ownerExportLayout';
import {courseFeedback} from '../premiumMap/presentation';
import {supabase,supabaseProjectUrl} from '../../supabase';
import {loadFairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import type {FieldRound} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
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
export function MemberCoursesScreen({flow,onBack,ownerLayoutsAllowed=false,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,onStartRoundWatchDelivery,watchRoundIdentity,syncPhoneRound,startPhoneRound,resumeRoundRequest,resumeNotice,onRetryResumeRoundRequest,onResumeRoundRequestHandled}:{targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;onStartRoundWatchDelivery?:(context?:WatchCourseMapContext)=>void;watchRoundIdentity?:Readonly<{memberId:string;roundId:string;hole:number}>|null;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;resumeRoundRequest?:Readonly<{requestId:string;selection:ResumeCourseSelection}>|null;resumeNotice?:string|null;onRetryResumeRoundRequest?:()=>void;onResumeRoundRequestHandled?:(requestId:string,opened:boolean)=>void;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];ownerLayoutsAllowed?:boolean;flow:ReturnType<typeof createMemberCourseFlow>;onBack?:()=>void}){
 const lastResumeRequest=useRef<string|null>(null);
 const initialNearbyDiscovery=useRef(createInitialNearbyDiscoveryGate());
 const loadGeometry=React.useCallback(async(course:import('../canonical/src/domain/teeTimes/types').DiscoveryCourse)=>{
  const client=supabase,gatewayOrigin=process.env.EXPO_PUBLIC_SOULGOLF_GATEWAY_ORIGIN;
  if(!client||!supabaseProjectUrl||!gatewayOrigin||!currentMember||currentMember()!==targetMemberScope)return null;
  try{
   const result=await client.auth.getSession(),session=result.data.session;
   if(result.error||!session||session.user.is_anonymous||session.user.id!==targetMemberScope||currentMember()!==targetMemberScope)return null;
   const geometry=await loadFairwayMapperThumbnail({origin:gatewayOrigin,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:session.access_token,course});
   const latest=await client.auth.getSession();
   return !latest.error&&latest.data.session?.user.id===targetMemberScope&&currentMember()===targetMemberScope?geometry:null;
  }catch{return null;}
 },[currentMember,targetMemberScope]);
 // Nearby discovery is an entry action, not a response to resume completion.
 // Clearing resumeRoundRequest after the map opens must never launch another
 // search that publishes view='results' over the active hole.
 useEffect(()=>{if(initialNearbyDiscovery.current(flow,!!resumeRoundRequest))void flow.searchNearbyIfPermitted?.();},[flow,resumeRoundRequest]);
 const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
 const lastMapWatchRearm=useRef<string|null>(null);
 const [selectedGeometry,setSelectedGeometry]=useState<{key:string;courseId:string;value:FairwayMapperThumbnail}|null>(null);
 // Fetch the same receipt-bound geometry for the selected course and retain it
 // above CourseSelectionView. The thumbnail row unmounts on selection; keeping
 // this source here prevents the STRACKA map attachment from dropping it.
 useEffect(()=>{let active=true;const course=state.selected;if(!course){return()=>{active=false;};}
  const courseId=String(course.course?.id??'');if(!courseId)return()=>{active=false;};
  const cached=selectedGeometry?.key===course.key&&selectedGeometry.courseId===courseId?selectedGeometry.value:null;
  if(cached&&cached.expiresAt>Date.now()){const expiry=setTimeout(()=>setSelectedGeometry(current=>current?.value===cached?null:current),Math.max(1,cached.expiresAt-Date.now()));return()=>{active=false;clearTimeout(expiry);};}
  void loadGeometry(course).then(value=>{if(active&&value&&value.courseId===courseId)setSelectedGeometry({key:course.key,courseId,value});}).catch(()=>{});
  return()=>{active=false;};
 },[state.selected,loadGeometry,selectedGeometry]);
 const selectedMemberGeometry=state.selected&&selectedGeometry?.key===state.selected.key&&selectedGeometry.courseId===String(state.selected.course?.id??'')?selectedGeometry.value:null;
 const selectedLayout=useMemo(()=>state.selected?(fairwayMapperMemberGeometryLayout(state.selected,selectedMemberGeometry)??fairwayMapperLayout(state.selected,ownerLayoutsAllowed)??ownerExportLayout(state.selected,ownerLayoutsAllowed)):null,[state.selected,selectedMemberGeometry,ownerLayoutsAllowed]);
 // An active round can be recovered before its authorized map is ready. Retry
 // only a pending Watch intent once matching signed course/tee data is attached.
 useEffect(()=>{const map=state.map,course=state.selected,round=watchRoundIdentity;if(!map||!course||!round||!onStartRoundWatchDelivery)return;const hole=map.complete?.read();if(!hole?.publicId)return;const teeOptions=(map.fieldRoundOptions?.()??[]).filter(option=>option.publicId===hole.publicId&&String(option.courseId)===String(hole.courseId)).map(option=>({courseId:option.courseId,teeId:option.teeId,...(option.backTeeId!==undefined?{backTeeId:option.backTeeId}:{})}));if(!teeOptions.length)return;const context:WatchCourseMapContext={publicId:hole.publicId,teeOptions},key=JSON.stringify([course.key,round.memberId,round.roundId,round.hole,context]);if(lastMapWatchRearm.current===key)return;lastMapWatchRearm.current=key;onStartRoundWatchDelivery(context);},[state.map,state.selected,watchRoundIdentity,onStartRoundWatchDelivery]);
 useEffect(()=>{if(!resumeRoundRequest||lastResumeRequest.current===resumeRoundRequest.requestId)return;lastResumeRequest.current=resumeRoundRequest.requestId;let active=true;void flow.resumeRound(resumeRoundRequest.selection).then(opened=>{if(active)onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,opened);}).catch(()=>{if(active)onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,false);});return()=>{active=false;};},[flow,resumeRoundRequest,onResumeRoundRequestHandled]);
 useEffect(()=>{if(state.resultRevision!==undefined)flow.resultsCommitted?.(state.resultRevision);},[flow,state.resultRevision]);
useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background'||s==='inactive')void flow.visibility('inactive');else if(s==='active')void flow.visibility('active');});return()=>sub.remove();},[flow]);
 if((state.view==='satellite'||state.view==='map')&&state.selected)return state.hidden?<View><Pressable accessibilityRole="button" onPress={flow.back} style={{minHeight:44}}><Text>‹ Courses</Text></Pressable><Text>Course view paused.</Text></View>:<CourseExperience targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} onStartRoundWatchDelivery={onStartRoundWatchDelivery} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={selectedLayout} course={state.selected} map={state.map} onBack={flow.back} loading={state.busy} message={state.message?courseFeedback(state.message):''} initialPanel={resumeRoundRequest?'hole':'list'} initialHoleNumber={resumeRoundRequest?.selection.hole??1}/>;
 const {busy,searching,discoveryFallback,filters,results,searched,message,searchError,radiusAvailable,courseOutcomes,candidateSelection}=state;
 if(resumeRoundRequest&&resumeNotice)return <View testID="resume-round-error" accessibilityRole="alert" style={{flex:1,justifyContent:'center',padding:24,gap:12}}><Text accessibilityRole="header">Round not opened</Text><Text>{resumeNotice}</Text><Pressable accessibilityRole="button" onPress={onRetryResumeRoundRequest} style={{minHeight:48,justifyContent:'center',alignItems:'center',padding:10}}><Text>Try Resume Again</Text></Pressable><Pressable accessibilityRole="button" onPress={onBack} style={{minHeight:44,justifyContent:'center',alignItems:'center',padding:10}}><Text>Back to Golf</Text></Pressable></View>;
 if(resumeRoundRequest&&state.view!=='satellite'&&state.view!=='map')return <View testID="resume-round-opening" accessibilityLiveRegion="polite" style={{flex:1,justifyContent:'center',alignItems:'center',padding:24,gap:10}}><Text accessibilityRole="header">Opening your saved round…</Text><Text>Restoring your saved hole and scores.</Text></View>;
 return <CourseSelectionView state={{busy,searching,discoveryFallback,filters,results,searched,message:resumeNotice??message,searchError,radiusAvailable,courseOutcomes,candidateSelection}} actions={flow} onBack={onBack} ownerLayoutsAllowed={ownerLayoutsAllowed} loadGeometry={loadGeometry}/>;
}
