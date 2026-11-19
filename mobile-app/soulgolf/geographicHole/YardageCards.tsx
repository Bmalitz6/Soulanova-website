import React from 'react';
import {Text,View} from 'react-native';
import Svg,{Line,Circle} from 'react-native-svg';
import type {MapLabel} from '../satellite/NativeSatelliteSurface';
import type {placeCallouts} from '../satellite/calloutLayout';
import {editorialFont} from '../canonical/src/components/ui';
import {golfPremium as p} from '../satellite/premiumTheme';
// All card positions are projected from actual supplied targets, never inferred surface centers.
export function GeographicYardageCards({labels,anchors,width,height}:{labels:readonly MapLabel[];anchors:ReturnType<typeof placeCallouts>;width:number;height:number}){
 return <View pointerEvents="none" style={{position:'absolute',top:0,left:0,width,height}}>
  <Svg width={width} height={height} style={{position:'absolute'}}>{anchors.map(a=><React.Fragment key={a.key}><Line x1={a.point.x} y1={a.point.y} x2={a.leader.x} y2={a.leader.y} stroke="#FFF9E7" strokeWidth={1.4}/><Circle cx={a.point.x} cy={a.point.y} r={3} fill="#FFF9E7"/></React.Fragment>)}</Svg>
  {anchors.map(a=>{const label=labels.find(v=>v.key===a.key);if(!label)return null;const rows=label.rows??(label.yards===undefined?[]:[{label:'To',yards:label.yards}]);return <View key={a.key} accessibilityLabel={label.variant==='position'?'Your remaining distance':label.label} style={{position:'absolute',left:a.box.x,top:a.box.y,width:a.box.width,backgroundColor:p.surface,borderWidth:1,borderColor:p.goldBorder,borderRadius:12,overflow:'hidden',boxShadow:'0 2px 5px rgba(9,35,24,0.25)'}}>
   <Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:15,fontWeight:'700',color:label.variant==='position'?p.forest:p.surface,backgroundColor:label.variant==='position'?p.surface:p.forest,textAlign:'center',paddingHorizontal:6,paddingVertical:3}}>{label.variant==='position'?'You':label.label}</Text>
   {label.variant==='position'?<Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:23,fontWeight:'700',textAlign:'center',color:p.forest,paddingBottom:5}}>{Math.round(label.yards!)} <Text style={{fontSize:12}}>yd</Text></Text>:rows.map((r,i)=><View key={r.label} style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:5,paddingHorizontal:8,paddingVertical:2,backgroundColor:i===1?'#E2E9C2':p.surface}}><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:13,color:p.forest}}>{r.label}</Text><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:21,fontWeight:'700',color:p.forest}}>{r.yards===undefined?'—':Math.round(r.yards)}</Text></View>)}
  </View>;})}
 </View>;
}
