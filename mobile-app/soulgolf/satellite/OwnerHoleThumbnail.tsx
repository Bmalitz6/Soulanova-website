import React from 'react';
import {Text,View} from 'react-native';
import Svg,{Defs,LinearGradient,Stop,Path,Polyline,Rect} from 'react-native-svg';
import type {OwnerExportLayout} from './ownerExportLayout';
import {orientedHoleViewport} from './holeViewport';
const fills:Record<string,string>={fairway:'#77975B',green:'#ADC17B',bunker:'#E6D6AB',water_hazard:'#7EB3C2',tee:'#789764'};
// Source geometry only. Fill is a cartographic style, never aerial photography, ownership or survey approval.
export function OwnerHoleThumbnail({layout,hole,width,height}:{layout:OwnerExportLayout;hole:number;width:number;height:number}){
 const path=layout.paths.get(hole),viewport=path&&orientedHoleViewport(path,width,height,'horizontal',{left:10,right:10,top:12,bottom:16});
 if(!viewport)return <Text>Layout unavailable</Text>;
 const surfaces=layout.context?.get(hole)??[];
 return <View testID={'owner-hole-thumbnail-'+hole} accessibilityLabel={'Hole '+hole+' · approximate OSM vector layout, not aerial photography'} style={{width,height,borderRadius:10,overflow:'hidden',borderWidth:1,borderColor:'#AD8D4D'}}>
  <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}><Defs><LinearGradient id="mapped-fairway" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#92AA6C"/><Stop offset="1" stopColor="#5D824C"/></LinearGradient><LinearGradient id="mapped-green" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#BDCE8C"/><Stop offset="1" stopColor="#8FAE66"/></LinearGradient></Defs><Rect width={width} height={height} fill="#DDE5CF"/>{surfaces.map(surface=><Path key={surface.key} d={surface.rings.map(r=>r.map((p,i)=>{const v=viewport.project(p);return(i?'L':'M')+v.x.toFixed(3)+','+v.y.toFixed(3);}).join(' ')+' Z').join(' ')} fillRule="evenodd" fill={surface.kind==='fairway'?'url(#mapped-fairway)':surface.kind==='green'?'url(#mapped-green)':fills[surface.kind]} stroke={surface.kind==='water_hazard'?'#6B9FAE':'#557348'} strokeWidth={.45}/>)}<Polyline points={viewport.path.map(p=>p.x.toFixed(3)+','+p.y.toFixed(3)).join(' ')} fill="none" stroke="#274D3C" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/></Svg>
  <Text accessible={false} style={{position:'absolute',bottom:0,left:0,right:0,fontSize:7,lineHeight:10,color:'#244635',backgroundColor:'#F9F6EDEB',textAlign:'center'}}>OSM layout © contributors</Text>
 </View>;
}
