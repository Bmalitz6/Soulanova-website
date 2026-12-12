import {DemoMapActions,ExistingDemoMap} from './premiumMap/ExistingDemoMap';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CourseGroupDemo } from './canonical/src/integration/courseExplorerSynthetic';
import { OtterkillExplorer } from './canonical/src/components/OtterkillExplorer';
import { offlineOtterkill } from './canonical/src/data/otterkill/course';
import type { OSMPreviewMeasurement } from './osmWatchSnapshot';
import {currentSyntheticSelection} from './roundWatch';
import type {WatchDeliveryResult} from './watchDemo';
import type {CourseExplorerSnapshot,SnapshotListener} from './canonical/src/domain/explorerSnapshot';
export function SoulGolfCourseSelection({onSnapshot,onRoundDelivery,onEndRound,onOSMMeasurement,onSourceChange,onBag,onBack}:{onBack?:()=>void;onEndRound?:()=>Promise<WatchDeliveryResult>;onSnapshot:SnapshotListener;onRoundDelivery?:(event:CourseExplorerSnapshot)=>Promise<WatchDeliveryResult>;onOSMMeasurement:(value:OSMPreviewMeasurement)=>void;onSourceChange:(source:'osm'|'synthetic'|'none')=>void;onBag:()=>void}) {
  const [source,setSource]=useState<'osm'|'synthetic'>('osm');
  const sourceRef=useRef<'osm'|'synthetic'|'none'>('osm');
  const [hole,setHole]=useState(1);
  const [previewClock]=useState(Date.now);
  const [unit,setUnit]=useState<'yd'|'m'>('yd');
  const [watchMessage,setWatchMessage]=useState('Watch · choose a fictional course');
  const deliveryRevision=useRef(0),roundEnded=useRef(false),round=useRef<CourseExplorerSnapshot|null>(null);
  const roundSelected=useCallback((event:CourseExplorerSnapshot)=>{
    if(sourceRef.current!=='synthetic')return;
    const revision=++deliveryRevision.current;round.current=event;if(event.kind==='snapshot')roundEnded.current=false;
    if(event.kind==='clear'){onSnapshot(event);setWatchMessage('Watch · selection cleared');return;}
    onSourceChange('synthetic');setWatchMessage('Watch · sending selected fictional hole…');
    if(!onRoundDelivery){onSnapshot(event);setWatchMessage('Watch · acknowledgment unavailable');return;}
    void onRoundDelivery(event).then(reply=>{if(sourceRef.current!=='synthetic'||revision!==deliveryRevision.current)return;
      const reasons:Record<string,string>={'watch-activating':'connection activating','watch-not-paired':'not paired','watch-app-missing':'companion not installed','watch-unreachable':'open Golf on your Watch','message-delivery-failed':'message delivery failed','watch-rejected':'observation rejected','member-or-lifecycle-changed':'member or app state changed'};
      setWatchMessage(reply.accepted?'Watch · Hole '+String(event.hole).padStart(2,'0')+' acknowledged · SIMULATED (observation 30s)':'Watch · '+(reasons[reply.reason??'']??'observation unavailable'));
    }).catch(()=>{if(revision===deliveryRevision.current&&sourceRef.current==='synthetic')setWatchMessage('Watch · message delivery failed');});
  },[onRoundDelivery,onSnapshot,onSourceChange]);

  useEffect(()=>()=>{deliveryRevision.current++;sourceRef.current='none';onSourceChange('none');},[onSourceChange]);
  const choose=(next:'osm'|'synthetic')=>{if(next!==source){deliveryRevision.current++;round.current=null;sourceRef.current=next;onSourceChange(next);setSource(next);}};
  return <View style={{flex:1,minHeight:0,gap:6}}>
    <View style={{flexDirection:'row',gap:6}}>{(['osm','synthetic'] as const).map(kind=><Pressable key={kind} accessibilityRole="button" accessibilityLabel={kind==='synthetic'?'Fictional DEMO':'Otterkill map preview'} accessibilityState={{selected:source===kind}} onPress={()=>choose(kind)} style={{minHeight:44,paddingHorizontal:10,justifyContent:'center',flex:1,backgroundColor:source===kind?'#DDEAE2':'#FFFDF7',borderRadius:10}}><Text style={{fontSize:12,fontWeight:'600',color:'#173D35',textAlign:'center'}}>{kind==='osm'?'Otterkill · map preview':'Fictional demo'}</Text></Pressable>)}</View>
    {source==='synthetic'?<DemoMapActions.Provider value={{onBack:onBack??(()=>choose('osm')),onSource:()=>choose('osm'),watchStatus:watchMessage,onEnd:onEndRound?()=>{deliveryRevision.current++;roundEnded.current=true;round.current=null;void onEndRound().then(r=>setWatchMessage(r.reason==='end-queued'?'End Round queued for Watch':r.accepted?'Round ended':'Round end pending Watch connection'));}:undefined}}><CourseGroupDemo Presentation={ExistingDemoMap} initialSelection={currentSyntheticSelection()} onRoundSelection={roundSelected} onSnapshot={event=>{
      if(sourceRef.current!=='synthetic'||roundEnded.current)return;
      // Default hole/reference comes from explicit round selection, not a stale map/GPS fixture.
      // Selected map targets may refine it; old/unavailable map events cannot erase the new round.
      if(event.kind==='snapshot'&&event.targetSelected&&(!round.current||event.hole===round.current.hole&&event.courseId===round.current.courseId))onSnapshot(event);
    }}/></DemoMapActions.Provider>
:<ScrollView style={{flex:1}} contentContainerStyle={{paddingBottom:24,gap:6}} keyboardShouldPersistTaps="handled">
      {onBack&&<Pressable accessibilityRole="button" accessibilityLabel="Back to SoulGolf Clubhouse" onPress={onBack} style={{minHeight:44,justifyContent:'center'}}><Text>‹ SoulGolf</Text></Pressable>}
      <OtterkillExplorer onPreviewMeasurement={event=>{if(sourceRef.current!=='osm')return;if(!event.clear)onSourceChange('osm');onOSMMeasurement(event);}} previewOnly course={offlineOtterkill} holeNumber={hole} onHole={setHole} fix={null} now={previewClock} gpsActive={false} gpsError="" onGPS={()=>{}} clubs={[]} unit={unit} onUnit={()=>setUnit(v=>v==='yd'?'m':'yd')} onBag={onBag} teeIndex={0} onTee={()=>{}} holeCount={18} mode="preview" onModeChange={()=>{}} scoreEntry={null} onScorecard={()=>{}}/>
    </ScrollView>}
  </View>;
}
