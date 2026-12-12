import React from 'react';
import {View} from 'react-native';
import Svg,{Line,Circle} from 'react-native-svg';
import type {MapLabel} from '../satellite/NativeSatelliteSurface';
import type {placeCallouts} from '../satellite/calloutLayout';
import {CompactYardageCard} from '../satellite/CompactYardageCard';
// All card positions are projected from actual supplied targets, never inferred surface centers.
export function GeographicYardageCards({labels,anchors,width,height}:{labels:readonly MapLabel[];anchors:ReturnType<typeof placeCallouts>;width:number;height:number}){
 return <View pointerEvents="none" style={{position:'absolute',top:0,left:0,width,height}}>
  <Svg width={width} height={height} style={{position:'absolute'}}>{anchors.map(a=><React.Fragment key={a.key}><Line x1={a.point.x} y1={a.point.y} x2={a.leader.x} y2={a.leader.y} stroke="#FFF9E7" strokeWidth={1.4}/><Circle cx={a.point.x} cy={a.point.y} r={3} fill="#FFF9E7"/></React.Fragment>)}</Svg>
  {anchors.map(a=>{const label=labels.find(v=>v.key===a.key);return label?<View key={a.key} accessibilityLabel={label.variant==='position'?'Your remaining distance':label.label} style={{position:'absolute',left:a.box.x,top:a.box.y,width:a.box.width}}><CompactYardageCard label={label}/></View>:null;})}
 </View>;
}
