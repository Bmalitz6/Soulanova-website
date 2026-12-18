import React,{useEffect,useMemo,useState} from 'react';
import {PanResponder,Text,View,useWindowDimensions} from 'react-native';
import Svg,{Defs,LinearGradient,RadialGradient,Stop,Path,Rect,Pattern,Circle,G,Line,Text as SvgText} from 'react-native-svg';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import type {MapPoint} from '../satellite/model';
import type {MapLabel,ShotGeometry} from '../satellite/NativeSatelliteSurface';
import type {SatelliteControls} from '../satellite/mapControls';
import {placeCallouts} from '../satellite/calloutLayout';
import {yardageCardSize,yardageRows} from '../satellite/CompactYardageCard';
import {GeographicYardageCards} from './YardageCards';
import {createGeographicInteraction} from './interaction';
import {fittedTransform,geographicHoleModel,type MapTransform} from './model';
const ink:Record<string,string>={fairway:'url(#geo-fairway)',green:'url(#geo-green)',tee:'url(#geo-tee)',bunker:'url(#geo-sand)',water_hazard:'url(#geo-water)'};
const emptyLabels:readonly MapLabel[]=[];
export function PremiumGeographicHole({layout,hole,width,height,labels=emptyLabels,position=null,target=null,onTarget,onControls,shot=null}:{shot?:ShotGeometry|null;layout:OwnerExportLayout;hole:number;width:number;height:number;labels?:readonly MapLabel[];position?:MapPoint|null;target?:MapPoint|null;onTarget?:(point:MapPoint)=>void;onControls?:(controls:SatelliteControls|null)=>void}){
 const model=useMemo(()=>geographicHoleModel(layout,hole,width,height),[layout,hole,width,height]),{fontScale}=useWindowDimensions();
 const [transform,setTransform]=useState<MapTransform>(fittedTransform);
 const interaction=useMemo(()=>createGeographicInteraction(width,height,setTransform,true),[width,height]);
 const responder=useMemo(()=>PanResponder.create({onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,onPanResponderGrant:event=>interaction.begin(event.nativeEvent.touches),onPanResponderMove:(event,state)=>interaction.move(event.nativeEvent.touches,state.dx,state.dy),onPanResponderRelease:()=>interaction.end(),onPanResponderTerminate:()=>interaction.cancel(),onPanResponderTerminationRequest:()=>true}),[interaction]);
 useEffect(()=>{onControls?.({fit:()=>interaction.fit(),zoom:async delta=>interaction.zoom(delta)});return()=>onControls?.(null);},[onControls,interaction]);
 useEffect(()=>{interaction.configureTarget(onTarget&&model?{current:()=>target?model.project(target,interaction.read()):null,select:pixel=>{const point=model.unproject(pixel,interaction.read());if(point)onTarget(point);}}:null);return()=>interaction.configureTarget(null);},[interaction,model,target,onTarget]);
 if(!model)return <View style={{width,height,justifyContent:'center',padding:24}}><Text>Mapped hole surfaces are unavailable. Satellite imagery remains available.</Text></View>;
 const multiplier=Math.min(1.3,Math.max(1,fontScale)),anchors=placeCallouts(labels.filter(label=>yardageRows(label).length).flatMap(label=>{const p=model.project(label.point,transform);return[{key:label.key,point:p,...yardageCardSize(label,multiplier)}];}),width,height),golfer=position?model.project(position,transform):null,selected=target?model.project(target,transform):null;
 return <View testID="premium-geographic-hole" accessibilityLabel={'Hole '+hole+' · geographic course rendering, not aerial photography'} style={{width,height,backgroundColor:'#284734',overflow:'hidden'}}>
  <View {...responder.panHandlers} style={{width,height}}>
   <Svg pointerEvents="none" width={width} height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}>
    <Defs>
     <RadialGradient id="geo-land" cx="52%" cy="42%" rx="74%" ry="78%"><Stop offset="0" stopColor="#4B6740"/><Stop offset="0.6" stopColor="#304C35"/><Stop offset="1" stopColor="#20392C"/></RadialGradient>
     <LinearGradient id="geo-fairway" x1="0" y1="0" x2=".7" y2="1"><Stop offset="0" stopColor="#98B562"/><Stop offset="0.5" stopColor="#76984C"/><Stop offset="1" stopColor="#547B3C"/></LinearGradient>
     <RadialGradient id="geo-green" cx="40%" cy="35%" rx="75%" ry="75%"><Stop offset="0" stopColor="#BFCD7C"/><Stop offset="0.65" stopColor="#A6C064"/><Stop offset="1" stopColor="#7E9D4C"/></RadialGradient>
     <LinearGradient id="geo-tee" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#B3BC7C"/><Stop offset="1" stopColor="#7F9655"/></LinearGradient>
     <LinearGradient id="geo-sand" x1="0" y1="0" x2=".2" y2="1"><Stop offset="0" stopColor="#F9EDCE"/><Stop offset="0.7" stopColor="#DDC89C"/><Stop offset="1" stopColor="#AF976D"/></LinearGradient>
     <LinearGradient id="geo-water" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#5D8F91"/><Stop offset="0.6" stopColor="#356775"/><Stop offset="1" stopColor="#204858"/></LinearGradient>
     <Pattern id="geo-grain" width="7" height="9" patternUnits="userSpaceOnUse"><Circle cx="1" cy="2" r=".35" fill="#F4EFCE" opacity=".10"/><Circle cx="5" cy="7" r=".45" fill="#142B20" opacity=".16"/></Pattern>
    </Defs>
    <Rect width={width} height={height} fill="url(#geo-land)"/>
    <G transform={`translate(${transform.x},${transform.y}) scale(${transform.scale})`}>
     {model.surfaces.map(surface=><G key={surface.key} opacity={surface.selected?1:surface.kind==='water_hazard'||surface.kind==='bunker'?.6:.16}>
      <Path d={surface.d} fill="#12291F" fillRule="evenodd" stroke="#12291F" strokeWidth={surface.selected?4:1} opacity={.42}/>
      <Path d={surface.d} fill={ink[surface.kind]} fillRule="evenodd" stroke={surface.kind==='water_hazard'?'#7BA7AD':surface.kind==='bunker'?'#BDAD86':surface.selected?'#C7D19A':'#77876B'} strokeOpacity={surface.selected?.68:.22} strokeWidth={surface.selected?.8:.35}/>
     </G>)}
    </G>
    <Rect width={width} height={height} fill="url(#geo-grain)"/>
    {shot&&[{key:'first',a:shot.start,b:shot.target,yards:shot.toTargetYards},...(shot.green?[{key:'remaining',a:shot.target,b:shot.green,yards:shot.toGreenYards}]:[])].map(leg=>{const a=model.project(leg.a,transform),b=model.project(leg.b,transform);return <G key={leg.key}><Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#17392F" strokeWidth={2.5}/><Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#FFFDF4" strokeWidth={1.15}/>{leg.yards!==null&&<SvgText x={(a.x+b.x)/2} y={(a.y+b.y)/2} fontSize={16} fontWeight="600" textAnchor="middle" stroke="#17392F" strokeWidth={.5} fill="#FFFFFF">{shot.approximate?"≈":""}{Math.round(leg.yards)} yd</SvgText>}</G>;})}
    {selected&&<G><Circle cx={selected.x} cy={selected.y} r={10} fill="#AD8D4D" stroke="#FFF9E5" strokeWidth={1.15}/><Path d={`M${selected.x-5},${selected.y} H${selected.x+5} M${selected.x},${selected.y-5} V${selected.y+5}`} stroke="#143C33" strokeWidth={1.5}/></G>}
    {golfer&&golfer.x>=0&&golfer.x<=width&&golfer.y>=0&&golfer.y<=height&&<><Circle cx={golfer.x} cy={golfer.y} r={13} fill="#347AD4" opacity={.16}/><Circle cx={golfer.x} cy={golfer.y} r={6} fill="#2F7DE1" stroke="#FFFDF1" strokeWidth={2.5}/></>}
   </Svg>
  </View>
  <GeographicYardageCards labels={labels} anchors={anchors} width={width} height={height}/>
 </View>;
}
