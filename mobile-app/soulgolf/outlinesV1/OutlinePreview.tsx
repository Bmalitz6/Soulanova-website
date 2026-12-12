import React,{useSyncExternalStore} from 'react';
import {Text,View} from 'react-native';
import Svg,{Polyline} from 'react-native-svg';
import {sourceStrokeFrame,type OutlineSession} from './session';
// Unmounted additive diagnostic view. Host must wire authenticated lifecycle before any real use.
export function OutlinePreview({session,width=320,height=360,memberPresentation=false}:{session:OutlineSession;width?:number;height?:number;memberPresentation?:boolean}){
 useSyncExternalStore(session.subscribe,session.read,()=>null);
 const frame=sourceStrokeFrame(session,width,height);
 if(!frame)return <Text accessibilityRole="alert">{memberPresentation?'Course outlines are unavailable for this selection.':'No reviewed course outline is available in this session.'}</Text>;
 return <View accessible accessibilityLabel={'Hole '+frame.hole+' candidate source outlines. No verified distances.'}>
  <Text>{memberPresentation?(frame.label.startsWith('SYNTHETIC')?'LOCAL TEST FIXTURE · ':'')+'Hole '+frame.hole:frame.label+' · Hole '+frame.hole}</Text>
  <Svg width={width} height={height} accessibilityLabel="Unfilled source chains; not aerial imagery">
   {frame.strokes.map(line=><Polyline key={line.key} points={line.points.map(p=>p[0]+','+p[1]).join(' ')} fill="none" stroke={line.kind==='GreenTrace'?'#176953':line.kind==='FairwayTrace'?'#536F40':'#53636A'} strokeWidth={2}/>)}
  </Svg>
  <Text>{memberPresentation?'Source outlines only · no aerial imagery or measured green distances.':'Outline review only · unresolved topology · no live GPS or green distances.'}</Text>
  <Text>{frame.attribution}</Text>
 </View>;
}
