import React,{useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {AppState,Pressable,ScrollView,Text,TextInput,View,useWindowDimensions} from 'react-native';
import type {CourseMapSession,createMemberCourseFlow} from './flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {accessPresentation} from '../canonical/src/data/teeTimes/courseAccess';
import {courseFeedback} from '../premiumMap/presentation';
import {SoulGolfCourseMap} from '../premiumMap/SoulGolfCourseMap';
import {fromLicensedOutlines,type MapInput} from '../premiumMap/geometry';
export function MemberCoursesScreen({flow,onBack}:{flow:ReturnType<typeof createMemberCourseFlow>;onBack?:()=>void}){
 const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background')flow.background();else if(s==='active'||s==='inactive')void flow.visibility(s);});return()=>sub.remove();},[flow]);
 const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{minHeight:minimumTouch,padding:spacing.sm,backgroundColor:colors.surface,borderRadius:radii.card,justifyContent:'center'}}><Text style={{...typography.body,color:colors.teal}}>{label}</Text></Pressable>;
 return <View testID="member-course-flow" style={{flex:1,gap:spacing.sm}}>
  {state.view!=='map'&&<View style={{flexDirection:'row',alignItems:'center',gap:12}}>{onBack&&<Pressable accessibilityRole="button" accessibilityLabel="Back to SoulGolf Home" onPress={onBack} style={{minHeight:44,minWidth:44,justifyContent:'center'}}><Text style={{fontSize:28,color:colors.teal}}>‹</Text></Pressable>}<Text accessibilityRole="header" style={typography.section}>Courses Near Me</Text></View>}
  {!!state.message&&state.view!=='map'&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{courseFeedback(state.message)}</Text>}
  {state.hidden&&state.view==='map'?<Text>Course view hidden during a temporary interruption.</Text>:state.view==='map'&&state.map?<MemberCourseMap key={state.map.courseName} map={state.map} back={flow.back}/>:<ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:spacing.sm,paddingBottom:32}}>
   {button(state.busy?'Finding courses…':'Find Courses Near Me',()=>{void flow.searchNearby();},state.busy)}
   <Text style={typography.caption}>Location is requested only when tapped. Any displayed distance is an approximate course-location distance, not hole yardage.</Text>
   <TextInput accessibilityLabel="City or ZIP" placeholder="City, ST or ZIP" value={state.filters.location} onChangeText={location=>flow.edit({location})} style={{...typography.body,minHeight:minimumTouch,padding:spacing.sm,backgroundColor:colors.surface,borderRadius:radii.card}}/>
   {button('Search city or ZIP',()=>{void flow.searchPlace();},state.busy)}
   {state.radiusAvailable&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{([5,10,25,50] as const).map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={n+' mile radius'} accessibilityState={{selected:state.filters.radiusMiles===n}} onPress={()=>flow.edit({radiusMiles:n})} style={{minHeight:minimumTouch,minWidth:44,padding:8,justifyContent:'center',backgroundColor:state.filters.radiusMiles===n?colors.surface:colors.canvas}}><Text>{n} mi</Text></Pressable>)}</View>}
   {state.results.map(course=><View key={course.key} style={{padding:spacing.sm,gap:6,backgroundColor:colors.surface,borderRadius:radii.card}}><Text style={typography.body}>{course.name}</Text><Text style={typography.caption}>{accessPresentation(course.providerAccess).label}{course.providerAccess?' · Provider-reported':''}</Text><Text style={typography.caption}>{course.city}, {course.state}{course.distanceMiles!==undefined?' · approx. '+course.distanceMiles.toFixed(1)+' mi':''}</Text>{!!state.courseOutcomes[course.key]&&<Text accessibilityLiveRegion="polite" style={typography.caption}>{courseFeedback(state.courseOutcomes[course.key])}</Text>}{button(state.courseOutcomes[course.key]&&!state.map?'Course request already attempted':'View course map',()=>{void flow.open(course);},state.busy||!!state.courseOutcomes[course.key]&&!(state.selected===course&&state.map))}</View>)}
   {state.searched&&!state.busy&&!state.results.length&&<Text>No matching courses found. Try another city or radius.</Text>}
  </ScrollView>}
 </View>;
}

function MemberCourseMap({map,back}:{map:CourseMapSession;back:()=>void}){
 const view=useSyncExternalStore(map.session.subscribe,map.session.read,()=>null);
 const [selected,setSelected]=useState(1);const {width,height}=useWindowDimensions();
 const input=useMemo<MapInput>(()=>view?fromLicensedOutlines(view):{source:map.classification==='LOCAL_TEST_FIXTURE'?'offline-design-fixture':'licensed-outlines',features:[]},[view,map.classification]);
 return <ScrollView contentContainerStyle={{paddingBottom:16,alignItems:'center'}}>
  <SoulGolfCourseMap input={input} courseName={map.courseName} hole={view?.selection.holeNumber??selected} holes={map.holes()}
   width={Math.max(160,Math.min(600,width-32))} height={Math.max(360,Math.min(1000,height-140))}
   onHole={n=>{map.selectHole(n);setSelected(n);}} onBack={back}/>
 </ScrollView>;
}
