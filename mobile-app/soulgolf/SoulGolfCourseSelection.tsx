import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CourseGroupDemo } from './canonical/src/integration/courseExplorerSynthetic';
import { OtterkillExplorer } from './canonical/src/components/OtterkillExplorer';
import { offlineOtterkill } from './canonical/src/data/otterkill/course';
import type { OSMPreviewMeasurement } from './osmWatchSnapshot';
import type { SnapshotListener } from './canonical/src/domain/explorerSnapshot';
export function SoulGolfCourseSelection({onSnapshot,onOSMMeasurement,onSourceChange,onBag}:{onSnapshot:SnapshotListener;onOSMMeasurement:(value:OSMPreviewMeasurement)=>void;onSourceChange:(source:'osm'|'synthetic'|'none')=>void;onBag:()=>void}) {
  const [source,setSource]=useState<'osm'|'synthetic'>('osm');
  const sourceRef=useRef<'osm'|'synthetic'|'none'>('osm');
  const [hole,setHole]=useState(1);
  const [previewClock]=useState(Date.now);
  const [unit,setUnit]=useState<'yd'|'m'>('yd');
  useEffect(()=>()=>{sourceRef.current='none';onSourceChange('none');},[onSourceChange]);
  const choose=(next:'osm'|'synthetic')=>{if(next!==source){sourceRef.current=next;onSourceChange(next);setSource(next);}};
  return <View style={{flex:1,minHeight:0,gap:12}}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['osm','synthetic'] as const).map(kind=><Pressable key={kind} accessibilityRole="button" accessibilityState={{selected:source===kind}} onPress={()=>choose(kind)} style={{minHeight:48,padding:12,backgroundColor:source===kind?'#DDEAE2':'#FFFDF7',borderRadius:10}}><Text>{kind==='osm'?'Otterkill · OSM maps':'Fictional DEMO'}</Text></Pressable>)}</View>
    {source==='synthetic'?<CourseGroupDemo onSnapshot={event=>{if(sourceRef.current!=='synthetic')return;if(event.kind!=='clear')onSourceChange('synthetic');onSnapshot(event);}}/>:<ScrollView style={{flex:1}} contentContainerStyle={{paddingBottom:48,gap:12}} keyboardShouldPersistTaps="handled">
      <Text style={{fontSize:12,lineHeight:18,color:'#52685D'}}>OSM interim Preview · virtual start estimates · no live GPS or STRACKA</Text><Text style={{fontSize:10,lineHeight:14,color:'#52685D'}}>© OpenStreetMap contributors · ODbL · accuracy unverified</Text>
      <OtterkillExplorer onPreviewMeasurement={event=>{if(sourceRef.current!=='osm')return;if(!event.clear)onSourceChange('osm');onOSMMeasurement(event);}} previewOnly course={offlineOtterkill} holeNumber={hole} onHole={setHole} fix={null} now={previewClock} gpsActive={false} gpsError="" onGPS={()=>{}} clubs={[]} unit={unit} onUnit={()=>setUnit(v=>v==='yd'?'m':'yd')} onBag={onBag} teeIndex={0} onTee={()=>{}} holeCount={18} mode="preview" onModeChange={()=>{}} scoreEntry={null} onScorecard={()=>{}}/>
    </ScrollView>}
  </View>;
}
