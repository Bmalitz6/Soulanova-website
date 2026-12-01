import type {Club} from '../canonical/src/domain/types';
import type {GolfFixReader} from '../satellite/useHoleGPS';
import React,{useEffect,useRef,useSyncExternalStore} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import type {createMemberCourseFlow,ResumeCourseSelection} from './flow';
import {CourseExperience} from '../satellite/CourseExperience';
import {CourseSelectionView} from './CourseSelectionView';
import {fairwayMapperLayout} from '../fairwaymapper/layout';
import {ownerExportLayout} from '../satellite/ownerExportLayout';
import {courseFeedback} from '../premiumMap/presentation';
import type {FieldRound} from '../fieldRound';
import type {RoundSyncResult} from '../roundSync';
export function MemberCoursesScreen({flow,onBack,ownerLayoutsAllowed=false,targetMemberScope,currentMember,targetReadFix,targetClubs,memberSessionCurrent,onPhoneRoundSaved,syncPhoneRound,startPhoneRound,resumeRoundRequest,onResumeRoundRequestHandled}:{targetMemberScope?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;onPhoneRoundSaved?:(round:FieldRound,nextHole:number)=>void;syncPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;startPhoneRound?:(round:FieldRound,hole:number)=>Promise<RoundSyncResult>;resumeRoundRequest?:Readonly<{requestId:string;selection:ResumeCourseSelection}>|null;onResumeRoundRequestHandled?:(requestId:string,opened:boolean)=>void;targetReadFix?:GolfFixReader;targetClubs?:readonly Club[];ownerLayoutsAllowed?:boolean;flow:ReturnType<typeof createMemberCourseFlow>;onBack?:()=>void}){
 const lastResumeRequest=useRef<string|null>(null);
 useEffect(()=>{if(resumeRoundRequest)return;void flow.searchNearbyIfPermitted?.();},[flow,resumeRoundRequest]);
 const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
 useEffect(()=>{if(!resumeRoundRequest||lastResumeRequest.current===resumeRoundRequest.requestId)return;lastResumeRequest.current=resumeRoundRequest.requestId;void flow.resumeRound(resumeRoundRequest.selection).then(opened=>onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,opened)).catch(()=>onResumeRoundRequestHandled?.(resumeRoundRequest.requestId,false));},[flow,resumeRoundRequest,onResumeRoundRequestHandled]);
 useEffect(()=>{if(state.resultRevision!==undefined)flow.resultsCommitted?.(state.resultRevision);},[flow,state.resultRevision]);
useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background'||s==='inactive')void flow.visibility('inactive');else if(s==='active')void flow.visibility('active');});return()=>sub.remove();},[flow]);
 if((state.view==='satellite'||state.view==='map')&&state.selected)return state.hidden?<View><Pressable accessibilityRole="button" onPress={flow.back} style={{minHeight:44}}><Text>‹ Courses</Text></Pressable><Text>Course view paused.</Text></View>:<CourseExperience targetMemberScope={targetMemberScope} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent} onPhoneRoundSaved={onPhoneRoundSaved} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={targetClubs} layout={fairwayMapperLayout(state.selected,ownerLayoutsAllowed)??ownerExportLayout(state.selected,ownerLayoutsAllowed)} course={state.selected} map={state.map} onBack={flow.back} loading={state.busy} message={state.message?courseFeedback(state.message):''} initialPanel={resumeRoundRequest?'hole':'list'} initialHoleNumber={resumeRoundRequest?.selection.hole??1}/>;
 const {busy,searching,discoveryFallback,filters,results,searched,message,searchError,radiusAvailable,courseOutcomes}=state;
 return <CourseSelectionView state={{busy,searching,discoveryFallback,filters,results,searched,message,searchError,radiusAvailable,courseOutcomes}} actions={flow} onBack={onBack} ownerLayoutsAllowed={ownerLayoutsAllowed}/>;
}
