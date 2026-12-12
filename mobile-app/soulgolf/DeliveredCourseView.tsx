import React,{useMemo,useState} from 'react';
import {Pressable,ScrollView,Text,View} from 'react-native';
import Svg,{Polyline} from 'react-native-svg';
import {fitCamera,project} from './canonical/src/domain/mapProjection';
import {GeometryCoverageSummary} from './GeometryCoverageSummary';
import {holeGeometry} from './geometryCoverage';
import type {DeliveredGroup,DeliveredHole} from './realCourseOutline';
const colors:Record<string,string>={tee:'#735E94',fairway:'#33886C',green:'#167652',bunker:'#BD9255',water:'#3783A3','hole boundary':'#6E7771'};
export function DeliveredCourseView({group,onHole,initialSelection,onGeometryLayout}:{onGeometryLayout?:()=>void;group:DeliveredGroup;initialSelection?:{courseId:string|number;teeId:string|number;hole:number};onHole?:(hole:DeliveredHole,courseId:string|number,teeId:string|number)=>void}){
 const requested=group.courses.findIndex(c=>c.id===initialSelection?.courseId&&c.tees.some(t=>t.holes.length));const first=requested>=0?requested:Math.max(0,group.courses.findIndex(c=>c.tees.some(t=>t.holes.length)));const requestedTee=group.courses[first]?.tees.findIndex(t=>t.id===initialSelection?.teeId)??-1;const firstTee=requestedTee>=0?requestedTee:Math.max(0,group.courses[first]?.tees.findIndex(t=>t.holes.length)??0);const firstHole=Math.max(0,group.courses[first]?.tees[firstTee]?.holes.findIndex(h=>h.number===initialSelection?.hole)??0);
 const [ci,setCI]=useState(first),[ti,setTI]=useState(firstTee),[hi,setHI]=useState(firstHole),[width,setWidth]=useState(300);
 const course=group.courses[ci],tee=course?.tees[ti],hole=tee?.holes[hi];
 const camera=useMemo(()=>{const points=hole?.outlines.flatMap(v=>v.points)??[];return points.length&&points.length<=20000?fitCamera(points,width,360):null;},[hole,width]);
 if(!course||!tee||!hole)return<Text>No supported course/tee/hole selection. No replacement geometry is shown.</Text>;
 return<ScrollView contentContainerStyle={{gap:12,paddingBottom:24}}>
  <Text accessibilityRole="header" style={{fontSize:22,fontWeight:'600',color:'#173D35'}}>{group.name}</Text>
  <Text>{group.sourceClass==='SCHEMA_FIXTURE'?'SCHEMA TEST · Generated data; not real Otterkill':'STRACKA-backed source outlines · not aerial photography'}</Text>
  <GeometryCoverageSummary group={group}/>
  <ScrollView horizontal>{group.courses.map((c,i)=><Pressable key={String(c.id)} accessibilityRole="button" disabled={!c.tees.some(t=>t.holes.length)} onPress={()=>{setCI(i);setTI(Math.max(0,c.tees.findIndex(t=>t.holes.length)));setHI(0);const t=c.tees.find(t=>t.holes.length);if(t?.holes[0])onHole?.(t.holes[0],c.id,t.id);}} style={{minHeight:44,padding:10}}><Text>{c.name}</Text></Pressable>)}</ScrollView>
  <ScrollView horizontal>{course.tees.map((t,i)=><Pressable key={String(t.id)} accessibilityRole="button" disabled={!t.holes.length} onPress={()=>{setTI(i);setHI(0);if(t.holes[0])onHole?.(t.holes[0],course.id,t.id);}} style={{minHeight:44,padding:10}}><Text>{t.name}</Text></Pressable>)}</ScrollView>
  <Text style={{fontSize:19,fontWeight:'600'}}>Hole {hole.number} · Par {hole.par??'Unavailable'}</Text>
  <Text>Recognized geometry: {tee.holes.filter(h=>h.outlines.length>0).length} of {tee.holes.length} holes in this tee. Current hole: {[...new Set(hole.outlines.map(v=>v.kind))].join(', ')||'Unavailable'}.</Text>
  <Text>Published yardage: {hole.publishedYardage??'Unavailable'} (source units; not a live GPS distance)</Text>
  <ScrollView horizontal>{tee.holes.map((h,i)=><Pressable key={h.id} accessibilityRole="button" accessibilityState={{selected:hi===i}} onPress={()=>{setHI(i);onHole?.(h,course.id,tee.id);}} style={{minHeight:44,minWidth:44,padding:10,backgroundColor:hi===i?'#DDEAE2':'#FFF'}}><Text>{h.number}</Text></Pressable>)}</ScrollView>
  <View onLayout={e=>{if(e.nativeEvent.layout.width>0){setWidth(e.nativeEvent.layout.width);if(holeGeometry(hole).renderable)onGeometryLayout?.();}}} style={{height:360,backgroundColor:'#F0F2EC',borderRadius:16,overflow:'hidden'}}>
   {camera?<Svg width={width} height={360}>{hole.outlines.map((line,i)=><Polyline key={i} points={line.points.map(c=>{const p=project(camera,c);return p.x+','+p.y;}).join(' ')} fill="none" stroke={colors[line.kind]??'#6E7771'} strokeWidth={2}/>)}</Svg>:<Text>{holeGeometry(hole).reason??'No usable geometry returned for this hole.'}. No fictional replacement is shown.</Text>}
  </View>
  <Text>Only supplied coordinate paths are drawn. Separate paths are not joined or filled; no missing features, closing vertices or green distances are inferred.</Text>
  <Text>{group.attribution}</Text>
 </ScrollView>;
}
