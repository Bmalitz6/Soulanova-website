import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {AppState,Pressable,ScrollView,Text,TextInput,View,useWindowDimensions} from 'react-native';
import type {CourseMapSession,createMemberCourseFlow} from './flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {accessPresentation} from '../canonical/src/data/teeTimes/courseAccess';
import {OutlinePreview} from '../outlinesV1/OutlinePreview';
export function MemberCoursesScreen({flow}:{flow:ReturnType<typeof createMemberCourseFlow>}){
 const state=useSyncExternalStore(flow.subscribe,flow.getSnapshot,flow.getSnapshot);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background')flow.background();else if(s==='active'||s==='inactive')void flow.visibility(s);});return()=>sub.remove();},[flow]);
 const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{minHeight:minimumTouch,padding:spacing.sm,backgroundColor:colors.surface,borderRadius:radii.card,justifyContent:'center'}}><Text style={{...typography.body,color:colors.teal}}>{label}</Text></Pressable>;
 return <View testID="member-course-flow" style={{flex:1,gap:spacing.sm}}>
  <Text accessibilityRole="header" style={typography.section}>Courses Near Me</Text>
  {!!state.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{state.message}</Text>}
  {state.hidden&&state.view==='map'?<Text>Course view hidden during a temporary interruption.</Text>:state.view==='map'&&state.map?<MemberCourseMap key={state.map.courseName} map={state.map} back={flow.back}/>:<ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:spacing.sm,paddingBottom:32}}>
   {button(state.busy?'Finding courses…':'Find Courses Near Me',()=>{void flow.searchNearby();},state.busy)}
   <Text style={typography.caption}>Location is requested only when tapped. Any displayed distance is an approximate course-location distance, not hole yardage.</Text>
   <TextInput accessibilityLabel="City or ZIP" placeholder="City, ST or ZIP" value={state.filters.location} onChangeText={location=>flow.edit({location})} style={{...typography.body,minHeight:minimumTouch,padding:spacing.sm,backgroundColor:colors.surface,borderRadius:radii.card}}/>
   {button('Search city or ZIP',()=>{void flow.searchPlace();},state.busy)}
   {state.radiusAvailable&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{([5,10,25,50] as const).map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={n+' mile radius'} accessibilityState={{selected:state.filters.radiusMiles===n}} onPress={()=>flow.edit({radiusMiles:n})} style={{minHeight:minimumTouch,minWidth:44,padding:8,justifyContent:'center',backgroundColor:state.filters.radiusMiles===n?colors.surface:colors.canvas}}><Text>{n} mi</Text></Pressable>)}</View>}
   {state.results.map(course=><View key={course.key} style={{padding:spacing.sm,gap:6,backgroundColor:colors.surface,borderRadius:radii.card}}><Text style={typography.body}>{course.name}</Text><Text style={typography.caption}>{accessPresentation(course.providerAccess).label}{course.providerAccess?' · Provider-reported':''}</Text><Text style={typography.caption}>{course.city}, {course.state}{course.distanceMiles!==undefined?' · approx. '+course.distanceMiles.toFixed(1)+' mi':''}</Text>{button('View course map',()=>{void flow.open(course);},state.busy)}</View>)}
   {state.searched&&!state.busy&&!state.results.length&&<Text>No matching courses found. Try another city or radius.</Text>}
  </ScrollView>}
 </View>;
}

function MemberCourseMap({map,back}:{map:CourseMapSession;back:()=>void}){
 const view=useSyncExternalStore(map.session.subscribe,map.session.read,()=>null);const [selected,setSelected]=useState(1);const {width}=useWindowDimensions();
 return <ScrollView contentContainerStyle={{gap:spacing.sm,paddingBottom:32}}><Pressable accessibilityRole="button" onPress={back} style={{minHeight:minimumTouch,padding:spacing.sm}}><Text style={typography.action}>← Nearby course results</Text></Pressable><Text accessibilityRole="header" style={typography.section}>{map.courseName}</Text><Text style={typography.caption}>{map.classification==='LOCAL_TEST_FIXTURE'?'LOCAL TEST FIXTURE · not provider course data':'STRACKA course data · outlines where available · not aerial imagery or verified GPS targets'}</Text>{map.coverage&&<Text style={typography.caption}>Source outlines available for {map.coverage.filter(v=>v.sourceChainCount>0).length} of 18 holes.</Text>}<ScrollView horizontal style={{flexGrow:0,maxHeight:56}} accessibilityLabel="Course holes">{map.holes().map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={'Hole '+n} accessibilityState={{selected:(view?.selection.holeNumber??selected)===n}} onPress={()=>{map.selectHole(n);setSelected(n);}} style={{minHeight:minimumTouch,minWidth:minimumTouch,padding:8,backgroundColor:(view?.selection.holeNumber??selected)===n?colors.mist:colors.surface}}><Text>{n}</Text></Pressable>)}</ScrollView>{!view&&<Text accessibilityRole="alert">Source outlines are unavailable for this selection or the course session has ended. No substitute map or automatic download is shown.</Text>}<Text style={typography.caption}>{view?'Available source traces: '+[...new Set(view.outlines.map(c=>c.sourceType))].join(', '):'No verified source traces for this selection.'} Measured distances and green targets are unavailable.</Text><OutlinePreview memberPresentation session={map.session} width={Math.max(160,Math.min(420,width-64))}/></ScrollView>;
}
